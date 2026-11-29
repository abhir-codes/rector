// The settings window: the only window people see. Opened from the tray; closing it
// leaves Rector running in the background.
import { BrowserWindow, shell } from 'electron'
import { appIcon } from './icons'
import { loadPage, preloadPath } from './pages'

let win: BrowserWindow | null = null

export function settingsWindow(): BrowserWindow | null {
  return win && !win.isDestroyed() ? win : null
}

export function openSettings(onClosed: () => void): BrowserWindow {
  const existing = settingsWindow()
  if (existing) {
    if (existing.isMinimized()) existing.restore()
    existing.show()
    existing.focus()
    return existing
  }

  const isMac = process.platform === 'darwin'
  win = new BrowserWindow({
    width: 1080,
    height: 760,
    minWidth: 820,
    minHeight: 560,
    show: false,
    title: 'Rector Settings',
    icon: isMac ? undefined : appIcon(),
    backgroundColor: isMac ? '#F5F5F5' : '#F3F3F3',
    // Draw our own title area but keep the system's real window buttons.
    titleBarStyle: 'hidden',
    ...(isMac
      ? { trafficLightPosition: { x: 20, y: 20 } }
      : { titleBarOverlay: { color: '#F3F3F3', symbolColor: '#1B1B1B', height: 40 } }),
    webPreferences: {
      preload: preloadPath('settings'),
      contextIsolation: true,
      sandbox: true
    }
  })

  win.once('ready-to-show', () => win?.show())
  win.on('closed', () => {
    win = null
    onClosed()
  })
  // Links open in the real browser, never inside the app.
  win.webContents.setWindowOpenHandler(({ url }) => {
    if (url.startsWith('https://')) void shell.openExternal(url)
    return { action: 'deny' }
  })
  win.webContents.on('will-navigate', (e) => e.preventDefault())
  void loadPage(win, 'settings')
  return win
}
