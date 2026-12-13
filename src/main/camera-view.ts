// The camera view: an optional small window, above other apps, showing what the camera sees and
// the outline Rector follows. People can drag it anywhere, make it bigger or smaller, or close it.
// It never takes the keyboard focus, so typing keeps going to the app underneath.
import { BrowserWindow, type IpcMainEvent, ipcMain, screen } from 'electron'
import { type CameraViewState, IPC, type PreviewFrame, TRACKER_OFF, type TrackerStatus } from '@shared/ipc'
import { type Box, CAMERA_VIEW_WIDTH, type CameraViewSettings, placeCameraView } from '@shared/settings'
import { loadPage, preloadPath } from './pages'

const isMac = process.platform === 'darwin'
/** How much the + and − buttons change the width. */
const SIZE_STEP = 80
/** Moves and resizes Rector makes itself are ignored this long, so they aren't saved as the person's. */
const OWN_MOVE_MS = 400

export interface CameraViewEvents {
  /** The person moved or resized it. */
  placed(change: Pick<CameraViewSettings, 'width' | 'position'>): void
  /** The person closed it. */
  closed(): void
}

const clampWidth = (w: number): number => Math.round(Math.min(CAMERA_VIEW_WIDTH.max, Math.max(CAMERA_VIEW_WIDTH.min, w)))

export class CameraView {
  private win: BrowserWindow | null = null
  private ready = false
  private aspect = 4 / 3
  private view: CameraViewSettings | null = null
  private subject: CameraViewState['subject'] = 'hand'
  private status: TrackerStatus = TRACKER_OFF
  private drag: { x: number; y: number; bounds: Box } | null = null
  private ownMoveUntil = 0
  /** Frames and pictures shown so far (for the self-test). */
  readonly seen = { frames: 0, pictures: 0 }

  constructor(private readonly events: CameraViewEvents) {
    ipcMain.on(IPC.cameraViewReady, (e) => {
      if (!this.from(e)) return
      this.ready = true
      this.sendState()
    })
    ipcMain.on(IPC.cameraViewClose, (e) => {
      if (this.from(e)) this.events.closed()
    })
    ipcMain.on(IPC.cameraViewResize, (e, step: unknown) => {
      if (this.from(e) && (step === 1 || step === -1)) this.resizeBy(step * SIZE_STEP)
    })
    ipcMain.on(IPC.cameraViewDrag, (e, phase: unknown, x: unknown, y: unknown) => {
      if (!this.from(e) || typeof x !== 'number' || typeof y !== 'number') return
      this.onDrag(phase, x, y)
    })
    const replace = (): void => this.place()
    screen.on('display-removed', replace)
    screen.on('display-metrics-changed', replace)
  }

  /** Open and ready for frames. */
  isOpen(): boolean {
    return this.win !== null && this.ready
  }

  isVisible(): boolean {
    return !!this.win && !this.win.isDestroyed() && this.win.isVisible()
  }

  /**
   * Show or hide it. `active`: a camera control is running, so there's something to see.
   * `subject`: draw the hand (hand mouse) or the face.
   */
  configure(view: CameraViewSettings, active: boolean, subject: CameraViewState['subject']): void {
    this.view = view
    this.subject = subject
    if (!view.show || !active) {
      this.close()
      return
    }
    this.ensure()
    this.place()
    this.sendState()
  }

  setStatus(status: TrackerStatus): void {
    this.status = status
    this.sendState()
  }

  frame(f: PreviewFrame): void {
    const win = this.win
    if (!win || !this.ready) return
    if (f.aspect && Math.abs(f.aspect - this.aspect) > 0.01) {
      this.aspect = f.aspect
      win.setAspectRatio(this.aspect)
      this.place()
    }
    this.seen.frames++
    if (f.image) this.seen.pictures++
    win.webContents.send(IPC.cameraViewFrame, f)
  }

  destroy(): void {
    this.close()
  }

  private from(e: IpcMainEvent): boolean {
    return !!this.win && e.sender === this.win.webContents
  }

  private ensure(): BrowserWindow {
    if (this.win && !this.win.isDestroyed()) return this.win
    this.ready = false
    const win = new BrowserWindow({
      show: false,
      frame: false,
      resizable: true,
      movable: true,
      minimizable: false,
      maximizable: false,
      fullscreenable: false,
      // Never takes the keyboard focus away from the app being used.
      focusable: false,
      skipTaskbar: true,
      alwaysOnTop: true,
      hasShadow: true,
      title: 'Rector camera view',
      backgroundColor: '#1c1c1c',
      minWidth: CAMERA_VIEW_WIDTH.min,
      maxWidth: CAMERA_VIEW_WIDTH.max,
      // macOS: the window never becomes active, so its first click must count.
      acceptFirstMouse: true,
      webPreferences: {
        preload: preloadPath('camera'),
        contextIsolation: true,
        sandbox: true,
        backgroundThrottling: false
      }
    })
    win.setAspectRatio(this.aspect)
    win.setAlwaysOnTop(true, 'floating')
    // Without skipTransformProcessType, macOS briefly hides Rector's other windows each time.
    if (isMac) win.setVisibleOnAllWorkspaces(true, { visibleOnFullScreen: true, skipTransformProcessType: true })
    win.webContents.on('will-navigate', (e) => e.preventDefault())
    win.webContents.setWindowOpenHandler(() => ({ action: 'deny' }))
    win.once('ready-to-show', () => {
      if (this.win === win) win.showInactive()
    })
    // Resized or moved with the window's own edges (not by Rector).
    const userPlaced = (): void => {
      if (this.win !== win || this.drag || Date.now() < this.ownMoveUntil || !this.view) return
      const b = win.getBounds()
      this.events.placed({ width: clampWidth(b.width), position: { x: b.x, y: b.y } })
    }
    win.on('resized', userPlaced)
    win.on('moved', userPlaced)
    win.on('closed', () => {
      if (this.win === win) {
        this.win = null
        this.ready = false
      }
    })
    this.win = win
    void loadPage(win, 'camera')
    return win
  }

  private close(): void {
    const win = this.win
    this.win = null
    this.ready = false
    this.drag = null
    if (win && !win.isDestroyed()) win.destroy()
  }

  /** Put the window where the settings say, kept on a screen. */
  private place(): void {
    const win = this.win
    if (!win || win.isDestroyed() || !this.view || this.drag) return
    const areas = screen.getAllDisplays().map((d) => d.workArea)
    const target = placeCameraView(this.view, this.aspect, areas, screen.getPrimaryDisplay().workArea)
    const b = win.getBounds()
    if (b.x === target.x && b.y === target.y && b.width === target.width && b.height === target.height) return
    this.ownMoveUntil = Date.now() + OWN_MOVE_MS
    win.setBounds(target)
  }

  /** The + and − buttons: grow or shrink toward the nearest screen corner, so it stays in its corner. */
  private resizeBy(delta: number): void {
    const win = this.win
    if (!win || !this.view) return
    const width = clampWidth(this.view.width + delta)
    if (width === this.view.width) return
    if (!this.view.position) {
      this.events.placed({ width, position: null })
      return
    }
    const b = win.getBounds()
    const area = screen.getDisplayMatching(b).workArea
    const height = Math.round(width / this.aspect)
    const right = b.x + b.width / 2 > area.x + area.width / 2
    const bottom = b.y + b.height / 2 > area.y + area.height / 2
    const x = right ? b.x + b.width - width : b.x
    const y = bottom ? b.y + b.height - height : b.y
    this.events.placed({ width, position: { x: Math.round(x), y: Math.round(y) } })
  }

  private onDrag(phase: unknown, x: number, y: number): void {
    const win = this.win
    if (!win || !this.view) return
    if (phase === 'start') {
      this.drag = { x, y, bounds: win.getBounds() }
    } else if (phase === 'move' && this.drag) {
      const { bounds } = this.drag
      win.setBounds({ ...bounds, x: Math.round(bounds.x + x - this.drag.x), y: Math.round(bounds.y + y - this.drag.y) })
    } else if (phase === 'end' && this.drag) {
      this.drag = null
      const b = win.getBounds()
      this.events.placed({ width: this.view.width, position: { x: b.x, y: b.y } })
    }
  }

  private sendState(): void {
    if (!this.win || !this.ready || !this.view) return
    const state: CameraViewState = {
      status: this.status,
      picture: this.view.picture,
      subject: this.subject,
      canGrow: this.view.width < CAMERA_VIEW_WIDTH.max,
      canShrink: this.view.width > CAMERA_VIEW_WIDTH.min
    }
    this.win.webContents.send(IPC.cameraViewState, state)
  }
}
