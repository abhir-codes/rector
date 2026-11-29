// Finds the wake word ("Hey Rector") at the start of what was heard.
// Speech recognition rarely spells a name perfectly ("Hey Hector", "hey, rector"), so the name
// is matched loosely, and any greeting counts for "hey".
import { normalize, similarity } from './text'

const GREETINGS = new Set(['hey', 'hi', 'hay', 'a', 'ok', 'okay', 'hello', 'yo', 'oi', 'ay', 'eh', 'he'])
/** Filler words that may come before the wake word. */
const FILLERS = new Set(['um', 'uh', 'so', 'and', 'oh', 'er', 'erm', 'hmm'])

export interface WakeMatch {
  /** What was said after the wake word, with its original punctuation and casing. */
  rest: string
}

export function matchWake(heard: string, wakeWord: string): WakeMatch | null {
  const wake = normalize(wakeWord).split(' ').filter(Boolean)
  if (wake.length === 0) return null
  // Keep the original words alongside their normalised form so the rest keeps its punctuation.
  const original = heard.trim().split(/\s+/)
  const words = original.map((w) => normalize(w))
  // Drop empty tokens (pure punctuation) while keeping alignment.
  const idx = words.map((w, i) => (w ? i : -1)).filter((i) => i >= 0)
  const norm = idx.map((i) => words[i]!)

  let start = 0
  while (start < norm.length && start < 2 && FILLERS.has(norm[start]!)) start++

  const greetingFirst = GREETINGS.has(wake[0]!)
  const names = greetingFirst ? wake.slice(1) : wake

  for (const withGreeting of greetingFirst ? [true, false] : [false]) {
    let i = start
    if (withGreeting) {
      if (!GREETINGS.has(norm[i] ?? '')) continue
      i++
    }
    // Without the greeting, the name has to be a closer match.
    const needed = withGreeting ? 0.6 : 0.8
    let ok = names.length > 0
    for (const name of names) {
      const word = norm[i]
      if (!word || similarity(word, name) < needed) {
        ok = false
        break
      }
      i++
    }
    if (!ok) continue
    const cut = i < idx.length ? idx[i]! : original.length
    const rest = original
      .slice(cut)
      .join(' ')
      .replace(/^[\s,.:;!?-]+/, '')
      .trim()
    return { rest }
  }
  return null
}
