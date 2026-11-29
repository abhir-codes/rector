// Hidden page that reads the microphone and passes 16 kHz audio to the speech worker.
// Audio stays on this computer: it goes to the main process and from there to the worker.
import type { ListenerBridge, ListenerConfig } from '@shared/ipc'

declare global {
  interface Window {
    rectorListener: ListenerBridge
  }
}

const bridge = window.rectorListener
const RATE = 16000
/** About 64 ms per message at 16 kHz. */
const CHUNK = 1024

let config: ListenerConfig = { enabled: false, microphoneId: null }
let running: { stop: () => void; deviceId: string | null } | null = null
let starting = false

async function start(): Promise<void> {
  if (starting) return
  starting = true
  bridge.status({ state: 'starting' })
  try {
    const constraints: MediaTrackConstraints = {
      channelCount: 1,
      echoCancellation: true,
      // Noise suppression swallows short words like "Click"; the speech model copes with noise itself.
      noiseSuppression: false,
      autoGainControl: true
    }
    if (config.microphoneId) constraints.deviceId = { exact: config.microphoneId }
    let stream: MediaStream
    try {
      stream = await navigator.mediaDevices.getUserMedia({ audio: constraints })
    } catch (err) {
      // The chosen microphone was unplugged: fall back to the default one.
      if (config.microphoneId && err instanceof DOMException && err.name === 'OverconstrainedError') {
        delete constraints.deviceId
        stream = await navigator.mediaDevices.getUserMedia({ audio: constraints })
      } else throw err
    }

    // Ask for 16 kHz directly; Chromium resamples the microphone for us. If that isn't possible,
    // run at the device rate and downsample here.
    let ctx: AudioContext
    let source: MediaStreamAudioSourceNode
    try {
      ctx = new AudioContext({ sampleRate: RATE })
      source = ctx.createMediaStreamSource(stream)
    } catch {
      ctx = new AudioContext()
      source = ctx.createMediaStreamSource(stream)
    }
    const resample = makeResampler(ctx.sampleRate, RATE)
    // ScriptProcessor is old but needs no extra module file, and runs fine in a hidden window.
    const proc = ctx.createScriptProcessor(ctx.sampleRate === RATE ? CHUNK : 4096, 1, 1)
    const mute = ctx.createGain()
    mute.gain.value = 0
    proc.onaudioprocess = (e) => {
      const input = e.inputBuffer.getChannelData(0)
      bridge.audio(resample(input))
    }
    source.connect(proc)
    proc.connect(mute)
    mute.connect(ctx.destination)
    await ctx.resume()

    const track = stream.getAudioTracks()[0]
    track?.addEventListener('ended', () => {
      // Unplugged mid-use: try again in a moment with whatever is there.
      stop()
      setTimeout(() => void apply(), 1000)
    })
    running = {
      deviceId: config.microphoneId,
      stop: () => {
        proc.disconnect()
        source.disconnect()
        stream.getTracks().forEach((t) => t.stop())
        void ctx.close()
      }
    }
    bridge.status({ state: 'running' })
  } catch (err) {
    bridge.status({ state: 'error', error: describe(err) })
    setTimeout(() => void apply(), 5000)
  } finally {
    starting = false
  }
}

function stop(): void {
  running?.stop()
  running = null
}

async function apply(): Promise<void> {
  if (!config.enabled) {
    stop()
    bridge.status({ state: 'off' })
    return
  }
  if (running && running.deviceId === config.microphoneId) return
  stop()
  await start()
}

/** Box-filter downsampler: good enough for speech, and cheap. Only used if 16 kHz capture isn't possible. */
function makeResampler(from: number, to: number): (input: Float32Array) => Float32Array {
  if (from === to) return (input) => new Float32Array(input)
  const ratio = from / to
  return (input) => {
    const out = new Float32Array(Math.floor(input.length / ratio))
    for (let n = 0; n < out.length; n++) {
      const a = Math.floor(n * ratio)
      const b = Math.min(input.length, Math.floor((n + 1) * ratio))
      let sum = 0
      for (let i = a; i < b; i++) sum += input[i]!
      out[n] = sum / Math.max(1, b - a)
    }
    return out
  }
}

function describe(err: unknown): string {
  if (err instanceof DOMException) {
    if (err.name === 'NotAllowedError') return 'Microphone access is blocked.'
    if (err.name === 'NotFoundError') return 'No microphone found.'
    if (err.name === 'NotReadableError') return 'The microphone is in use by another app.'
  }
  return err instanceof Error ? err.message : String(err)
}

bridge.onConfig((c) => {
  config = c
  void apply()
})
navigator.mediaDevices.addEventListener('devicechange', () => {
  if (config.enabled && !running) void apply()
})
bridge.ready()
