// Speech recognition, in its own utility process so a slow decode never stalls the app.
// Silero VAD finds where speech starts and stops; Moonshine turns each piece into text.
// Everything runs on this computer.
import type { SpeechIn, SpeechOut } from './speech-protocol'


interface SherpaModule {
  OfflineRecognizer: new (config: unknown) => Recognizer
  Vad: new (config: unknown, bufferSeconds: number) => Vad
}
interface Recognizer {
  createStream(): { acceptWaveform(w: { samples: Float32Array; sampleRate: number }): void }
  decode(stream: unknown): void
  getResult(stream: unknown): { text: string }
}
interface Vad {
  acceptWaveform(samples: Float32Array): void
  isEmpty(): boolean
  isDetected(): boolean
  front(enableExternalBuffer: boolean): { samples: Float32Array; start: number }
  pop(): void
  clear(): void
  reset(): void
  flush(): void
}

const RATE = 16000
const WINDOW = 512
/** Audio kept around the speech so the first and last sounds aren't cut off. */
const PRE_ROLL = Math.round(0.25 * RATE)
const POST_ROLL = Math.round(0.15 * RATE)
/** The longest a single hold-to-talk recording may be. */
const MAX_HOLD = 30 * RATE
const HISTORY = 40 * RATE

const port = process.parentPort
const send = (m: SpeechOut): void => port.postMessage(m)

let recognizer: Recognizer | null = null
let vad: Vad | null = null

/** Every sample received, as a ring buffer indexed by absolute sample number. */
const history = new Float32Array(HISTORY)
let total = 0
/** Samples waiting to fill a whole VAD window. */
let pending = new Float32Array(0)
let speaking = false
let holdFrom: number | null = null
/** Absolute sample number where the VAD's own count starts (it restarts from 0 on reset). */
let vadOrigin = 0

function init(modelDir: string, vadModel: string): void {
  try {
    // Loaded here, not at the top, so a missing or broken native library is reported
    // as a clear error instead of the process dying before it can say anything.
    const sherpa = require('sherpa-onnx-node') as SherpaModule
    const t = Date.now()
    recognizer = new sherpa.OfflineRecognizer({
      featConfig: { sampleRate: RATE, featureDim: 80 },
      modelConfig: {
        moonshine: {
          encoder: `${modelDir}/encoder_model.ort`,
          mergedDecoder: `${modelDir}/decoder_model_merged.ort`
        },
        tokens: `${modelDir}/tokens.txt`,
        numThreads: 2,
        provider: 'cpu',
        debug: 0
      }
    })
    vad = new sherpa.Vad(
      {
        sileroVad: {
          model: vadModel,
          threshold: 0.4,
          minSilenceDuration: 0.45,
          minSpeechDuration: 0.15,
          windowSize: WINDOW,
          maxSpeechDuration: 20
        },
        sampleRate: RATE,
        numThreads: 1,
        provider: 'cpu',
        debug: 0
      },
      30
    )
    send({ type: 'ready', loadMs: Date.now() - t })
  } catch (err) {
    send({ type: 'error', message: err instanceof Error ? err.message : String(err) })
  }
}

/** Copy samples [from, to) out of the history, clamped to what is still kept. */
function slice(from: number, to: number): Float32Array {
  const start = Math.max(from, total - HISTORY, 0)
  const end = Math.min(to, total)
  const out = new Float32Array(Math.max(0, end - start))
  for (let i = start; i < end; i++) out[i - start] = history[i % HISTORY]!
  return out
}

function transcribe(samples: Float32Array): string {
  if (!recognizer || samples.length < RATE * 0.2) return ''
  const stream = recognizer.createStream()
  stream.acceptWaveform({ samples, sampleRate: RATE })
  recognizer.decode(stream)
  return recognizer.getResult(stream).text.trim()
}

function emitText(from: number, to: number, hold: boolean): void {
  const samples = slice(from, to)
  const t = Date.now()
  const text = transcribe(samples)
  send({ type: 'text', text, hold, audioMs: Math.round((samples.length / RATE) * 1000), decodeMs: Date.now() - t })
}

function audio(chunk: Float32Array): void {
  for (let i = 0; i < chunk.length; i++) history[(total + i) % HISTORY] = chunk[i]!
  total += chunk.length
  if (!vad) return

  const joined = new Float32Array(pending.length + chunk.length)
  joined.set(pending)
  joined.set(chunk, pending.length)
  let offset = 0
  for (; offset + WINDOW <= joined.length; offset += WINDOW) {
    vad.acceptWaveform(joined.subarray(offset, offset + WINDOW))
    const now = vad.isDetected()
    if (now !== speaking) {
      speaking = now
      send({ type: 'speaking', on: now })
    }
    while (!vad.isEmpty()) {
      const seg = vad.front(false)
      vad.pop()
      // While a key is held, the whole hold is transcribed in one piece when it ends.
      if (holdFrom === null) {
        const start = vadOrigin + seg.start
        emitText(start - PRE_ROLL, start + seg.samples.length + POST_ROLL, false)
      }
    }
  }
  pending = joined.slice(offset)

  if (holdFrom !== null && total - holdFrom > MAX_HOLD) hold(false)
}

function hold(on: boolean): void {
  if (on) {
    holdFrom = total - PRE_ROLL
    return
  }
  if (holdFrom === null) return
  const from = holdFrom
  holdFrom = null
  // Start the VAD afresh so the end of this hold isn't heard again as its own utterance.
  vad?.reset()
  vadOrigin = total
  pending = new Float32Array(0)
  if (speaking) send({ type: 'speaking', on: false })
  speaking = false
  emitText(from, total, true)
}

port.on('message', (e: { data: SpeechIn }) => {
  const m = e.data
  switch (m.type) {
    case 'init':
      init(m.modelDir, m.vadModel)
      break
    case 'audio':
      audio(m.samples instanceof Float32Array ? m.samples : new Float32Array(m.samples))
      break
    case 'hold':
      hold(m.on)
      break
    case 'reset':
      vad?.reset()
      pending = new Float32Array(0)
      vadOrigin = total
      holdFrom = null
      if (speaking) send({ type: 'speaking', on: false })
      speaking = false
      break
  }
})
