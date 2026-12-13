// Self-test, for checking that a build starts all its parts (`npm run smoke`; it has only been run
// on Windows so far). Started with RECTOR_SMOKE_TEST=1, Rector runs in test
// mode with Chromium's fake camera and a recording as the microphone, checks that each part
// really starts, prints one line of results, and quits: exit code 0 when everything passed.
//
// Nothing here touches the real mouse, keyboard, camera or microphone.
import { writeFileSync } from 'node:fs'
import { type BrowserWindow, app } from 'electron'
import type { CameraView } from './camera-view'
import type { Drivers } from './input'
import type { TrackerHost } from './tracker-host'
import type { Target } from './voice/controller'
import type { VoiceHost } from './voice/voice-host'

export const smokeTest = process.env['RECTOR_SMOKE_TEST'] === '1'

interface Check {
  ok: boolean
  detail: string
}

interface Deps {
  drivers: Drivers | null
  driverError: string | undefined
  tracker: TrackerHost
  voice: VoiceHost
  settingsWindow: () => BrowserWindow | null
  scanner: { scan(): Promise<Target[]> } | null
  cameraView: CameraView
  /** Stops the camera, microphone and helper processes, as quitting normally does. */
  shutDown: () => void
}

const TOTAL_MS = 240_000

export async function runSmokeTest(d: Deps): Promise<void> {
  const results: Record<string, Check> = {}
  const give = setTimeout(() => finish(results, d.shutDown, 'gave up waiting'), TOTAL_MS)

  // Mouse and keyboard: load the system functions and build events without sending them.
  try {
    if (!d.drivers) throw new Error(d.driverError ?? 'no driver')
    results['input'] = { ok: true, detail: d.drivers.selfTest() }
  } catch (err) {
    results['input'] = { ok: false, detail: String(err) }
  }

  // Settings window: the React page renders.
  results['settings'] = await waitFor(async () => {
    const win = d.settingsWindow()
    if (!win || win.webContents.isLoading()) return null
    const count = (await win.webContents.executeJavaScript("document.querySelectorAll('.nav-item').length")) as number
    return count > 0 ? `${count} pages` : null
  }, 30_000)

  const expected = (process.env['RECTOR_SMOKE_EXPECT'] ?? '').toLowerCase().replace(/[^a-z ]/g, '')
  let heard = ''
  d.voice.on('heard', (h) => {
    heard = h.text
  })

  // Camera: the fake camera's frames reach hand tracking.
  results['camera'] = await waitFor(() => {
    const s = d.tracker.status()
    if (s.state === 'error') throw new Error(s.error)
    return s.state === 'running' && s.fps > 0 ? `${s.fps} fps` : null
  }, 90_000)

  // Camera view: the window in the corner shows the camera picture.
  results['cameraView'] = await waitFor(() => {
    const { frames, pictures } = d.cameraView.seen
    return d.cameraView.isVisible() && pictures > 5 ? `visible, ${frames} frames, ${pictures} pictures` : null
  }, 30_000)

  // Speech: the model loads and the microphone page runs.
  results['speech'] = await waitFor(() => {
    const s = d.voice.status()
    if (s.state === 'error') throw new Error(s.error)
    return s.state === 'listening' ? 'listening' : null
  }, 120_000)

  // The recording (played on a loop) is understood.
  if (expected && results['speech'].ok) {
    results['heard'] = await waitFor(() => {
      const said = heard.toLowerCase().replace(/[^a-z ]/g, '')
      return said.includes(expected) ? `“${heard}”` : null
    }, 60_000)
  }

  // Numbers: Windows can read the screen without asking; a Mac needs a permission prompt first.
  if (process.platform === 'win32' && d.scanner) {
    try {
      const items = await d.scanner.scan()
      results['numbers'] = { ok: true, detail: `${items.length} things to click` }
    } catch (err) {
      results['numbers'] = { ok: false, detail: String(err) }
    }
  }

  clearTimeout(give)
  finish(results, d.shutDown)
}

async function waitFor(probe: () => Promise<string | null> | string | null, ms: number): Promise<Check> {
  const end = Date.now() + ms
  let last = 'timed out'
  while (Date.now() < end) {
    try {
      const value = await probe()
      if (value) return { ok: true, detail: value }
    } catch (err) {
      last = err instanceof Error ? err.message : String(err)
      // Errors that repair themselves (a restart) get a little longer.
    }
    await new Promise((r) => setTimeout(r, 500))
  }
  return { ok: false, detail: last }
}

function finish(results: Record<string, Check>, shutDown: () => void, note?: string): void {
  const ok = Object.keys(results).length > 0 && Object.values(results).every((c) => c.ok) && !note
  const report = { ok, platform: process.platform, arch: process.arch, packaged: app.isPackaged, note, results }
  const line = `RECTOR_SMOKE ${JSON.stringify(report)}`
  console.log(line)
  const out = process.env['RECTOR_SMOKE_OUT']
  if (out) writeFileSync(out, `${JSON.stringify(report, null, 2)}\n`)
  // app.exit skips the usual quit handlers, so stop child processes first.
  shutDown()
  app.exit(ok ? 0 : 1)
}
