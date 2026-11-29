// Finds out whether Claude Code and Codex are installed. Nothing is signed in or sent.
import { execFile } from 'node:child_process'
import type { HelperAvailability } from '@shared/ipc'

function onPath(command: string): Promise<boolean> {
  return new Promise((resolve) => {
    const done = (err: Error | null): void => resolve(!err)
    if (process.platform === 'win32') {
      execFile('where.exe', [command], { windowsHide: true, timeout: 5000 }, done)
    } else {
      // Apps launched from Finder get a minimal PATH, so ask the user's login shell.
      const shell = process.env['SHELL'] || '/bin/zsh'
      execFile(shell, ['-lc', `command -v ${command}`], { timeout: 5000 }, done)
    }
  })
}

let cached: { at: number; value: HelperAvailability } | null = null

export async function detectHelpers(): Promise<HelperAvailability> {
  if (cached && Date.now() - cached.at < 30_000) return cached.value
  const [claudeCode, codex] = await Promise.all([onPath('claude'), onPath('codex')])
  cached = { at: Date.now(), value: { claudeCode, codex } }
  return cached.value
}
