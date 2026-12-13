// Finds clickable things in the front window for "show numbers", using the system's own
// accessibility information: UI Automation on Windows (a long-running PowerShell helper, so each
// scan is quick), and System Events on macOS (one osascript run per scan).
import { type ChildProcess, execFile, spawn } from 'node:child_process'
import { join } from 'node:path'
import { app, screen } from 'electron'
import type { Target, TargetScanner } from './controller'

interface ScanResult {
  ok: boolean
  error?: string
  items?: Array<{ x: number; y: number; w: number; h: number; name?: string; type?: string }>
}

function scriptPath(name: string): string {
  return app.isPackaged ? join(process.resourcesPath, 'scripts', name) : join(app.getAppPath(), 'resources', 'scripts', name)
}

const SCAN_TIMEOUT_MS = 6000

/** Why "show numbers" couldn't look at the screen, when it's something the person can fix. */
export type ScanProblem = 'automation' | 'accessibility' | 'timeout'

/** An error that says what went wrong in terms the voice bar can explain. */
export class ScanError extends Error {
  constructor(
    message: string,
    readonly problem: ScanProblem | null
  ) {
    super(message)
  }
}

/** macOS reports missing permissions as numbered Apple event errors. */
function macProblem(text: string): ScanProblem | null {
  if (/-1743|not authori[sz]ed to send apple events/i.test(text)) return 'automation'
  if (/-25211|-1719|assistive access/i.test(text)) return 'accessibility'
  return null
}

/** Windows: keeps uia-scan.ps1 running while Numbers and grid is on. */
class WindowsScanner implements TargetScanner {
  private child: ChildProcess | null = null
  private ready: Promise<void> | null = null
  private buffer = ''
  private waiting: Array<(line: string) => void> = []

  /** Start early so the first "show numbers" doesn't wait for PowerShell to load. */
  warmUp(): void {
    void this.start().catch((err) => console.error('[numbers]', err))
  }

  stop(): void {
    const c = this.child
    this.child = null
    this.ready = null
    if (c && !c.killed) {
      c.stdin?.end('quit\n')
      setTimeout(() => !c.killed && c.kill(), 1000)
    }
  }

  async scan(): Promise<Target[]> {
    await this.start()
    const line = await this.request('scan')
    const result = JSON.parse(line) as ScanResult
    if (!result.ok) throw new Error(result.error ?? 'scan failed')
    // The script reports physical pixels; everything else in Rector is in DIPs.
    return (result.items ?? []).map((i) => {
      const r = screen.screenToDipRect(null, { x: i.x, y: i.y, width: i.w, height: i.h })
      return { x: r.x, y: r.y, w: r.width, h: r.height }
    })
  }

  private start(): Promise<void> {
    if (this.ready) return this.ready
    this.ready = new Promise<void>((resolve, reject) => {
      const child = spawn(
        'powershell.exe',
        ['-NoProfile', '-NonInteractive', '-ExecutionPolicy', 'Bypass', '-File', scriptPath('uia-scan.ps1')],
        { windowsHide: true, stdio: ['pipe', 'pipe', 'pipe'] }
      )
      this.child = child
      this.buffer = ''
      child.stdout.setEncoding('utf8').on('data', (d: string) => {
        this.buffer += d
        let nl: number
        while ((nl = this.buffer.indexOf('\n')) >= 0) {
          const line = this.buffer.slice(0, nl).trim()
          this.buffer = this.buffer.slice(nl + 1)
          if (!line) continue
          if (line.startsWith('{"ready"')) {
            if (line.includes('true')) resolve()
            else reject(new Error(line))
            continue
          }
          this.waiting.shift()?.(line)
        }
      })
      child.stderr.setEncoding('utf8').on('data', (d: string) => console.error('[numbers]', d.trim()))
      child.on('exit', () => {
        if (this.child === child) {
          this.child = null
          this.ready = null
        }
        for (const w of this.waiting.splice(0)) w('{"ok":false,"error":"scanner stopped"}')
        reject(new Error('scanner stopped'))
      })
    })
    return this.ready
  }

  private request(command: string): Promise<string> {
    return new Promise((resolve) => {
      const timer = setTimeout(() => {
        const i = this.waiting.indexOf(done)
        if (i >= 0) this.waiting.splice(i, 1)
        resolve('{"ok":false,"error":"scan timed out"}')
      }, SCAN_TIMEOUT_MS)
      const done = (line: string): void => {
        clearTimeout(timer)
        resolve(line)
      }
      this.waiting.push(done)
      this.child?.stdin?.write(`${command}\n`)
    })
  }
}

/** macOS: System Events already reports points with a top-left origin, the same as DIPs. */
class MacScanner implements TargetScanner {
  scan(): Promise<Target[]> {
    return new Promise((resolve, reject) => {
      execFile('osascript', ['-l', 'JavaScript', scriptPath('ax-scan.js')], { timeout: SCAN_TIMEOUT_MS }, (err, stdout, stderr) => {
        if (err) {
          // Killed by the timeout: usually macOS asking for permission the first time.
          if (err.killed) return reject(new ScanError('scan timed out', 'timeout'))
          const text = `${err.message} ${stderr}`
          return reject(new ScanError(text, macProblem(text)))
        }
        try {
          const result = JSON.parse(stdout.trim()) as ScanResult
          if (!result.ok) return reject(new ScanError(result.error ?? 'scan failed', macProblem(result.error ?? '')))
          resolve((result.items ?? []).map(({ x, y, w, h }) => ({ x, y, w, h })))
        } catch (e) {
          reject(e)
        }
      })
    })
  }
}

/**
 * macOS: ask once for permission to use System Events (it shows the system prompt the first time).
 * Resolves true when allowed. No short timeout: the prompt waits for the person.
 */
export function checkAutomation(): Promise<boolean> {
  return new Promise((resolve) => {
    execFile(
      'osascript',
      ['-e', 'tell application "System Events" to count processes'],
      { timeout: 120_000 },
      (err, _stdout, stderr) => {
        if (!err) return resolve(true)
        console.warn('[numbers] System Events check failed:', err.message, stderr)
        resolve(false)
      }
    )
  })
}

export interface ManagedScanner extends TargetScanner {
  /** Numbers and grid turned on or off. */
  setEnabled(on: boolean): void
}

export function createScanner(): ManagedScanner | null {
  if (process.platform === 'win32') {
    const s = new WindowsScanner()
    let on = false
    return {
      scan: () => s.scan(),
      setEnabled(next) {
        if (next === on) return
        on = next
        if (on) s.warmUp()
        else s.stop()
      }
    }
  }
  if (process.platform === 'darwin') {
    const s = new MacScanner()
    return { scan: () => s.scan(), setEnabled: () => {} }
  }
  return null
}
