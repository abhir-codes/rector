// The AI helper: hands a spoken request to the person's own Claude Code or Codex, which uses
// Rector's tools (through the tool server) to carry it out. Rector never signs in to anything
// or holds any keys; the CLI uses whatever account it is already signed in with.
import { type ChildProcess, execFile, spawn } from 'node:child_process'
import { randomBytes } from 'node:crypto'
import { mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { type Server, createServer } from 'node:net'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { app } from 'electron'
import type { AiHelper, Settings } from '@shared/settings'
import type { Keyboard, Pointer } from '../input'
import type { TrackerHost } from '../tracker-host'
import type { Assistant, AssistantUI } from '../voice/controller'
import { ToolHost, displayUnderCursor } from './tool-host'
import type { BridgeRequest, BridgeResponse } from './tools-spec'
import { findCli, pathFor } from './cli-path'

const RUN_LIMIT_MS = 6 * 60_000
const isWin = process.platform === 'win32'

interface Deps {
  pointer: Pointer
  keyboard: Keyboard
  tracker: TrackerHost
  settings: () => Settings
  dryRun: boolean
}

interface Run {
  child: ChildProcess | null
  server: Server
  dir: string
  cancelled: boolean
}

export class CliAssistant implements Assistant {
  private run_: Run | null = null

  constructor(private readonly d: Deps) {}

  available(): boolean {
    return this.d.settings().voice.aiHelper !== 'none'
  }

  busy(): boolean {
    return this.run_ !== null
  }

  cancel(): void {
    const r = this.run_
    if (!r) return
    r.cancelled = true
    if (r.child?.pid) killTree(r.child.pid)
  }

  async run(request: string, ui: AssistantUI): Promise<{ ok: boolean; message?: string }> {
    const settings = this.d.settings()
    const helper = settings.voice.aiHelper
    if (helper === 'none') return { ok: false, message: 'The AI helper is off' }
    const exe = await locate(helper === 'claudeCode' ? 'claude' : 'codex')
    if (!exe) return { ok: false, message: `${helper === 'claudeCode' ? 'Claude Code' : 'Codex'} isn't installed` }

    const token = randomBytes(16).toString('hex')
    const pipe = isWin ? `\\\\.\\pipe\\rector-${token.slice(0, 12)}` : join(tmpdir(), `rector-${token.slice(0, 12)}.sock`)
    const dir = join(app.getPath('temp'), `rector-ai-${token.slice(0, 8)}`)
    mkdirSync(dir, { recursive: true })

    const tools = new ToolHost(
      {
        pointer: this.d.pointer,
        keyboard: this.d.keyboard,
        dryRun: this.d.dryRun,
        fakeScreen: !app.isPackaged ? (process.env['RECTOR_FAKE_SCREEN'] ?? null) : null
      },
      ui,
      displayUnderCursor()
    )
    const server = await openBridge(pipe, token, tools)
    const run: Run = { child: null, server, dir, cancelled: false }
    this.run_ = run
    // The AI moves the pointer now; head or hand movement would fight it.
    this.d.tracker.mute(true)

    const serverScript = join(__dirname, 'mcp-server.js')
    const serverEnv = { ELECTRON_RUN_AS_NODE: '1', RECTOR_PIPE: pipe, RECTOR_TOKEN: token }
    const prompt = buildPrompt(request, settings.voice.confirmRiskyActions)
    const env: NodeJS.ProcessEnv = { ...process.env }
    // Use the account the CLI is signed in with, never an API key that happens to be set.
    delete env['ANTHROPIC_API_KEY']
    delete env['ELECTRON_RUN_AS_NODE']
    // Started from Finder, the PATH is bare; give the tool the one the person's terminal has.
    if (!isWin) env['PATH'] = await pathFor(exe)

    let args: string[]
    let resultFile: string | null = null
    if (helper === 'claudeCode') {
      const config = join(dir, 'mcp.json')
      writeFileSync(
        config,
        JSON.stringify({ mcpServers: { rector: { type: 'stdio', command: process.execPath, args: [serverScript], env: serverEnv } } })
      )
      args = [
        '-p',
        '--output-format', 'json',
        '--mcp-config', config,
        '--strict-mcp-config',
        '--allowedTools', 'mcp__rector',
        '--disallowedTools', 'Bash,Edit,Write,MultiEdit,NotebookEdit,WebFetch,WebSearch,Task,Read,Glob,Grep',
        '--max-turns', '60'
      ]
    } else {
      resultFile = join(dir, 'last-message.txt')
      const lit = (s: string): string => `'${s}'`
      args = [
        'exec',
        '--json',
        '--skip-git-repo-check',
        '--ephemeral',
        '--sandbox', 'read-only',
        '-C', dir,
        '-o', resultFile,
        '-c', `mcp_servers.rector.command=${lit(process.execPath)}`,
        '-c', `mcp_servers.rector.args=[${lit(serverScript)}]`,
        '-c', `mcp_servers.rector.env={ELECTRON_RUN_AS_NODE=${lit('1')},RECTOR_PIPE=${lit(pipe)},RECTOR_TOKEN=${lit(token)}}`,
        '-c', 'mcp_servers.rector.tool_timeout_sec=120',
        // Rector's own tools only; Codex's shell stays read-only.
        '-c', "mcp_servers.rector.default_tools_approval_mode='approve'",
        '-'
      ]
    }

    try {
      ui.status(`“${request}”`, 'Working on it…')
      console.log('[ai] starting', helper, exe)
      const { code, stdout, stderr } = await runCli(exe, args, prompt, dir, env, run)
      if (run.cancelled) return { ok: false, message: 'Stopped' }
      if (helper === 'claudeCode') {
        const out = parseClaude(stdout)
        if (out) return out
      } else {
        const last = resultFile ? safeRead(resultFile) : ''
        if (code === 0 && last) return { ok: true, message: shorten(last) }
      }
      console.error('[ai] exit', code, stderr.slice(-2000))
      return { ok: false, message: describeFailure(helper, stderr || stdout) }
    } finally {
      this.run_ = null
      this.d.tracker.mute(false)
      this.d.pointer.releaseAll()
      server.close()
      rmSync(dir, { recursive: true, force: true })
    }
  }
}

function buildPrompt(request: string, confirm: boolean): string {
  const mac = process.platform === 'darwin'
  return [
    "You are Rector's AI helper. The person using this computer can't use their hands and controls it by voice.",
    `They asked: "${request}"`,
    '',
    'Do it on their computer using only the rector tools. Start with a screenshot, act, then take another screenshot to check it worked. Coordinates are pixels in the latest screenshot.',
    mac
      ? 'This is a Mac. In key names, mod is Command (mod+c copies, mod+tab switches apps, mod+space opens Spotlight).'
      : 'This is a Windows PC. In key names, mod is Ctrl (mod+c copies, alt+tab switches apps, meta opens Start).',
    'Prefer the keyboard when it is reliable (e.g. mod+l to reach a browser address bar). Open websites with the open tool and a full https:// address.',
    confirm
      ? 'Before anything that sends a message, posts, buys, deletes, or cannot be undone, call ask with a short yes/no question. If they say no, stop.'
      : 'Only call ask when you truly cannot tell what they want.',
    "Don't change settings or sign in to anything unless they asked. If you get stuck, stop.",
    'When finished, reply with one short sentence (under 12 words) saying what you did. It is shown on a small status bar.'
  ].join('\n')
}

function openBridge(pipe: string, token: string, tools: ToolHost): Promise<Server> {
  return new Promise((resolve, reject) => {
    const server = createServer((socket) => {
      socket.setEncoding('utf8')
      let buffer = ''
      // Calls are carried out one at a time, in order.
      let queue = Promise.resolve()
      socket.on('data', (chunk: string) => {
        buffer += chunk
        let nl: number
        while ((nl = buffer.indexOf('\n')) >= 0) {
          const line = buffer.slice(0, nl)
          buffer = buffer.slice(nl + 1)
          let req: BridgeRequest
          try {
            req = JSON.parse(line) as BridgeRequest
          } catch {
            continue
          }
          if (req.token !== token) {
            socket.destroy()
            return
          }
          queue = queue.then(async () => {
            const result = await tools.call(req.name, req.args ?? {})
            const res: BridgeResponse = { id: req.id, result }
            if (!socket.destroyed) socket.write(`${JSON.stringify(res)}\n`)
          })
        }
      })
      socket.on('error', () => {})
    })
    server.on('error', reject)
    server.listen(pipe, () => resolve(server))
  })
}

function runCli(
  exe: string,
  args: string[],
  stdin: string,
  cwd: string,
  env: NodeJS.ProcessEnv,
  run: Run
): Promise<{ code: number | null; stdout: string; stderr: string }> {
  return new Promise((resolve) => {
    let child: ChildProcess
    if (isWin && /\.(cmd|bat)$/i.test(exe)) {
      // npm installs a .cmd shim, which only runs through cmd.exe. Quote every argument ourselves.
      const line = [exe, ...args].map(quoteWin).join(' ')
      child = spawn(line, { cwd, env, shell: true, windowsHide: true })
    } else if (!isWin) {
      // Its own process group, so cancelling stops everything it started.
      child = spawn(exe, args, { cwd, env, detached: true })
    } else {
      child = spawn(exe, args, { cwd, env, windowsHide: true })
    }
    run.child = child
    let stdout = ''
    let stderr = ''
    child.stdout?.setEncoding('utf8').on('data', (d: string) => (stdout += d))
    child.stderr?.setEncoding('utf8').on('data', (d: string) => {
      stderr += d
      if (stderr.length > 200_000) stderr = stderr.slice(-100_000)
    })
    const timer = setTimeout(() => {
      run.cancelled = true
      if (child.pid) killTree(child.pid)
    }, RUN_LIMIT_MS)
    child.on('error', (err) => {
      clearTimeout(timer)
      resolve({ code: -1, stdout, stderr: String(err) })
    })
    child.on('close', (code) => {
      clearTimeout(timer)
      resolve({ code, stdout, stderr })
    })
    child.stdin?.end(stdin)
  })
}

function parseClaude(stdout: string): { ok: boolean; message?: string } | null {
  const line = stdout.trim().split('\n').reverse().find((l) => l.trim().startsWith('{'))
  if (!line) return null
  try {
    const r = JSON.parse(line) as { is_error?: boolean; result?: string; subtype?: string }
    if (r.is_error || (r.subtype && r.subtype !== 'success')) {
      return { ok: false, message: r.subtype === 'error_max_turns' ? 'That took too many steps' : shorten(r.result ?? "That didn't work") }
    }
    return { ok: true, message: shorten(r.result ?? 'Done') }
  } catch {
    return null
  }
}

function describeFailure(helper: AiHelper, output: string): string {
  const name = helper === 'claudeCode' ? 'Claude Code' : 'Codex'
  if (/log ?in|logged out|not authenticated|unauthori[sz]ed|401|auth/i.test(output)) return `${name} isn't signed in`
  if (/rate limit|usage limit|quota|429/i.test(output)) return `${name} has reached its usage limit`
  return `${name} couldn't finish that`
}

function shorten(s: string): string {
  const one = s.replace(/\s+/g, ' ').trim()
  return one.length > 90 ? `${one.slice(0, 87)}…` : one
}

function safeRead(file: string): string {
  try {
    return readFileSync(file, 'utf8').trim()
  } catch {
    return ''
  }
}

/** Quote an argument for a cmd.exe command line that ends up in a C runtime argv parser. */
function quoteWin(arg: string): string {
  if (/^[\w\-.,:\\/=@+]+$/.test(arg)) return arg
  return `"${arg.replace(/(\\*)"/g, '$1$1\\"').replace(/(\\+)$/, '$1$1')}"`
}

function killTree(pid: number): void {
  try {
    if (isWin) spawn('taskkill', ['/pid', String(pid), '/T', '/F'], { windowsHide: true })
    else process.kill(-pid, 'SIGTERM')
  } catch {
    // Already gone.
  }
}

/** Full path of a CLI, or null. On Windows the .exe or .cmd wins over npm's extensionless shim. */
export function locate(command: string): Promise<string | null> {
  return new Promise((resolve) => {
    if (isWin) {
      execFile('where.exe', [command], { windowsHide: true, timeout: 5000 }, (err, out) => {
        if (err) return resolve(null)
        const lines = out.split(/\r?\n/).map((l) => l.trim()).filter(Boolean)
        resolve(lines.find((l) => /\.exe$/i.test(l)) ?? lines.find((l) => /\.(cmd|bat)$/i.test(l)) ?? null)
      })
    } else {
      void findCli(command).then(resolve)
    }
  })
}
