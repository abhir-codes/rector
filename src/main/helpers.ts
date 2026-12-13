// Finds out whether Claude Code and Codex are installed. Nothing is signed in or sent.
import type { HelperAvailability } from '@shared/ipc'
import { locate } from './ai/assistant'

const onPath = async (command: string): Promise<boolean> => (await locate(command)) !== null

let cached: { at: number; value: HelperAvailability } | null = null

export async function detectHelpers(): Promise<HelperAvailability> {
  if (cached && Date.now() - cached.at < 30_000) return cached.value
  const [claudeCode, codex] = await Promise.all([onPath('claude'), onPath('codex')])
  cached = { at: Date.now(), value: { claudeCode, codex } }
  return cached.value
}
