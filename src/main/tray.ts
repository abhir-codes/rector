// The tray icon (Windows) / menu-bar icon (macOS) and its menu.
import { Menu, Tray } from 'electron'
import type { TrackerStatus, VoiceStatus } from '@shared/ipc'
import { CONTROL_LABELS, type Settings, activeControls } from '@shared/settings'
import { trayIcon } from './icons'

export interface TrayActions {
  openSettings(): void
  pauseFor(minutes: number): void
  resume(): void
  quit(): void
}

export interface TrayState {
  settings: Settings
  status: TrackerStatus
  voice: VoiceStatus
  pausedUntil: number | null
}

export class AppTray {
  private readonly tray: Tray
  private paused: boolean | null = null

  constructor(private readonly actions: TrayActions) {
    this.tray = new Tray(trayIcon(false))
    this.tray.setToolTip('Rector')
    // Windows: left-click opens settings, right-click shows the menu. macOS: click shows the menu.
    if (process.platform !== 'darwin') this.tray.on('click', () => this.actions.openSettings())
  }

  update(state: TrayState): void {
    const paused = state.pausedUntil !== null || state.status.state === 'paused'
    if (paused !== this.paused) {
      this.paused = paused
      this.tray.setImage(trayIcon(paused))
    }

    const { title, detail } = describe(state)
    this.tray.setToolTip(`Rector — ${title}`)
    this.tray.setContextMenu(
      Menu.buildFromTemplate([
        { label: title, enabled: false },
        { label: detail, enabled: false },
        { type: 'separator' },
        state.pausedUntil !== null
          ? { label: 'Resume now', click: () => this.actions.resume() }
          : { label: 'Pause for 10 minutes', click: () => this.actions.pauseFor(10) },
        { type: 'separator' },
        { label: 'Settings', click: () => this.actions.openSettings() },
        { label: 'Quit Rector', click: () => this.actions.quit() }
      ])
    )
  }

  destroy(): void {
    this.tray.destroy()
  }
}

function describe({ settings, status, voice, pausedUntil }: TrayState): { title: string; detail: string } {
  if (pausedUntil !== null) {
    const time = new Date(pausedUntil).toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' })
    return { title: 'Rector is paused', detail: `Resumes at ${time}` }
  }
  const active = activeControls(settings)
  if (active.length === 0) return { title: 'Rector is on', detail: 'No controls turned on' }
  if (status.state === 'paused') return { title: 'Hand mouse is paused', detail: 'Open your hand to continue' }
  if (status.state === 'error') return { title: 'Rector needs attention', detail: status.error ?? 'Open Settings for details' }
  if (voice.state === 'error') return { title: 'Rector needs attention', detail: voice.error ?? 'Open Settings for details' }
  return { title: 'Rector is running', detail: active.map((id) => CONTROL_LABELS[id]).join(' · ') }
}
