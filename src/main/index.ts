// Rector main process: runs in the background with a tray icon. No window stays open.
import { type IpcMainEvent, type IpcMainInvokeEvent, app, ipcMain, session, shell, systemPreferences } from 'electron'
import { type AppInfo, IPC, type SystemSettingsPane, VOICE_OFF } from '@shared/ipc'
import { type Settings, usesCamera } from '@shared/settings'
import { handleAssetScheme, registerAssetScheme } from './assets'
import { detectHelpers } from './helpers'
import { Keyboard, Pointer, loadDrivers } from './input'
import { isOwnPage } from './pages'
import { SettingsStore } from './settings-store'
import { openSettings, settingsWindow } from './settings-window'
import { TrackerHost } from './tracker-host'
import { AppTray } from './tray'

const dryRun = process.env['RECTOR_DRY_RUN'] === '1'
const isMac = process.platform === 'darwin'

/** Fixed pages only: the settings window picks a pane, never a URL. */
const SYSTEM_SETTINGS_URLS: Partial<Record<NodeJS.Platform, Partial<Record<SystemSettingsPane, string>>>> = {
  darwin: {
    camera: 'x-apple.systempreferences:com.apple.preference.security?Privacy_Camera',
    microphone: 'x-apple.systempreferences:com.apple.preference.security?Privacy_Microphone',
    accessibility: 'x-apple.systempreferences:com.apple.preference.security?Privacy_Accessibility',
    screen: 'x-apple.systempreferences:com.apple.preference.security?Privacy_ScreenCapture'
  },
  win32: {
    camera: 'ms-settings:privacy-webcam',
    microphone: 'ms-settings:privacy-microphone'
  }
}

registerAssetScheme()

if (!app.requestSingleInstanceLock()) {
  app.quit()
} else {
  void boot()
}

async function boot(): Promise<void> {
  await app.whenReady()
  if (isMac) app.dock?.hide()
  handleAssetScheme()
  allowMediaForOwnPagesOnly()

  const store = new SettingsStore()
  await store.load()

  const { drivers, error: driverError } = await loadDrivers()
  if (driverError) console.error('[input]', driverError)
  if (dryRun) console.log('[input] Dry run: mouse and keyboard actions are logged, not performed.')
  const pointer = new Pointer(drivers?.mouse ?? null, dryRun)
  const keyboard = new Keyboard(drivers?.keyboard ?? null, dryRun)
  void keyboard
  const tracker = new TrackerHost(pointer)

  let pausedUntil: number | null = null
  let pauseTimer: NodeJS.Timeout | null = null
  let cameraAllowed = !isMac || systemPreferences.getMediaAccessStatus('camera') === 'granted'

  const tray = new AppTray({
    openSettings: showSettings,
    pauseFor(minutes) {
      pausedUntil = Date.now() + minutes * 60_000
      if (pauseTimer) clearTimeout(pauseTimer)
      pauseTimer = setTimeout(resume, minutes * 60_000)
      refresh()
    },
    resume,
    quit: () => app.quit()
  })

  function resume(): void {
    if (pauseTimer) clearTimeout(pauseTimer)
    pauseTimer = null
    pausedUntil = null
    refresh()
  }

  function refresh(): void {
    const s = store.get()
    const canControl = drivers !== null || dryRun
    const on = pausedUntil === null && canControl
    const cameraOk = on && cameraAllowed
    tracker.configure({
      hand: cameraOk && s.controls.handMouse ? s.handMouse : null,
      head: cameraOk && s.controls.headMouse ? s.headMouse : null,
      faceClicks: cameraOk && s.controls.faceClicks ? s.faceClicks : null,
      cameraId: s.general.cameraId
    })
    tray.update({ settings: s, status: tracker.status(), pausedUntil })
    settingsWindow()?.webContents.send(IPC.appInfoChanged)
    if (isMac && usesCamera(s) && !cameraAllowed) void askForCamera()
  }

  async function askForCamera(): Promise<void> {
    cameraAllowed = await systemPreferences.askForMediaAccess('camera')
    if (cameraAllowed) refresh()
  }

  function showSettings(): void {
    openSettings(() => tracker.setPreviewWanted(false))
  }

  // Only the settings window may call these.
  const fromSettings = (e: IpcMainEvent | IpcMainInvokeEvent): boolean => e.sender === settingsWindow()?.webContents

  ipcMain.handle(IPC.appInfo, (e): AppInfo | null =>
    fromSettings(e)
      ? {
          platform: process.platform,
          version: app.getVersion(),
          dryRun,
          driverError: driverError ?? null,
          accessibilityGranted: isMac ? systemPreferences.isTrustedAccessibilityClient(false) : null,
          cameraGranted: isMac ? systemPreferences.getMediaAccessStatus('camera') === 'granted' : null,
          microphoneGranted: isMac ? systemPreferences.getMediaAccessStatus('microphone') === 'granted' : null,
          screenGranted: isMac ? systemPreferences.getMediaAccessStatus('screen') === 'granted' : null,
          pausedUntil
        }
      : null
  )
  ipcMain.handle(IPC.settingsGet, (e) => (fromSettings(e) ? store.get() : null))
  ipcMain.handle(IPC.trackerStatusGet, (e) => (fromSettings(e) ? tracker.status() : null))
  ipcMain.handle(IPC.voiceStatusGet, (e) => (fromSettings(e) ? VOICE_OFF : null))
  ipcMain.on(IPC.openSystemSettings, (e, pane: unknown) => {
    if (!fromSettings(e)) return
    const url = SYSTEM_SETTINGS_URLS[process.platform]?.[pane as SystemSettingsPane]
    if (url) void shell.openExternal(url)
  })
  ipcMain.handle(IPC.settingsSave, (e, next: Settings) => (fromSettings(e) ? store.save(next) : store.get()))
  ipcMain.handle(IPC.helpersDetect, (e) => (fromSettings(e) ? detectHelpers() : null))
  ipcMain.on(IPC.requestAccessibility, (e) => {
    // Asking adds Rector to the list (and may show the system prompt); opening the pane makes sure
    // something visible happens even when macOS has already shown its prompt once.
    if (fromSettings(e) && isMac && !systemPreferences.isTrustedAccessibilityClient(true)) {
      void shell.openExternal(SYSTEM_SETTINGS_URLS.darwin!.accessibility!)
    }
  })
  ipcMain.on(IPC.quit, (e) => {
    if (fromSettings(e)) app.quit()
  })
  ipcMain.on(IPC.recenter, (e) => {
    if (fromSettings(e)) tracker.recenter()
  })
  ipcMain.on(IPC.previewWanted, (e, wanted: unknown) => {
    if (fromSettings(e)) tracker.setPreviewWanted(wanted === true)
  })

  store.on('changed', (s) => {
    refresh()
    applyLoginItem(s)
    settingsWindow()?.webContents.send(IPC.settingsChanged, s)
  })
  tracker.on('status', (status) => {
    tray.update({ settings: store.get(), status, pausedUntil })
    settingsWindow()?.webContents.send(IPC.trackerStatus, status)
  })
  tracker.on('preview', (frame) => settingsWindow()?.webContents.send(IPC.preview, frame))
  tracker.on('recentered', (center) => {
    void store.update((s) => ({ ...s, handMouse: { ...s.handMouse, center } }))
  })

  app.on('second-instance', showSettings)
  // Keep running in the tray when the settings window closes.
  app.on('window-all-closed', () => {})
  app.on('before-quit', () => {
    tracker.destroy()
    pointer.releaseAll()
    tray.destroy()
  })

  refresh()
  applyLoginItem(store.get())

  const startedAtLogin = process.argv.includes('--background') || app.getLoginItemSettings().wasOpenedAtLogin
  if (!startedAtLogin) showSettings()
}

function applyLoginItem(s: Settings): void {
  // In development this would register the bare Electron binary, so only do it in real builds.
  if (!app.isPackaged) return
  app.setLoginItemSettings({ openAtLogin: s.general.startAtLogin, args: ['--background'] })
}

/** Camera and microphone are only for Rector's own pages. Nothing else is ever granted. */
function allowMediaForOwnPagesOnly(): void {
  const ses = session.defaultSession
  ses.setPermissionRequestHandler((wc, permission, callback) => {
    callback(permission === 'media' && isOwnPage(wc.getURL()))
  })
  ses.setPermissionCheckHandler((wc, permission) => permission === 'media' && !!wc && isOwnPage(wc.getURL()))
}
