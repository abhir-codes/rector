// Rector main process: runs in the background with a tray icon. No window stays open.
import {
  type IpcMainEvent,
  type IpcMainInvokeEvent,
  app,
  desktopCapturer,
  ipcMain,
  powerSaveBlocker,
  session,
  shell,
  systemPreferences
} from 'electron'
import { type AppInfo, type HelperAvailability, IPC, type SystemSettingsPane } from '@shared/ipc'
import { type Settings, needsCamera, needsMicrophone, withDevice } from '@shared/settings'
import { mkdtempSync } from 'node:fs'
import { tmpdir, uptime } from 'node:os'
import { join } from 'node:path'
import { CliAssistant } from './ai/assistant'
import { handleAssetScheme, registerAssetScheme } from './assets'
import { detectHelpers } from './helpers'
import { Keyboard, Pointer, loadDrivers } from './input'
import { Overlays } from './overlay'
import { isOwnPage } from './pages'
import { SettingsStore } from './settings-store'
import { runSmokeTest, smokeTest } from './smoke'
import { openSettings, settingsWindow } from './settings-window'
import { TrackerHost } from './tracker-host'
import { AppTray } from './tray'
import { VoiceController } from './voice/controller'
import { ScanError, checkAutomation, createScanner } from './voice/scanner'
import { VoiceHost } from './voice/voice-host'

// The self-test never touches the real mouse or keyboard.
const dryRun = process.env['RECTOR_DRY_RUN'] === '1' || smokeTest
const isMac = process.platform === 'darwin'

/** Fixed pages only: the settings window picks a pane, never a URL. */
const SYSTEM_SETTINGS_URLS: Partial<Record<NodeJS.Platform, Partial<Record<SystemSettingsPane, string>>>> = {
  darwin: {
    camera: 'x-apple.systempreferences:com.apple.preference.security?Privacy_Camera',
    microphone: 'x-apple.systempreferences:com.apple.preference.security?Privacy_Microphone',
    accessibility: 'x-apple.systempreferences:com.apple.preference.security?Privacy_Accessibility',
    screen: 'x-apple.systempreferences:com.apple.preference.security?Privacy_ScreenCapture',
    automation: 'x-apple.systempreferences:com.apple.preference.security?Privacy_Automation'
  },
  win32: {
    camera: 'ms-settings:privacy-webcam',
    microphone: 'ms-settings:privacy-microphone'
  }
}

registerAssetScheme()

// Development only: keep test runs' settings apart from real ones. The self-test always does.
const testData = smokeTest ? mkdtempSync(join(tmpdir(), 'rector-smoke-')) : process.env['RECTOR_USER_DATA']
if (testData && (smokeTest || !app.isPackaged)) app.setPath('userData', testData)

// Development and self-test only: Chromium's fake camera, and a recording as the microphone.
const fakeMic = process.env['RECTOR_FAKE_MIC']
if (smokeTest || (fakeMic && !app.isPackaged)) {
  app.commandLine.appendSwitch('use-fake-device-for-media-stream')
  app.commandLine.appendSwitch('use-fake-ui-for-media-stream')
  // The self-test plays it on a loop, so it's still heard once speech recognition has loaded.
  if (fakeMic) app.commandLine.appendSwitch('use-file-for-fake-audio-capture', smokeTest ? fakeMic : `${fakeMic}%noloop`)
}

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
  if (smokeTest) {
    // Hand mouse and voice commands: between them they use every part worth checking.
    await store.update((s) => ({
      ...s,
      controls: { ...s.controls, handMouse: true, voiceCommands: true, headMouse: false, numbersGrid: false, dictation: false, faceClicks: false },
      voice: { ...s.voice, aiHelper: 'none' }
    }))
  }

  const { drivers, error: driverError } = await loadDrivers()
  if (driverError) console.error('[input]', driverError)
  if (dryRun) console.log('[input] Dry run: mouse and keyboard actions are logged, not performed.')
  const pointer = new Pointer(drivers?.mouse ?? null, dryRun)
  const keyboard = new Keyboard(drivers?.keyboard ?? null, dryRun)
  const tracker = new TrackerHost(pointer)
  const voice = new VoiceHost(keyboard)
  const overlays = new Overlays()
  /** macOS: whether "show numbers" may ask System Events what's on screen. */
  let automation: 'granted' | 'denied' | 'unknown' = 'unknown'
  const noteAutomation = (next: typeof automation): void => {
    if (next === automation) return
    automation = next
    settingsWindow()?.webContents.send(IPC.appInfoChanged)
  }
  const rawScanner = createScanner()
  const scanner = rawScanner && {
    setEnabled: (on: boolean) => rawScanner.setEnabled(on),
    scan: async () => {
      try {
        const items = await rawScanner.scan()
        if (isMac) noteAutomation('granted')
        return items
      } catch (err) {
        if (isMac && err instanceof ScanError && err.problem === 'automation') noteAutomation('denied')
        throw err
      }
    }
  }
  const assistant = new CliAssistant({ pointer, keyboard, tracker, settings: () => store.get(), dryRun })
  const voiceControl = new VoiceController({
    voice,
    tracker,
    pointer,
    keyboard,
    overlays,
    scanner,
    assistant,
    openSettings: () => showSettings(),
    setDevice: (device, on) => void store.update((s) => withDevice(s, device, on)),
    dryRun
  })
  let helpers: HelperAvailability = { claudeCode: false, codex: false }
  const checkHelpers = async (): Promise<void> => {
    helpers = await detectHelpers().catch(() => helpers)
    refresh()
  }

  /** A pause from the tray menu: until a time, or (until: null) until resumed. */
  let paused: { until: number | null } | null = null
  let pauseTimer: NodeJS.Timeout | null = null
  // The self-test's fake camera needs no permission (and nobody is there to give it).
  let cameraAllowed = !isMac || smokeTest || systemPreferences.getMediaAccessStatus('camera') === 'granted'

  const tray = new AppTray({
    openSettings: showSettings,
    pause(minutes) {
      if (pauseTimer) clearTimeout(pauseTimer)
      pauseTimer = minutes === null ? null : setTimeout(resume, minutes * 60_000)
      paused = { until: minutes === null ? null : Date.now() + minutes * 60_000 }
      refresh()
    },
    resume,
    setDevice: (device, on) => void store.update((s) => withDevice(s, device, on)),
    quit: () => app.quit()
  })

  function resume(): void {
    if (pauseTimer) clearTimeout(pauseTimer)
    pauseTimer = null
    paused = null
    refresh()
  }

  const updateTray = (): void =>
    tray.update({ settings: store.get(), status: tracker.status(), voice: voice.status(), paused })

  function refresh(): void {
    const s = store.get()
    const canControl = drivers !== null || dryRun
    const on = paused === null && canControl
    // The camera and microphone switches close the device itself, not just the controls.
    const cameraOk = on && cameraAllowed && s.general.cameraOn
    tracker.configure({
      hand: cameraOk && s.controls.handMouse ? s.handMouse : null,
      head: cameraOk && s.controls.headMouse ? s.headMouse : null,
      faceClicks: cameraOk && s.controls.faceClicks ? s.faceClicks : null,
      cameraId: s.general.cameraId
    })
    const voiceOn = on && needsMicrophone(s)
    voice.configure({
      enabled: voiceOn,
      microphoneId: s.voice.microphoneId,
      holdKey: s.voice.startListening === 'holdKey' ? s.voice.holdKey : null
    })
    const aiAvailable = s.voice.aiHelper !== 'none' && helpers[s.voice.aiHelper]
    voiceControl.configure(s, voiceOn, aiAvailable)
    scanner?.setEnabled(voiceOn && s.controls.numbersGrid)
    updateTray()
    settingsWindow()?.webContents.send(IPC.appInfoChanged)
    if (isMac && on && needsCamera(s) && !cameraAllowed) void askForCamera()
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
          automation: isMac ? automation : null,
          paused: paused !== null,
          pausedUntil: paused?.until ?? null
        }
      : null
  )
  ipcMain.handle(IPC.settingsGet, (e) => (fromSettings(e) ? store.get() : null))
  ipcMain.handle(IPC.trackerStatusGet, (e) => (fromSettings(e) ? tracker.status() : null))
  ipcMain.handle(IPC.voiceStatusGet, (e) => (fromSettings(e) ? voice.status() : null))
  ipcMain.on(IPC.openSystemSettings, async (e, pane: unknown) => {
    if (!fromSettings(e)) return
    const url = SYSTEM_SETTINGS_URLS[process.platform]?.[pane as SystemSettingsPane]
    if (!url) return
    // macOS lists an app under Screen Recording only after it has tried to record once.
    if (isMac && pane === 'screen') {
      await desktopCapturer.getSources({ types: ['screen'], thumbnailSize: { width: 1, height: 1 } }).catch(() => [])
    }
    void shell.openExternal(url)
  })
  ipcMain.on(IPC.requestAutomation, async (e) => {
    if (!fromSettings(e) || !isMac) return
    const ok = await checkAutomation()
    noteAutomation(ok ? 'granted' : 'denied')
    if (!ok) void shell.openExternal(SYSTEM_SETTINGS_URLS.darwin!.automation!)
  })
  ipcMain.handle(IPC.settingsSave, (e, next: Settings) => (fromSettings(e) ? store.save(next) : store.get()))
  ipcMain.handle(IPC.helpersDetect, async (e) => {
    if (!fromSettings(e)) return null
    helpers = await detectHelpers()
    refresh()
    return helpers
  })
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
  ipcMain.on(IPC.resume, (e) => {
    if (fromSettings(e)) resume()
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
    updateTray()
    settingsWindow()?.webContents.send(IPC.trackerStatus, status)
  })
  voice.on('status', (status) => {
    updateTray()
    settingsWindow()?.webContents.send(IPC.voiceStatus, status)
  })
  tracker.on('preview', (frame) => settingsWindow()?.webContents.send(IPC.preview, frame))
  tracker.on('recentered', (center) => {
    void store.update((s) => ({ ...s, handMouse: { ...s.handMouse, center } }))
  })

  app.on('second-instance', showSettings)
  // macOS: opening Rector again from Finder, Spotlight or Launchpad reaches the running copy here.
  let booted = false
  app.on('activate', () => {
    if (booted) showSettings()
  })
  // Keep running in the tray when the settings window closes.
  app.on('window-all-closed', () => {})
  const shutDown = (): void => {
    assistant.cancel()
    scanner?.setEnabled(false)
    tracker.destroy()
    voice.destroy()
    overlays.destroy()
    pointer.releaseAll()
    tray.destroy()
  }
  app.on('before-quit', shutDown)

  refresh()
  void checkHelpers()
  applyLoginItem(store.get())

  if (smokeTest) {
    showSettings()
    void runSmokeTest({ drivers, driverError, tracker, voice, settingsWindow, scanner, shutDown })
  } else if (!startedAtLogin(store.get())) showSettings()
  booted = true
}

/** Started by the system at sign-in, so it should stay in the background. */
function startedAtLogin(s: Settings): boolean {
  if (process.argv.includes('--background')) return true
  if (!isMac || !app.isPackaged || !s.general.startAtLogin) return false
  // Newer macOS doesn't always say whether it opened Rector at login; a Mac that has only
  // just started up is the next best sign.
  return app.getLoginItemSettings().wasOpenedAtLogin || uptime() < 180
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
