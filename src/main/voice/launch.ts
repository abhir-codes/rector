// "Open <app>": well-known apps are started directly; anything else is found the way a person
// would, by typing its name into Start (Windows) or Spotlight (macOS).
import { execFile, spawn } from 'node:child_process'
import { shell } from 'electron'
import type { Keyboard } from '../input'

const sleep = (ms: number): Promise<void> => new Promise((r) => setTimeout(r, ms))

/** Spoken name → what `start` understands (an App Paths name or a URI). */
const WINDOWS_APPS: Record<string, string> = {
  notepad: 'notepad',
  calculator: 'calc',
  calc: 'calc',
  paint: 'mspaint',
  'file explorer': 'explorer',
  explorer: 'explorer',
  files: 'explorer',
  'my files': 'explorer',
  'task manager': 'taskmgr',
  'command prompt': 'cmd',
  terminal: 'wt',
  'windows terminal': 'wt',
  powershell: 'powershell',
  'windows settings': 'ms-settings:',
  'pc settings': 'ms-settings:',
  'control panel': 'control',
  chrome: 'chrome',
  'google chrome': 'chrome',
  edge: 'msedge',
  'microsoft edge': 'msedge',
  firefox: 'firefox',
  word: 'winword',
  'microsoft word': 'winword',
  excel: 'excel',
  'microsoft excel': 'excel',
  powerpoint: 'powerpnt',
  'power point': 'powerpnt',
  outlook: 'outlook',
  store: 'ms-windows-store:',
  'microsoft store': 'ms-windows-store:',
  photos: 'ms-photos:',
  camera: 'microsoft.windows.camera:',
  clock: 'ms-clock:',
  alarms: 'ms-clock:',
  'vs code': 'code',
  vscode: 'code',
  'visual studio code': 'code'
}

const MAC_APPS: Record<string, string> = {
  calculator: 'Calculator',
  chrome: 'Google Chrome',
  'google chrome': 'Google Chrome',
  safari: 'Safari',
  firefox: 'Firefox',
  notes: 'Notes',
  finder: 'Finder',
  files: 'Finder',
  terminal: 'Terminal',
  'system settings': 'System Settings',
  'system preferences': 'System Settings',
  'mac settings': 'System Settings',
  word: 'Microsoft Word',
  'microsoft word': 'Microsoft Word',
  excel: 'Microsoft Excel',
  powerpoint: 'Microsoft PowerPoint',
  mail: 'Mail',
  messages: 'Messages',
  music: 'Music',
  photos: 'Photos',
  calendar: 'Calendar',
  spotify: 'Spotify',
  'text edit': 'TextEdit',
  textedit: 'TextEdit',
  'vs code': 'Visual Studio Code',
  vscode: 'Visual Studio Code',
  'visual studio code': 'Visual Studio Code',
  'app store': 'App Store',
  facetime: 'FaceTime'
}

export async function launchApp(target: string, keyboard: Keyboard, dryRun: boolean): Promise<void> {
  const name = target.toLowerCase().trim()
  if (dryRun) {
    console.log('[launch:dry-run] open', JSON.stringify(target))
    return
  }
  if (process.platform === 'win32') {
    const known = WINDOWS_APPS[name]
    if (known) {
      if (known.endsWith(':')) await shell.openExternal(known)
      else spawn('cmd.exe', ['/d', '/c', 'start', '""', known], { windowsHide: true, detached: true, stdio: 'ignore' }).unref()
      return
    }
    await searchAndOpen(target, keyboard, { key: 'meta', mods: [] })
    return
  }
  if (process.platform === 'darwin') {
    const app = MAC_APPS[name] ?? target
    const ok = await new Promise<boolean>((resolve) => execFile('open', ['-a', app], (err) => resolve(!err)))
    if (!ok) await searchAndOpen(target, keyboard, { key: 'space', mods: ['meta'] })
  }
}

async function searchAndOpen(target: string, keyboard: Keyboard, opener: Parameters<Keyboard['press']>[0]): Promise<void> {
  keyboard.press(opener)
  await sleep(600)
  keyboard.type(target)
  await sleep(900)
  keyboard.press({ key: 'enter', mods: [] })
}
