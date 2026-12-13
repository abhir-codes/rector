// Hidden page: reads the camera, finds the hand and/or face with MediaPipe, and turns them into
// mouse actions. Only pointer commands and an outline preview leave this page, plus small still
// pictures while the camera view (a window on this computer) shows the picture.
import {
  FaceLandmarker,
  FilesetResolver,
  HandLandmarker,
  type FaceLandmarkerResult,
  type HandLandmarkerResult
} from '@mediapipe/tasks-vision'
import { type DetectedFace, FaceController } from '@shared/face/controller'
import { type DetectedHand, HandController, sideFromMediaPipeLabel } from '@shared/hand/controller'
import { type PointerCommand, type PreviewFrame, type TrackerConfig, type TrackerStatus, trackerEnabled } from '@shared/ipc'

const bridge = window.rectorTracker
const WASM_PATH = 'rector-asset://mediapipe/wasm'
const HAND_MODEL = 'rector-asset://mediapipe/models/hand_landmarker.task'
const FACE_MODEL = 'rector-asset://mediapipe/models/face_landmarker.task'
const FRAME_MS = 1000 / 30
const PREVIEW_MS = 1000 / 15
/** Width of the pictures sent to the camera view. */
const PICTURE_WIDTH = 400
const RETRY_MS = 4000

let config: TrackerConfig | null = null
let fileset: Awaited<ReturnType<typeof FilesetResolver.forVisionTasks>> | null = null
let handModel: HandLandmarker | null = null
let faceModel: FaceLandmarker | null = null
let hand: HandController | null = null
let face: FaceController | null = null
let stream: MediaStream | null = null
let activeCameraId: string | null | undefined
let running = false
let loopTimer: number | null = null
let retryTimer: number | null = null
let lastVideoTime = -1
let lastPreview = 0
let encoding = false
let snap: OffscreenCanvas | null = null
let frames = 0
let fpsWindowStart = performance.now()
let fps = 0
let lastStatusKey = ''

const video = document.createElement('video')
video.muted = true
video.playsInline = true

function report(status: TrackerStatus): void {
  const key = `${status.state}|${status.handVisible}|${status.faceVisible}|${status.error ?? ''}`
  // Send on any change, and refresh the frame rate about once a second.
  if (key !== lastStatusKey || frames === 0) {
    lastStatusKey = key
    bridge.status(status)
  }
}

async function vision(): Promise<NonNullable<typeof fileset>> {
  fileset ??= await FilesetResolver.forVisionTasks(WASM_PATH)
  return fileset
}

/** GPU when available, CPU otherwise. */
async function withDelegate<T>(create: (delegate: 'GPU' | 'CPU') => Promise<T>, what: string): Promise<T> {
  try {
    return await create('GPU')
  } catch (err) {
    console.warn(`GPU ${what} tracking unavailable, using CPU:`, err)
    return create('CPU')
  }
}

async function getHandModel(): Promise<HandLandmarker> {
  if (handModel) return handModel
  const fs = await vision()
  handModel = await withDelegate(
    (delegate) =>
      HandLandmarker.createFromOptions(fs, {
        baseOptions: { modelAssetPath: HAND_MODEL, delegate },
        runningMode: 'VIDEO',
        numHands: 2,
        minHandDetectionConfidence: 0.6,
        minHandPresenceConfidence: 0.6,
        minTrackingConfidence: 0.5
      }),
    'hand'
  )
  return handModel
}

async function getFaceModel(): Promise<FaceLandmarker> {
  if (faceModel) return faceModel
  const fs = await vision()
  faceModel = await withDelegate(
    (delegate) =>
      FaceLandmarker.createFromOptions(fs, {
        baseOptions: { modelAssetPath: FACE_MODEL, delegate },
        runningMode: 'VIDEO',
        numFaces: 1,
        outputFaceBlendshapes: true,
        minFaceDetectionConfidence: 0.5,
        minFacePresenceConfidence: 0.5,
        minTrackingConfidence: 0.5
      }),
    'face'
  )
  return faceModel
}

async function startCamera(cameraId: string | null): Promise<void> {
  stopCamera()
  stream = await navigator.mediaDevices.getUserMedia({
    audio: false,
    video: {
      ...(cameraId ? { deviceId: { exact: cameraId } } : {}),
      width: { ideal: 640 },
      height: { ideal: 480 },
      frameRate: { ideal: 30 }
    }
  })
  activeCameraId = cameraId
  // The camera was unplugged or taken away mid-use (stop() doesn't fire this).
  stream.getVideoTracks()[0]?.addEventListener('ended', () => {
    if (!config || !trackerEnabled(config)) return
    running = false
    release()
    stopCamera()
    restart()
  })
  video.srcObject = stream
  await video.play()
}

function stopCamera(): void {
  stream?.getTracks().forEach((t) => t.stop())
  stream = null
  video.srcObject = null
  activeCameraId = undefined
  lastVideoTime = -1
}

function frameAspect(): number {
  return video.videoWidth && video.videoHeight ? video.videoWidth / video.videoHeight : 4 / 3
}

function toHands(result: HandLandmarkerResult): DetectedHand[] {
  return result.landmarks.map((landmarks, i) => ({
    landmarks,
    side: sideFromMediaPipeLabel(result.handedness[i]?.[0]?.categoryName ?? 'Right')
  }))
}

function toFace(result: FaceLandmarkerResult): DetectedFace | null {
  const landmarks = result.faceLandmarks[0]
  if (!landmarks) return null
  const blendshapes: Record<string, number> = {}
  for (const c of result.faceBlendshapes[0]?.categories ?? []) blendshapes[c.categoryName] = c.score
  return { landmarks, blendshapes }
}

/** Let go of anything held, e.g. a drag. */
function release(): void {
  const cmds = [...(hand?.reset() ?? []), ...(face?.reset() ?? [])]
  if (cmds.length) bridge.pointer(cmds)
}

function tick(): void {
  if (!running) {
    loopTimer = null
    return
  }
  loopTimer = window.setTimeout(tick, FRAME_MS)
  if (!config) return
  if (video.readyState < 2 || video.currentTime === lastVideoTime) return
  lastVideoTime = video.currentTime

  const now = performance.now()
  const cmds: PointerCommand[] = []
  if (config.hand && hand && handModel) cmds.push(...hand.update(toHands(handModel.detectForVideo(video, now)), now))
  if ((config.head || config.faceClicks) && face && faceModel) {
    cmds.push(...face.update(toFace(faceModel.detectForVideo(video, now)), now))
  }
  if (cmds.length) bridge.pointer(cmds)

  frames++
  if (now - fpsWindowStart >= 1000) {
    fps = Math.round((frames * 1000) / (now - fpsWindowStart))
    frames = 0
    fpsWindowStart = now
  }
  const hs = config.hand ? hand?.status() : undefined
  report({
    state: hs?.paused ? 'paused' : 'running',
    handVisible: hs?.handVisible ?? false,
    faceVisible: face?.status().faceVisible ?? false,
    fps
  })

  if (config.preview && !encoding && now - lastPreview >= PREVIEW_MS) {
    lastPreview = now
    const frame: PreviewFrame = {
      aspect: frameAspect(),
      hand: config.hand && hand ? hand.preview() : null,
      face: (config.head || config.faceClicks) && face ? face.preview() : null
    }
    if (config.picture) {
      encoding = true
      snapshot()
        .then((image) => bridge.preview({ ...frame, image }))
        .catch(() => bridge.preview(frame))
        .finally(() => (encoding = false))
    } else {
      bridge.preview(frame)
    }
  }
}

/** A small mirrored JPEG of the current camera frame, so it moves like a mirror. */
async function snapshot(): Promise<Uint8Array> {
  const w = PICTURE_WIDTH
  const h = Math.round(w / frameAspect())
  if (!snap || snap.width !== w || snap.height !== h) snap = new OffscreenCanvas(w, h)
  const ctx = snap.getContext('2d')
  if (!ctx) throw new Error('no canvas')
  ctx.setTransform(-1, 0, 0, 1, w, 0)
  ctx.drawImage(video, 0, 0, w, h)
  const blob = await snap.convertToBlob({ type: 'image/jpeg', quality: 0.75 })
  return new Uint8Array(await blob.arrayBuffer())
}

async function start(c: TrackerConfig, retrying = false): Promise<void> {
  // A settings change while running just reconfigures, so don't flash "starting" for it either.
  if (!retrying && !running) report({ state: 'starting', handVisible: false, faceVisible: false, fps: 0 })
  try {
    // Load only the models in use; each one costs memory and time.
    if (c.hand) await getHandModel()
    if (c.head || c.faceClicks) await getFaceModel()
    if (activeCameraId !== c.cameraId || !stream?.active) await startCamera(c.cameraId)
    const options = { frameAspect: frameAspect(), screenAspect: c.screenAspect }
    if (c.hand) {
      if (hand) hand.configure(c.hand, options)
      else hand = new HandController(c.hand, options)
    } else if (hand) {
      const cmds = hand.reset()
      if (cmds.length) bridge.pointer(cmds)
      hand = null
    }
    if (c.head || c.faceClicks) {
      if (face) face.configure(c.head, c.faceClicks, options)
      else face = new FaceController(c.head, c.faceClicks, options)
    } else {
      face = null
    }
    running = true
    if (loopTimer === null) tick()
  } catch (err) {
    running = false
    stopCamera()
    const problem = describeError(err)
    report({ state: 'error', handVisible: false, faceVisible: false, fps: 0, ...problem })
    // Camera problems often fix themselves (another app lets go, a camera is plugged in,
    // access is turned on), so keep trying quietly.
    if (problem.errorKind !== 'other') scheduleRetry()
  }
}

function scheduleRetry(): void {
  if (retryTimer !== null) return
  retryTimer = window.setTimeout(() => {
    retryTimer = null
    if (config && trackerEnabled(config) && !running) restart(true)
  }, RETRY_MS)
}

function cancelRetry(): void {
  if (retryTimer !== null) window.clearTimeout(retryTimer)
  retryTimer = null
}

// Settings changes arrive here; apply them in order.
let queue: Promise<void> = Promise.resolve()

function restart(retrying = false): void {
  const c = config
  if (c) queue = queue.then(() => start(c, retrying))
}

function stop(): void {
  cancelRetry()
  running = false
  release()
  hand = null
  face = null
  stopCamera()
  report({ state: 'off', handVisible: false, faceVisible: false, fps: 0 })
}

function describeError(err: unknown): Pick<TrackerStatus, 'error' | 'errorKind'> {
  const name = (err as { name?: string })?.name
  if (name === 'NotAllowedError')
    return { errorKind: 'cameraBlocked', error: 'Camera access is turned off for Rector. Turn it on in your privacy settings.' }
  if (name === 'NotFoundError' || name === 'OverconstrainedError')
    return { errorKind: 'noCamera', error: 'No camera found. Plug one in, or choose another camera.' }
  if (name === 'NotReadableError')
    return { errorKind: 'cameraBusy', error: 'Another app is using the camera. Rector will start when it’s free.' }
  return { errorKind: 'other', error: `Tracking couldn't start. ${(err as Error)?.message ?? String(err)}` }
}

bridge.onConfig((c) => {
  config = c
  if (trackerEnabled(c)) cancelRetry()
  queue = queue.then(() => (trackerEnabled(c) ? start(c) : Promise.resolve(stop())))
})

bridge.onRecenter(() => {
  const center = hand?.recenter()
  if (center) bridge.recentered(center)
})

bridge.onSpeaking((speaking) => face?.setSpeaking(speaking))

// A camera was plugged in or unplugged.
navigator.mediaDevices.addEventListener('devicechange', () => {
  if (config && trackerEnabled(config) && (!running || !stream?.active)) {
    cancelRetry()
    restart(!running)
  }
})

window.addEventListener('beforeunload', stop)
bridge.ready()
