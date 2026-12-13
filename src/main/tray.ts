// The tray icon (Windows) / menu-bar icon (macOS) and its menu.
import { Menu, type MenuItemConstructorOptions, Tray } from 'electron'
import type { TrackerStatus, VoiceStatus } from '@shared/ipc'
import {
  CAMERA_CONTROLS,
  CONTROL_LABELS,
  type ControlId,
  type Device,
  type Settings,
  VOICE_CONTROLS,
  activeControls,
  isWaiting,
  usesCamera
} from '@shared/settings'
import { trayIcon } from './icons'

export interface TrayActions {
  openSettings(): void
  /** Pause everything; null minutes means until resumed. */
  pause(minutes: number | null): void
  resume(): void
  setDevice(device: Device, on: boolean): void
  /** Show or hide the camera view in the corner of the screen. */
  setCameraView(show: boolean): void
  quit(): void
}

export interface TrayState {
  settings: Settings
  status: TrackerStatus
  voice: VoiceStatus
  paused: { until: number | null } | null
}

const isMac = process.platform === 'darwin'

export class AppTray {
  private readonly tray: Tray
  private dimmed: boolean | null = null

  constructor(private readonly actions: TrayActions) {
    this.tray = new Tray(trayIcon(false))
    this.tray.setToolTip('Rector')
    // Windows: left-click opens settings, right-click shows the menu. macOS: click shows the menu.
    if (!isMac) this.tray.on('click', () => this.actions.openSettings())
  }

  update(state: TrayState): void {
    const { settings, paused } = state
    const active = activeControls(settings)
    const allWaiting = active.length > 0 && active.every((id) => isWaiting(settings, id))
    const dimmed = paused !== null || state.status.state === 'paused' || allWaiting
    if (dimmed !== this.dimmed) {
      this.dimmed = dimmed
      this.tray.setImage(trayIcon(dimmed))
    }

    const { title, detail } = describe(state)
    this.tray.setToolTip(`Rector — ${title}`)

    const pauseItem: MenuItemConstructorOptions = paused
      ? { label: 'Resume', click: () => this.actions.resume() }
      : {
          label: 'Pause',
          submenu: [
            { label: 'For 10 minutes', click: () => this.actions.pause(10) },
            { label: 'For 1 hour', click: () => this.actions.pause(60) },
            { label: 'Until I resume', click: () => this.actions.pause(null) }
          ]
        }

    this.tray.setContextMenu(
      Menu.buildFromTemplate([
        { label: title, enabled: false },
        { label: detail, enabled: false },
        { type: 'separator' },
        {
          label: 'Use camera',
          type: 'checkbox',
          checked: settings.general.cameraOn,
          click: (item) => this.actions.setDevice('camera', item.checked)
        },
        {
          label: 'Show camera view',
          type: 'checkbox',
          checked: settings.cameraView.show,
          // Only something to show while the camera is in use.
          enabled: settings.general.cameraOn && usesCamera(settings),
          click: (item) => this.actions.setCameraView(item.checked)
        },
        {
          label: 'Use microphone',
          type: 'checkbox',
          checked: settings.general.microphoneOn,
          click: (item) => this.actions.setDevice('microphone', item.checked)
        },
        { type: 'separator' },
        pauseItem,
        { type: 'separator' },
        { label: isMac ? 'Settings…' : 'Settings', click: () => this.actions.openSettings() },
        { label: 'Quit Rector', click: () => this.actions.quit() }
      ])
    )
  }

  destroy(): void {
    this.tray.destroy()
  }
}

const names = (ids: ControlId[]): string => ids.map((id) => CONTROL_LABELS[id]).join(' and ')

function describe({ settings, status, voice, paused }: TrayState): { title: string; detail: string } {
  if (paused) {
    if (paused.until === null) return { title: 'Rector is paused', detail: 'Until you resume' }
    const time = new Date(paused.until).toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' })
    return { title: 'Rector is paused', detail: `Resumes at ${time}` }
  }
  const active = activeControls(settings)
  if (active.length === 0) return { title: 'Rector is on', detail: 'No controls turned on' }

  const waiting = active.filter((id) => isWaiting(settings, id))
  if (waiting.length) {
    const cameraOff = !settings.general.cameraOn && waiting.some((id) => CAMERA_CONTROLS.has(id))
    const micOff = !settings.general.microphoneOn && waiting.some((id) => VOICE_CONTROLS.has(id))
    const title = cameraOff && micOff ? 'Camera and microphone are off' : cameraOff ? 'Camera is off' : 'Microphone is off'
    return { title, detail: `Waiting: ${names(waiting)}` }
  }

  if (status.state === 'paused') return { title: 'Hand mouse is paused', detail: 'Open your hand to continue' }
  if (status.state === 'error') return { title: 'Rector needs attention', detail: status.error ?? 'Open Settings for details' }
  if (voice.state === 'error') return { title: 'Rector needs attention', detail: voice.error ?? 'Open Settings for details' }
  return { title: 'Rector is running', detail: active.map((id) => CONTROL_LABELS[id]).join(' · ') }
}
