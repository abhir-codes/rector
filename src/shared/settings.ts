// Settings shape, defaults, and the rules for which controls can be on together.
// Pure module: used by the main process, the settings window, and tests.

export const CONTROL_IDS = [
  'handMouse',
  'headMouse',
  'numbersGrid',
  'voiceCommands',
  'dictation',
  'faceClicks'
] as const

export type ControlId = (typeof CONTROL_IDS)[number]

export const CONTROL_LABELS: Record<ControlId, string> = {
  handMouse: 'Hand mouse',
  headMouse: 'Head mouse',
  numbersGrid: 'Numbers and grid',
  voiceCommands: 'Voice commands',
  dictation: 'Dictation',
  faceClicks: 'Face clicks'
}

/** Controls that exist in this build. */
export const AVAILABLE_CONTROLS: ReadonlySet<ControlId> = new Set<ControlId>(CONTROL_IDS)

/** How many controls can be on at the same time. */
export const MAX_ACTIVE_CONTROLS = 2

/** Pairs that can never be on together because they drive the same cursor. */
const CONFLICTS: ReadonlyArray<readonly [ControlId, ControlId]> = [['handMouse', 'headMouse']]

/** Controls that need the camera. */
export const CAMERA_CONTROLS: ReadonlySet<ControlId> = new Set<ControlId>(['handMouse', 'headMouse', 'faceClicks'])
/** Controls that need the microphone. */
export const VOICE_CONTROLS: ReadonlySet<ControlId> = new Set<ControlId>(['voiceCommands', 'dictation', 'numbersGrid'])

export type Hand = 'right' | 'left' | 'either'
/** relative: moves like a trackpad, with acceleration. absolute: a box in the camera maps to the screen. */
export type Movement = 'relative' | 'absolute'

export type PinchAction = 'click' | 'doubleClick' | 'none'
export type MiddlePinchAction = 'rightClick' | 'click' | 'none'
export type HoldAction = 'drag' | 'none'
export type TwoFingerAction = 'scroll' | 'none'
export type FistAction = 'pause' | 'none'

export interface HandMouseSettings {
  hand: Hand
  movement: Movement
  /** Trackpad style: 0 = slow and precise, 1 = fast. */
  speed: number
  /** 0 = most responsive, 1 = smoothest. */
  smoothing: number
  /** Point style: width of the active box as a fraction of the camera frame. Smaller = less hand movement. */
  area: number
  /** Point style: centre of the active box in mirrored camera coordinates (0–1). */
  center: { x: number; y: number }
  gestures: {
    pinchIndex: PinchAction
    pinchMiddle: MiddlePinchAction
    pinchHold: HoldAction
    twoFingers: TwoFingerAction
    fist: FistAction
  }
}

export interface HeadMouseSettings {
  /** 0 = slow and precise, 1 = fast. */
  speed: number
  smoothing: number
  /** Click by holding the cursor still. */
  dwellClick: boolean
  /** How long to hold still before a dwell click. */
  dwellMs: number
}

export type MouthAction = 'click' | 'doubleClick' | 'none'
export type BrowAction = 'rightClick' | 'click' | 'none'

export interface FaceClickSettings {
  mouthOpen: MouthAction
  eyebrowsRaise: BrowAction
  /** 0 = needs a big expression, 1 = reacts to small ones. */
  sensitivity: number
}

export type StartListening = 'wakeWord' | 'holdKey'
/** rightMeta is Right Command, offered on Macs only (MacBook keyboards have no right Control). */
export type HoldKey = 'rightCtrl' | 'rightAlt' | 'rightMeta'

/** The hold keys offered on each system, best first. */
export function holdKeysFor(platform: string | undefined): readonly HoldKey[] {
  return platform === 'darwin' ? ['rightAlt', 'rightMeta', 'rightCtrl'] : ['rightCtrl', 'rightAlt']
}

export function holdKeyLabel(key: HoldKey, platform: string | undefined): string {
  const mac = platform === 'darwin'
  if (key === 'rightAlt') return mac ? 'Right Option' : 'Right Alt'
  if (key === 'rightMeta') return mac ? 'Right Command' : 'Right Windows key'
  return mac ? 'Right Control' : 'Right Ctrl'
}
export type AiHelper = 'claudeCode' | 'codex' | 'none'

export interface VoiceSettings {
  startListening: StartListening
  wakeWord: string
  holdKey: HoldKey
  microphoneId: string | null
  /** Voice clicks land where the cursor was when you started talking. */
  freezeCursorWhileTalking: boolean
  aiHelper: AiHelper
  confirmRiskyActions: boolean
}

export interface GeneralSettings {
  startAtLogin: boolean
  /** Camera for hand, head and face tracking. null = system default. */
  cameraId: string | null
  /** Off closes the camera, whatever controls are on. Switched from the tray menu or Privacy. */
  cameraOn: boolean
  /** Off closes the microphone, whatever controls are on. */
  microphoneOn: boolean
  /** The first-run welcome has been finished or skipped. */
  welcomeDone: boolean
}

/** The small window in a corner of the screen that shows what the camera sees. */
export interface CameraViewSettings {
  show: boolean
  /** Show the camera picture under the outline. Off shows the outline only. */
  picture: boolean
  /** Width in screen points. The height follows the camera's shape. */
  width: number
  /** Top-left corner in screen points, or null for the bottom-right corner of the main screen. */
  position: { x: number; y: number } | null
}

export interface Settings {
  version: 1
  controls: Record<ControlId, boolean>
  handMouse: HandMouseSettings
  headMouse: HeadMouseSettings
  faceClicks: FaceClickSettings
  voice: VoiceSettings
  general: GeneralSettings
  cameraView: CameraViewSettings
}

export const DEFAULT_SETTINGS: Settings = {
  version: 1,
  controls: {
    handMouse: true,
    headMouse: false,
    numbersGrid: false,
    voiceCommands: false,
    dictation: false,
    faceClicks: false
  },
  handMouse: {
    hand: 'right',
    movement: 'relative',
    speed: 0.5,
    smoothing: 0.5,
    area: 0.4,
    center: { x: 0.5, y: 0.55 },
    gestures: {
      pinchIndex: 'click',
      pinchMiddle: 'rightClick',
      pinchHold: 'drag',
      twoFingers: 'scroll',
      fist: 'pause'
    }
  },
  headMouse: {
    speed: 0.5,
    smoothing: 0.5,
    dwellClick: false,
    dwellMs: 1000
  },
  faceClicks: {
    mouthOpen: 'click',
    eyebrowsRaise: 'rightClick',
    sensitivity: 0.5
  },
  voice: {
    startListening: 'wakeWord',
    wakeWord: 'Hey Rector',
    holdKey: 'rightCtrl',
    microphoneId: null,
    freezeCursorWhileTalking: true,
    aiHelper: 'claudeCode',
    confirmRiskyActions: true
  },
  general: {
    startAtLogin: false,
    cameraId: null,
    cameraOn: true,
    microphoneOn: true,
    welcomeDone: false
  },
  cameraView: {
    show: false,
    picture: true,
    width: 280,
    position: null
  }
}

export const AREA_RANGE = { min: 0.2, max: 0.9 } as const
export const DWELL_RANGE = { min: 500, max: 2500 } as const
export const CAMERA_VIEW_WIDTH = { min: 160, max: 560 } as const

export function activeControls(settings: Settings): ControlId[] {
  return CONTROL_IDS.filter((id) => settings.controls[id])
}

export function conflictsWith(id: ControlId): ControlId[] {
  return CONFLICTS.flatMap(([a, b]) => (a === id ? [b] : b === id ? [a] : []))
}

/** The control that blocks `id` from being turned on, if any. */
export function blockingConflict(settings: Settings, id: ControlId): ControlId | null {
  return conflictsWith(id).find((other) => settings.controls[other]) ?? null
}

/** A control that is turned on uses the camera (it may still be waiting for the camera switch). */
export const usesCamera = (s: Settings): boolean => activeControls(s).some((id) => CAMERA_CONTROLS.has(id))
/** A control that is turned on uses the microphone (it may still be waiting for the microphone switch). */
export const usesVoice = (s: Settings): boolean => activeControls(s).some((id) => VOICE_CONTROLS.has(id))

/** The camera should be open right now (ignoring a pause). */
export const needsCamera = (s: Settings): boolean => s.general.cameraOn && usesCamera(s)
/** The microphone should be open right now (ignoring a pause). */
export const needsMicrophone = (s: Settings): boolean => s.general.microphoneOn && usesVoice(s)

/** Whether a turned-on control is held back because its camera or microphone is switched off. */
export function isWaiting(s: Settings, id: ControlId): boolean {
  return (CAMERA_CONTROLS.has(id) && !s.general.cameraOn) || (VOICE_CONTROLS.has(id) && !s.general.microphoneOn)
}

export type Device = 'camera' | 'microphone'

export function withDevice(s: Settings, device: Device, on: boolean): Settings {
  const key = device === 'camera' ? 'cameraOn' : 'microphoneOn'
  return { ...s, general: { ...s.general, [key]: on } }
}

export type ToggleResult =
  | { kind: 'ok'; settings: Settings }
  | { kind: 'conflict'; with: ControlId }
  | { kind: 'needsReplace'; candidates: ControlId[] }
  | { kind: 'unavailable' }

/** Try to turn a control on or off without breaking the rules. */
export function toggleControl(
  settings: Settings,
  id: ControlId,
  on: boolean,
  available: ReadonlySet<ControlId> = AVAILABLE_CONTROLS
): ToggleResult {
  if (!on) return { kind: 'ok', settings: withControl(settings, id, false) }
  if (!available.has(id)) return { kind: 'unavailable' }
  if (settings.controls[id]) return { kind: 'ok', settings }

  const conflict = blockingConflict(settings, id)
  if (conflict) return { kind: 'conflict', with: conflict }

  const active = activeControls(settings)
  if (active.length >= MAX_ACTIVE_CONTROLS) return { kind: 'needsReplace', candidates: active }

  return { kind: 'ok', settings: withControl(settings, id, true) }
}

/** Turn `id` on and `replace` off in one step (used after the "which one?" prompt). */
export function replaceControl(
  settings: Settings,
  id: ControlId,
  replace: ControlId,
  available: ReadonlySet<ControlId> = AVAILABLE_CONTROLS
): ToggleResult {
  const without = withControl(settings, replace, false)
  return toggleControl(without, id, true, available)
}

function withControl(settings: Settings, id: ControlId, on: boolean): Settings {
  return { ...settings, controls: { ...settings.controls, [id]: on } }
}

const clamp = (v: number, min: number, max: number): number => Math.min(max, Math.max(min, v))

/**
 * Merge a stored (possibly old or hand-edited) settings object onto the defaults,
 * dropping unknown keys and repairing values that break the rules.
 */
export function normalizeSettings(
  input: unknown,
  available: ReadonlySet<ControlId> = AVAILABLE_CONTROLS,
  platform?: string
): Settings {
  const raw = (typeof input === 'object' && input !== null ? input : {}) as Partial<Settings>
  const d = DEFAULT_SETTINGS

  const controls = { ...d.controls }
  for (const id of CONTROL_IDS) {
    const v = raw.controls?.[id]
    if (typeof v === 'boolean') controls[id] = v && available.has(id)
  }
  // Repair rule violations: drop later conflicting controls, then cap the count.
  for (const [a, b] of CONFLICTS) if (controls[a] && controls[b]) controls[b] = false
  let count = 0
  for (const id of CONTROL_IDS) {
    if (controls[id] && ++count > MAX_ACTIVE_CONTROLS) controls[id] = false
  }

  const pick = <T extends string>(v: unknown, allowed: readonly T[], fallback: T): T =>
    allowed.includes(v as T) ? (v as T) : fallback
  const num = (v: unknown, fallback: number, min: number, max: number): number =>
    typeof v === 'number' && Number.isFinite(v) ? clamp(v, min, max) : fallback
  const bool = (v: unknown, fallback: boolean): boolean => (typeof v === 'boolean' ? v : fallback)
  const str = (v: unknown): string | null => (typeof v === 'string' && v ? v : null)

  const hm = (raw.handMouse ?? {}) as Partial<HandMouseSettings> & { cameraId?: unknown }
  const g = (hm.gestures ?? {}) as Partial<HandMouseSettings['gestures']>
  const head = (raw.headMouse ?? {}) as Partial<HeadMouseSettings>
  const face = (raw.faceClicks ?? {}) as Partial<FaceClickSettings>
  const voice = (raw.voice ?? {}) as Partial<VoiceSettings>
  const general = (raw.general ?? {}) as Partial<GeneralSettings>
  const view = (raw.cameraView ?? {}) as Partial<CameraViewSettings>
  const pos = view.position
  const coord = (v: unknown): number | null => (typeof v === 'number' && Number.isFinite(v) ? Math.round(v) : null)
  const position =
    pos && typeof pos === 'object' && coord(pos.x) !== null && coord(pos.y) !== null
      ? { x: coord(pos.x)!, y: coord(pos.y)! }
      : null

  return {
    version: 1,
    controls,
    handMouse: {
      hand: pick(hm.hand, ['right', 'left', 'either'] as const, d.handMouse.hand),
      movement: pick(hm.movement, ['relative', 'absolute'] as const, d.handMouse.movement),
      speed: num(hm.speed, d.handMouse.speed, 0, 1),
      smoothing: num(hm.smoothing, d.handMouse.smoothing, 0, 1),
      area: num(hm.area, d.handMouse.area, AREA_RANGE.min, AREA_RANGE.max),
      center: {
        x: num(hm.center?.x, d.handMouse.center.x, 0, 1),
        y: num(hm.center?.y, d.handMouse.center.y, 0, 1)
      },
      gestures: {
        pinchIndex: pick(g.pinchIndex, ['click', 'doubleClick', 'none'] as const, d.handMouse.gestures.pinchIndex),
        pinchMiddle: pick(g.pinchMiddle, ['rightClick', 'click', 'none'] as const, d.handMouse.gestures.pinchMiddle),
        pinchHold: pick(g.pinchHold, ['drag', 'none'] as const, d.handMouse.gestures.pinchHold),
        twoFingers: pick(g.twoFingers, ['scroll', 'none'] as const, d.handMouse.gestures.twoFingers),
        fist: pick(g.fist, ['pause', 'none'] as const, d.handMouse.gestures.fist)
      }
    },
    headMouse: {
      speed: num(head.speed, d.headMouse.speed, 0, 1),
      smoothing: num(head.smoothing, d.headMouse.smoothing, 0, 1),
      dwellClick: bool(head.dwellClick, d.headMouse.dwellClick),
      dwellMs: Math.round(num(head.dwellMs, d.headMouse.dwellMs, DWELL_RANGE.min, DWELL_RANGE.max))
    },
    faceClicks: {
      mouthOpen: pick(face.mouthOpen, ['click', 'doubleClick', 'none'] as const, d.faceClicks.mouthOpen),
      eyebrowsRaise: pick(face.eyebrowsRaise, ['rightClick', 'click', 'none'] as const, d.faceClicks.eyebrowsRaise),
      sensitivity: num(face.sensitivity, d.faceClicks.sensitivity, 0, 1)
    },
    voice: {
      startListening: pick(voice.startListening, ['wakeWord', 'holdKey'] as const, d.voice.startListening),
      wakeWord:
        typeof voice.wakeWord === 'string' && voice.wakeWord.trim() ? voice.wakeWord.trim().slice(0, 40) : d.voice.wakeWord,
      holdKey: pick(voice.holdKey, holdKeysFor(platform), holdKeysFor(platform)[0]!),
      microphoneId: str(voice.microphoneId),
      freezeCursorWhileTalking: bool(voice.freezeCursorWhileTalking, d.voice.freezeCursorWhileTalking),
      aiHelper: pick(voice.aiHelper, ['claudeCode', 'codex', 'none'] as const, d.voice.aiHelper),
      confirmRiskyActions: bool(voice.confirmRiskyActions, d.voice.confirmRiskyActions)
    },
    general: {
      startAtLogin: bool(general.startAtLogin, d.general.startAtLogin),
      // Older builds kept the camera under handMouse.
      cameraId: str(general.cameraId) ?? str(hm.cameraId),
      cameraOn: bool(general.cameraOn, d.general.cameraOn),
      microphoneOn: bool(general.microphoneOn, d.general.microphoneOn),
      welcomeDone: bool(general.welcomeDone, d.general.welcomeDone)
    },
    cameraView: {
      show: bool(view.show, d.cameraView.show),
      picture: bool(view.picture, d.cameraView.picture),
      width: Math.round(num(view.width, d.cameraView.width, CAMERA_VIEW_WIDTH.min, CAMERA_VIEW_WIDTH.max)),
      position
    }
  }
}

/** What the welcome asks: how to move the pointer, and whether to use voice. */
export type PointerChoice = 'hand' | 'head' | 'none'

export function pointerChoice(s: Settings): PointerChoice {
  return s.controls.handMouse ? 'hand' : s.controls.headMouse ? 'head' : 'none'
}

/**
 * Apply the welcome's choices. Other controls stay as they were if there's room for them.
 * Head mouse needs some way to click, so holding still clicks unless face clicks are on.
 */
export function applyWelcomeChoice(s: Settings, pointer: PointerChoice, voice: boolean): Settings {
  const controls = { ...s.controls, handMouse: pointer === 'hand', headMouse: pointer === 'head', voiceCommands: voice }
  const chosen = new Set<ControlId>(CONTROL_IDS.filter((id) => controls[id] && (id === 'handMouse' || id === 'headMouse' || id === 'voiceCommands')))
  let room = MAX_ACTIVE_CONTROLS - chosen.size
  for (const id of CONTROL_IDS) {
    if (!controls[id] || chosen.has(id)) continue
    if (room > 0 && !conflictsWith(id).some((other) => controls[other])) room--
    else controls[id] = false
  }
  const headMouse = pointer === 'head' && !controls.faceClicks ? { ...s.headMouse, dwellClick: true } : s.headMouse
  return { ...s, controls, headMouse }
}

export interface Box {
  x: number
  y: number
  width: number
  height: number
}

const CORNER_MARGIN = 16

/**
 * Where the camera view goes. A saved spot is kept if the window's middle is still on a screen
 * (moved fully onto it); otherwise, or with no saved spot, it goes in the bottom-right corner
 * of the main screen.
 */
export function placeCameraView(view: CameraViewSettings, aspect: number, workAreas: readonly Box[], primary: Box): Box {
  const width = Math.round(clamp(view.width, CAMERA_VIEW_WIDTH.min, CAMERA_VIEW_WIDTH.max))
  const height = Math.round(width / (aspect > 0 ? aspect : 4 / 3))
  const p = view.position
  if (p) {
    const cx = p.x + width / 2
    const cy = p.y + height / 2
    const area = workAreas.find((a) => cx >= a.x && cx < a.x + a.width && cy >= a.y && cy < a.y + a.height)
    if (area) {
      return {
        x: Math.round(clamp(p.x, area.x, area.x + area.width - width)),
        y: Math.round(clamp(p.y, area.y, area.y + area.height - height)),
        width,
        height
      }
    }
  }
  return {
    x: primary.x + primary.width - width - CORNER_MARGIN,
    y: primary.y + primary.height - height - CORNER_MARGIN,
    width,
    height
  }
}
