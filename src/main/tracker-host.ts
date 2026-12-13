// Owns the hidden window that reads the camera and runs hand and face tracking.
// The window only exists (and the camera is only on) while a camera control is enabled.
import { EventEmitter } from 'node:events'
import { BrowserWindow, ipcMain, screen } from 'electron'
import {
  IPC,
  type PointerCommand,
  type PreviewFrame,
  TRACKER_OFF,
  type TrackerConfig,
  type TrackerStatus,
  trackerEnabled
} from '@shared/ipc'
import type { Pointer } from './input'
import { loadPage, preloadPath } from './pages'

interface Events {
  status: [TrackerStatus]
  preview: [PreviewFrame]
  recentered: [{ x: number; y: number }]
}

export type TrackerParts = Pick<TrackerConfig, 'hand' | 'head' | 'faceClicks' | 'cameraId'>

const NONE: TrackerParts = { hand: null, head: null, faceClicks: null, cameraId: null }

export class TrackerHost extends EventEmitter<Events> {
  private win: BrowserWindow | null = null
  private ready = false
  private parts: TrackerParts = NONE
  private previewWanted = false
  /** The camera view is open, and whether it shows the picture. */
  private view = { open: false, picture: false }
  private lastStatus: TrackerStatus = TRACKER_OFF
  private restartTimer: NodeJS.Timeout | null = null
  /** Pointer commands are dropped while something else (a voice command) owns the cursor. */
  private muted = false

  constructor(private readonly pointer: Pointer) {
    super()
    ipcMain.on(IPC.trackerReady, (e) => {
      if (e.sender !== this.win?.webContents) return
      this.ready = true
      this.pushConfig()
    })
    ipcMain.on(IPC.pointer, (e, cmds: PointerCommand[]) => {
      if (e.sender !== this.win?.webContents || !this.enabled() || this.muted) return
      this.pointer.apply(cmds)
    })
    ipcMain.on(IPC.trackerStatus, (e, status: TrackerStatus) => {
      if (e.sender !== this.win?.webContents) return
      this.setStatus(status)
    })
    ipcMain.on(IPC.preview, (e, frame: PreviewFrame) => {
      if (e.sender === this.win?.webContents) this.emit('preview', frame)
    })
    ipcMain.on(IPC.recentered, (e, center: { x: number; y: number }) => {
      if (e.sender === this.win?.webContents) this.emit('recentered', center)
    })
    screen.on('display-metrics-changed', () => this.pushConfig())
  }

  status(): TrackerStatus {
    return this.lastStatus
  }

  /** Turn tracking parts on or off and pass along the latest settings. Null parts are off. */
  configure(parts: TrackerParts): void {
    const was = this.enabled()
    this.parts = parts
    const now = this.enabled()
    if (was === now) this.pushConfig()
    else if (now) this.open()
    else this.close()
  }

  setPreviewWanted(wanted: boolean): void {
    this.previewWanted = wanted
    this.pushConfig()
  }

  setCameraView(open: boolean, picture: boolean): void {
    if (open === this.view.open && picture === this.view.picture) return
    this.view = { open, picture }
    this.pushConfig()
  }

  /** The microphone hears speech, so an open mouth isn't a click. */
  setSpeaking(speaking: boolean): void {
    if (this.ready) this.win?.webContents.send(IPC.speaking, speaking)
  }

  /** Ignore tracker pointer commands for a moment (e.g. while a voice command clicks). */
  mute(muted: boolean): void {
    this.muted = muted
  }

  recenter(): void {
    if (this.ready) this.win?.webContents.send(IPC.recenter)
  }

  destroy(): void {
    this.parts = NONE
    this.close()
  }

  private enabled(): boolean {
    return !!(this.parts.hand || this.parts.head || this.parts.faceClicks)
  }

  private open(): void {
    if (this.win) return
    this.ready = false
    this.setStatus({ ...TRACKER_OFF, state: 'starting' })
    const win = new BrowserWindow({
      show: false,
      width: 320,
      height: 240,
      skipTaskbar: true,
      webPreferences: {
        preload: preloadPath('tracker'),
        contextIsolation: true,
        sandbox: true,
        // Hidden windows are throttled by default, which would stall tracking.
        backgroundThrottling: false
      }
    })
    this.win = win
    win.webContents.on('render-process-gone', (_e, details) => {
      console.error('[tracker] renderer gone:', details.reason)
      this.pointer.releaseAll()
      this.win = null
      this.ready = false
      this.setStatus({
        ...TRACKER_OFF,
        state: 'error',
        errorKind: 'crashed',
        error: 'Tracking stopped unexpectedly. Restarting…'
      })
      this.scheduleRestart()
    })
    win.webContents.on('console-message', (event) => {
      if (event.level === 'error' || event.level === 'warning') console.log(`[tracker:${event.level}] ${event.message}`)
    })
    win.on('closed', () => {
      if (this.win === win) {
        this.win = null
        this.ready = false
      }
    })
    void loadPage(win, 'tracker')
  }

  private close(): void {
    if (this.restartTimer) clearTimeout(this.restartTimer)
    this.restartTimer = null
    this.pointer.releaseAll()
    const win = this.win
    this.win = null
    this.ready = false
    if (win && !win.isDestroyed()) win.destroy()
    this.setStatus(TRACKER_OFF)
  }

  private scheduleRestart(): void {
    if (this.restartTimer || !this.enabled()) return
    this.restartTimer = setTimeout(() => {
      this.restartTimer = null
      if (this.enabled()) this.open()
    }, 2000)
  }

  private pushConfig(): void {
    if (!this.win || !this.ready) return
    const { size } = screen.getPrimaryDisplay()
    const config: TrackerConfig = {
      ...this.parts,
      screenAspect: size.width / size.height,
      preview: this.previewWanted || this.view.open,
      picture: this.view.open && this.view.picture
    }
    if (!trackerEnabled(config)) return
    this.win.webContents.send(IPC.trackerConfig, config)
  }

  private setStatus(status: TrackerStatus): void {
    const prev = this.lastStatus
    this.lastStatus = status
    if (status.state === 'paused' && prev.state !== 'paused') this.pointer.releaseAll()
    this.emit('status', status)
  }
}
