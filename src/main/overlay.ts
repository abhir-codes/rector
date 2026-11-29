// The two windows Rector draws over other apps: the voice bar near the bottom of the screen, and
// the numbers/grid overlay. Both ignore the mouse and never take focus, so typing and clicking
// keep going to the app underneath.
import { BrowserWindow, type Display, ipcMain, screen } from 'electron'
import { IPC, type OverlayState, type Rect, type VoiceBarState } from '@shared/ipc'
import { loadPage, preloadPath } from './pages'

const isMac = process.platform === 'darwin'
const BAR_W = 520
const BAR_H = 112
const BAR_MARGIN = 20

class FloatingWindow {
  private win: BrowserWindow | null = null
  private ready = false
  private queued: unknown = null

  constructor(
    private readonly hash: 'bar' | 'overlay',
    private readonly channel: string
  ) {
    ipcMain.on(IPC.overlayReady, (e) => {
      if (e.sender !== this.win?.webContents) return
      this.ready = true
      if (this.queued !== null) this.win.webContents.send(this.channel, this.queued)
    })
  }

  send(state: unknown, bounds: Rect, visible: boolean): void {
    if (!visible && !this.win) return
    const win = this.ensure()
    this.queued = state
    if (this.ready) win.webContents.send(this.channel, state)
    if (visible) {
      win.setBounds({
        x: Math.round(bounds.x),
        y: Math.round(bounds.y),
        width: Math.round(bounds.w),
        height: Math.round(bounds.h)
      })
      if (!win.isVisible()) win.showInactive()
      // Some apps push themselves on top when focused; stay above them.
      win.moveTop()
    } else if (win.isVisible()) {
      win.hide()
    }
  }

  destroy(): void {
    if (this.win && !this.win.isDestroyed()) this.win.destroy()
    this.win = null
    this.ready = false
  }

  private ensure(): BrowserWindow {
    if (this.win && !this.win.isDestroyed()) return this.win
    this.ready = false
    const win = new BrowserWindow({
      show: false,
      frame: false,
      transparent: true,
      resizable: false,
      movable: false,
      minimizable: false,
      maximizable: false,
      fullscreenable: false,
      focusable: false,
      skipTaskbar: true,
      hasShadow: false,
      alwaysOnTop: true,
      ...(isMac ? { type: 'panel' } : { type: 'toolbar' }),
      webPreferences: {
        preload: preloadPath('overlay'),
        contextIsolation: true,
        sandbox: true,
        backgroundThrottling: false
      }
    })
    win.setIgnoreMouseEvents(true)
    win.setAlwaysOnTop(true, 'screen-saver')
    if (isMac) win.setVisibleOnAllWorkspaces(true, { visibleOnFullScreen: true })
    win.webContents.on('will-navigate', (e) => e.preventDefault())
    win.on('closed', () => {
      if (this.win === win) {
        this.win = null
        this.ready = false
      }
    })
    this.win = win
    void loadPage(win, 'overlay', this.hash)
    return win
  }
}

export class Overlays {
  private bar = new FloatingWindow('bar', IPC.voiceBar)
  private screenOverlay = new FloatingWindow('overlay', IPC.overlay)
  private overlayDisplay: Display | null = null

  /** The display the cursor is on: where people are looking. */
  activeDisplay(): Display {
    return screen.getDisplayNearestPoint(screen.getCursorScreenPoint())
  }

  showBar(state: VoiceBarState): void {
    const area = (this.overlayDisplay ?? this.activeDisplay()).workArea
    const bounds = {
      x: area.x + (area.width - BAR_W) / 2,
      y: area.y + area.height - BAR_H - BAR_MARGIN,
      w: BAR_W,
      h: BAR_H
    }
    this.bar.send(state, bounds, state.mode !== 'hidden')
  }

  /**
   * Show numbers or the grid over a display. Coordinates in `state` are DIP screen coordinates;
   * the page gets them relative to the display.
   */
  showOverlay(state: OverlayState, display: Display = this.activeDisplay()): void {
    const b = display.bounds
    this.overlayDisplay = state.kind === 'hidden' ? null : display
    const local: OverlayState =
      state.kind === 'grid'
        ? { ...state, region: { ...state.region, x: state.region.x - b.x, y: state.region.y - b.y } }
        : state.kind === 'numbers'
          ? { ...state, items: state.items.map((i) => ({ ...i, x: i.x - b.x, y: i.y - b.y })) }
          : state
    this.screenOverlay.send(local, { x: b.x, y: b.y, w: b.width, h: b.height }, state.kind !== 'hidden')
  }

  destroy(): void {
    this.bar.destroy()
    this.screenOverlay.destroy()
  }
}
