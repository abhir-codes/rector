// Finding command-line tools (Claude Code, Codex) on macOS and Linux.
//
// Apps opened from Finder, Spotlight or at login get a bare PATH (/usr/bin:/bin:/usr/sbin:/sbin),
// while people install these tools with npm, Homebrew, nvm, or the tools' own installers. So we
// ask the person's shell for its PATH once (interactive, so ~/.zshrc counts), add the usual
// install folders, and then look for the tool ourselves. The tool is started directly, with that
// PATH, so scripts starting with "#!/usr/bin/env node" find node too.
import { execFile } from 'node:child_process'
import { accessSync, constants, readdirSync, statSync } from 'node:fs'
import { homedir } from 'node:os'
import { basename, delimiter, dirname, join } from 'node:path'

const MARKER = '__RECTOR_PATH__'
let cached: Promise<string[]> | null = null

/** The folders to search, best first. Worked out once per run of Rector. */
export function searchDirs(): Promise<string[]> {
  cached ??= build()
  return cached
}

/** A PATH value for starting a tool: the search folders plus the tool's own folder. */
export async function pathFor(exe: string): Promise<string> {
  return unique([dirname(exe), ...(await searchDirs())]).join(delimiter)
}

/** Full path of an executable tool, or null when it isn't installed anywhere we know. */
export async function findCli(name: string): Promise<string | null> {
  for (const dir of await searchDirs()) {
    const file = join(dir, name)
    try {
      accessSync(file, constants.X_OK)
      if (statSync(file).isFile()) return file
    } catch {
      // Not here.
    }
  }
  return null
}

async function build(): Promise<string[]> {
  const home = homedir()
  const fromShell = await shellPath()
  const usual = [
    join(home, '.local', 'bin'),
    join(home, '.claude', 'local'),
    '/opt/homebrew/bin',
    '/usr/local/bin',
    join(home, '.npm-global', 'bin'),
    join(home, '.volta', 'bin'),
    join(home, '.bun', 'bin'),
    join(home, 'Library', 'pnpm'),
    ...newestNvm(home),
    '/opt/local/bin'
  ]
  const current = (process.env['PATH'] ?? '').split(delimiter)
  return unique([...fromShell, ...usual, ...current]).filter(isDir)
}

/** The PATH the person's own terminal would have. Empty if the shell is slow or odd. */
function shellPath(): Promise<string[]> {
  const shell = process.env['SHELL'] || '/bin/zsh'
  const fish = basename(shell) === 'fish'
  const script = fish
    ? `printf '\\n${MARKER}%s\\n' (string join : $PATH)`
    : `printf '\\n${MARKER}%s\\n' "$PATH"`
  return new Promise((resolve) => {
    // -i reads ~/.zshrc (where nvm and many installers add themselves); stdin is closed so a
    // prompt in someone's shell setup can't wait forever, and the timeout covers the rest.
    const child = execFile(shell, ['-ilc', script], { timeout: 5000, encoding: 'utf8' }, (_err, stdout) => {
      const line = String(stdout ?? '')
        .split('\n')
        .find((l) => l.startsWith(MARKER))
      resolve(line ? line.slice(MARKER.length).split(':').filter(Boolean) : [])
    })
    child.stdin?.end()
  })
}

/** nvm puts each Node version in its own folder; npm-installed tools live in the newest one. */
function newestNvm(home: string): string[] {
  const root = join(home, '.nvm', 'versions', 'node')
  try {
    const versions = readdirSync(root)
      .filter((v) => /^v\d+/.test(v))
      .sort((a, b) => compareVersions(b, a))
    return versions.map((v) => join(root, v, 'bin'))
  } catch {
    return []
  }
}

function compareVersions(a: string, b: string): number {
  const pa = a.replace(/^v/, '').split('.').map(Number)
  const pb = b.replace(/^v/, '').split('.').map(Number)
  for (let i = 0; i < 3; i++) {
    const d = (pa[i] ?? 0) - (pb[i] ?? 0)
    if (d) return d
  }
  return 0
}

function isDir(p: string): boolean {
  try {
    return statSync(p).isDirectory()
  } catch {
    return false
  }
}

function unique(list: string[]): string[] {
  return [...new Set(list.filter(Boolean))]
}
