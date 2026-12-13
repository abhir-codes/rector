// Runs the microphone (a hidden page) and speech recognition (a utility process) while a voice
// control is on, and reports what was heard. Both are shut down when voice is off.
import { EventEmitter } from 'node:events'
import { join } from 'node:path'
import { BrowserWindow, app, ipcMain, systemPreferences, utilityProcess, type UtilityProcess } from 'electron'
import { IPC, type ListenerConfig, VOICE_OFF, type VoiceStatus } from '@shared/ipc'
import type { HoldKey } from '@shared/settings'
import type { Keyboard } from '../input'
import { loadPage, preloadPath } from '../pages'
import type { SpeechIn, SpeechOut } from './speech-protocol'

export interface VoiceParts {
  enabled: boolean
  microphoneId: string | null
  /** Push-to-talk key, or null when listening for the wake word. */
  holdKey: HoldKey | null
}

export interface Heard {
  text: string
  /** Said while the hold key was down. */
  hold: boolean
}

interface Events {
  status: [VoiceStatus]
  speaking: [boolean]
  holding: [boolean]
  heard: [Heard]
}

const MOONSHINE = 'sherpa-onnx-moonshine-base-en-quantized-2026-02-27'
const HOLD_POLL_MS = 30

function modelRoot(): string {
  return app.isPackaged ? join(process.resourcesPath, 'models') : join(app.getAppPath(), 'resources', 'models')
}

export class VoiceHost extends EventEmitter<Events> {
  private parts: VoiceParts = { enabled: false, microphoneId: null, holdKey: null }
  private win: BrowserWindow | null = null
  private winReady = false
  private worker: UtilityProcess | null = null
  private workerReady = false
  private mic: { state: 'off' | 'starting' | 'running' | 'error'; error?: string } = { state: 'off' }
  private workerError: string | null = null
  private lastStatus: VoiceStatus = VOICE_OFF
  private holdTimer: NodeJS.Timeout | null = null
  private holding = false
  private restartTimer: NodeJS.Timeout | null = null
  private lastHeard: string | undefined

  constructor(private readonly keyboard: Keyboard) {
    super()
    ipcMain.on(IPC.listenerReady, (e) => {
      if (e.sender !== this.win?.webContents) return
      this.winReady = true
      this.pushConfig()
    })
    ipcMain.on(IPC.listenerAudio, (e, samples: Float32Array) => {
      if (e.sender !== this.win?.webContents || !this.workerReady) return
      this.post({ type: 'audio', samples })
    })
    ipcMain.on(IPC.listenerStatus, (e, s: VoiceHost['mic']) => {
      if (e.sender !== this.win?.webContents) return
      this.mic = s
      this.updateStatus()
    })
  }

  status(): VoiceStatus {
    return this.lastStatus
  }

  configure(parts: VoiceParts): void {
    const was = this.parts.enabled
    this.parts = parts
    if (parts.enabled && !was) void this.start()
    else if (!parts.enabled && was) this.stop()
    else this.pushConfig()
    this.setHoldPolling(parts.enabled ? parts.holdKey : null)
  }

  /** Forget anything half-heard (e.g. after a command so it isn't heard twice). */
  reset(): void {
    this.post({ type: 'reset' })
  }

  destroy(): void {
    this.parts = { ...this.parts, enabled: false }
    this.stop()
  }

  private async start(): Promise<void> {
    this.updateStatus()
    // The self-test's fake microphone needs no permission (and nobody is there to give it).
    const selfTest = process.env['RECTOR_SMOKE_TEST'] === '1'
    if (process.platform === 'darwin' && !selfTest && systemPreferences.getMediaAccessStatus('microphone') !== 'granted') {
      await systemPreferences.askForMediaAccess('microphone').catch(() => false)
      if (!this.parts.enabled) return
    }
    this.startWorker()
    this.openWindow()
  }

  private stop(): void {
    if (this.restartTimer) clearTimeout(this.restartTimer)
    this.restartTimer = null
    this.setHoldPolling(null)
    const win = this.win
    this.win = null
    this.winReady = false
    if (win && !win.isDestroyed()) win.destroy()
    const worker = this.worker
    this.worker = null
    this.workerReady = false
    worker?.kill()
    this.mic = { state: 'off' }
    this.workerError = null
    this.updateStatus()
  }

  private startWorker(): void {
    if (this.worker) return
    const env: Record<string, string> = { ...(process.env as Record<string, string>) }
    if (process.platform === 'darwin') {
      // sherpa-onnx's native library looks for its onnxruntime next to it through this path.
      const lib = join(
        app.isPackaged ? join(process.resourcesPath, 'app.asar.unpacked') : app.getAppPath(),
        'node_modules',
        `sherpa-onnx-darwin-${process.arch}`
      )
      env['DYLD_LIBRARY_PATH'] = [lib, env['DYLD_LIBRARY_PATH']].filter(Boolean).join(':')
    }
    const worker = utilityProcess.fork(join(__dirname, 'speech-worker.js'), [], {
      serviceName: 'Rector speech recognition',
      env,
      stdio: 'pipe'
    })
    this.worker = worker
    this.workerReady = false
    worker.stdout?.on('data', (d: Buffer) => console.log('[speech]', d.toString().trim()))
    worker.stderr?.on('data', (d: Buffer) => console.error('[speech]', d.toString().trim()))
    worker.on('message', (m: SpeechOut) => this.onWorker(m))
    worker.on('exit', (code) => {
      if (this.worker !== worker) return
      this.worker = null
      this.workerReady = false
      if (!this.parts.enabled) return
      console.error('[speech] worker exited', code)
      this.workerError = 'Speech recognition stopped unexpectedly. Restarting…'
      this.updateStatus()
      this.restartTimer = setTimeout(() => {
        this.restartTimer = null
        if (this.parts.enabled) this.startWorker()
      }, 3000)
    })
    const root = modelRoot()
    this.post({ type: 'init', modelDir: join(root, MOONSHINE), vadModel: join(root, 'silero_vad.onnx') })
  }

  private onWorker(m: SpeechOut): void {
    switch (m.type) {
      case 'ready':
        this.workerReady = true
        this.workerError = null
        console.log(`[speech] ready in ${m.loadMs} ms`)
        this.updateStatus()
        break
      case 'error':
        this.workerError = `Speech recognition couldn't start: ${m.message}`
        console.error('[speech]', m.message)
        this.updateStatus()
        break
      case 'speaking':
        this.emit('speaking', m.on)
        break
      case 'text':
        console.log(`[speech] heard ${JSON.stringify(m.text)} (${m.audioMs} ms audio, ${m.decodeMs} ms)`)
        if (m.text) {
          this.lastHeard = m.text
          this.updateStatus()
          this.emit('heard', { text: m.text, hold: m.hold })
        }
        break
    }
  }

  private openWindow(): void {
    if (this.win) return
    this.winReady = false
    const win = new BrowserWindow({
      show: false,
      width: 200,
      height: 100,
      skipTaskbar: true,
      webPreferences: {
        preload: preloadPath('listener'),
        contextIsolation: true,
        sandbox: true,
        backgroundThrottling: false,
        autoplayPolicy: 'no-user-gesture-required'
      }
    })
    this.win = win
    win.webContents.on('render-process-gone', () => {
      if (this.win !== win) return
      this.win = null
      this.winReady = false
      this.mic = { state: 'error', error: 'The microphone stopped unexpectedly. Restarting…' }
      this.updateStatus()
      setTimeout(() => {
        if (this.parts.enabled) this.openWindow()
      }, 2000)
    })
    win.webContents.on('console-message', (event) => {
      if (event.level === 'error' || event.level === 'warning') console.log(`[listener:${event.level}] ${event.message}`)
    })
    void loadPage(win, 'listener')
  }

  private pushConfig(): void {
    if (!this.win || !this.winReady) return
    const config: ListenerConfig = { enabled: this.parts.enabled, microphoneId: this.parts.microphoneId }
    this.win.webContents.send(IPC.listenerConfig, config)
  }

  private setHoldPolling(key: HoldKey | null): void {
    if (this.holdTimer) clearInterval(this.holdTimer)
    this.holdTimer = null
    if (this.holding) this.setHolding(false)
    if (!key) return
    this.holdTimer = setInterval(() => {
      const down = this.keyboard.isHeld(key)
      if (down !== this.holding) this.setHolding(down)
    }, HOLD_POLL_MS)
  }

  private setHolding(down: boolean): void {
    this.holding = down
    this.post({ type: 'hold', on: down })
    this.emit('holding', down)
  }

  private post(m: SpeechIn): void {
    this.worker?.postMessage(m)
  }

  private updateStatus(): void {
    let s: VoiceStatus
    if (!this.parts.enabled) s = VOICE_OFF
    else if (this.workerError) s = { state: 'error', error: this.workerError }
    else if (this.mic.state === 'error') s = { state: 'error', error: this.mic.error ?? 'Microphone not available.' }
    else if (!this.workerReady || this.mic.state !== 'running') s = { state: 'loading' }
    else s = { state: 'listening' }
    if (this.lastHeard && s.state !== 'off') s.lastHeard = this.lastHeard
    const prev = this.lastStatus
    this.lastStatus = s
    if (prev.state !== s.state || prev.error !== s.error || prev.lastHeard !== s.lastHeard) this.emit('status', s)
  }
}
