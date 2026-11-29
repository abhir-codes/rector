// Prepares the files Rector needs at runtime, under resources/ (bundled into the installer):
//   mediapipe/wasm     MediaPipe's WebAssembly runtime, copied from node_modules
//   mediapipe/models   hand and face tracking models, from Google's model storage
//   models/            offline speech models (voice activity + speech-to-text), from the
//                      sherpa-onnx project's releases on GitHub
// Runs automatically after `npm install`. Already-present files are left alone.
import { execFile } from 'node:child_process'
import { copyFile, mkdir, readdir, rm, stat, writeFile } from 'node:fs/promises'
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { promisify } from 'node:util'

const run = promisify(execFile)
const root = join(dirname(fileURLToPath(import.meta.url)), '..')
const wasmSrc = join(root, 'node_modules', '@mediapipe', 'tasks-vision', 'wasm')
const wasmDest = join(root, 'resources', 'mediapipe', 'wasm')
const visionDir = join(root, 'resources', 'mediapipe', 'models')
const speechDir = join(root, 'resources', 'models')

const SHERPA = 'https://github.com/k2-fsa/sherpa-onnx/releases/download/asr-models'
export const MOONSHINE = 'sherpa-onnx-moonshine-base-en-quantized-2026-02-27'

const VISION_MODELS = [
  {
    file: 'hand_landmarker.task',
    url: 'https://storage.googleapis.com/mediapipe-models/hand_landmarker/hand_landmarker/float16/1/hand_landmarker.task'
  },
  {
    file: 'face_landmarker.task',
    url: 'https://storage.googleapis.com/mediapipe-models/face_landmarker/face_landmarker/float16/1/face_landmarker.task'
  }
]

async function exists(path) {
  try {
    await stat(path)
    return true
  } catch {
    return false
  }
}

async function download(url, target) {
  console.log(`[setup-assets] Downloading ${url}`)
  const res = await fetch(url)
  if (!res.ok) throw new Error(`Download failed: HTTP ${res.status} for ${url}`)
  await writeFile(target, Buffer.from(await res.arrayBuffer()))
}

async function copyWasm() {
  if (!(await exists(wasmSrc))) {
    console.warn('[setup-assets] @mediapipe/tasks-vision is not installed yet; skipping wasm copy.')
    return
  }
  await mkdir(wasmDest, { recursive: true })
  for (const name of await readdir(wasmSrc)) await copyFile(join(wasmSrc, name), join(wasmDest, name))
  console.log('[setup-assets] Copied MediaPipe wasm files.')
}

async function visionModels() {
  await mkdir(visionDir, { recursive: true })
  for (const { file, url } of VISION_MODELS) {
    const target = join(visionDir, file)
    if (!(await exists(target))) await download(url, target)
  }
}

async function speechModels() {
  await mkdir(speechDir, { recursive: true })
  const vad = join(speechDir, 'silero_vad.onnx')
  if (!(await exists(vad))) await download(`${SHERPA}/silero_vad.onnx`, vad)

  if (await exists(join(speechDir, MOONSHINE, 'tokens.txt'))) return
  const archive = join(speechDir, `${MOONSHINE}.tar.bz2`)
  await download(`${SHERPA}/${MOONSHINE}.tar.bz2`, archive)
  // tar ships with Windows 10+ and macOS and understands .bz2.
  await run('tar', ['-xjf', archive, '-C', speechDir])
  await rm(archive)
  await rm(join(speechDir, MOONSHINE, 'test_wavs'), { recursive: true, force: true })
  console.log('[setup-assets] Speech model ready.')
}

await copyWasm()
await visionModels()
await speechModels()
