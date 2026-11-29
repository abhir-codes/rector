// Small text helpers for matching spoken words.

/** Lowercase, drop punctuation (keeping apostrophes inside words and digits), collapse spaces. */
export function normalize(text: string): string {
  return text
    .toLowerCase()
    .replace(/[’‘]/g, "'")
    .replace(/[^a-z0-9' ]+/g, ' ')
    .replace(/(^|\s)'+|'+(\s|$)/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()
}

export function levenshtein(a: string, b: string): number {
  if (a === b) return 0
  if (!a.length) return b.length
  if (!b.length) return a.length
  let prev = Array.from({ length: b.length + 1 }, (_, i) => i)
  for (let i = 1; i <= a.length; i++) {
    const cur = [i]
    for (let j = 1; j <= b.length; j++) {
      cur[j] = Math.min(prev[j]! + 1, cur[j - 1]! + 1, prev[j - 1]! + (a[i - 1] === b[j - 1] ? 0 : 1))
    }
    prev = cur
  }
  return prev[b.length]!
}

/** 1 = identical, 0 = nothing in common. */
export function similarity(a: string, b: string): number {
  const len = Math.max(a.length, b.length)
  return len === 0 ? 1 : 1 - levenshtein(a, b) / len
}

const ONES: Record<string, number> = {
  zero: 0, oh: 0, one: 1, two: 2, three: 3, four: 4, five: 5, six: 6, seven: 7, eight: 8, nine: 9, ten: 10,
  eleven: 11, twelve: 12, thirteen: 13, fourteen: 14, fifteen: 15, sixteen: 16, seventeen: 17, eighteen: 18,
  nineteen: 19
}
const TENS: Record<string, number> = {
  twenty: 20, thirty: 30, forty: 40, fourty: 40, fifty: 50, sixty: 60, seventy: 70, eighty: 80, ninety: 90
}
/** Words speech recognition writes instead of a bare number. Only used where a number is expected. */
const SOUNDALIKES: Record<string, number> = { won: 1, to: 2, too: 2, tu: 2, for: 4, fore: 4, ate: 8, tree: 3, free: 3, sex: 6 }

/**
 * Read a number from words or digits: "23", "twenty three", "twenty-three", "one hundred and five".
 * Returns null unless the whole text is a number.
 */
export function parseNumber(text: string, allowSoundalikes = false): number | null {
  const t = normalize(text.replace(/-/g, ' '))
  if (!t) return null
  if (/^\d+$/.test(t)) return Number(t)
  let total = 0
  let current = 0
  let seen = false
  for (const w of t.split(' ')) {
    if (w === 'and' && seen) continue
    if (w in ONES) current += ONES[w]!
    else if (w in TENS) current += TENS[w]!
    else if (w === 'hundred' && seen) current *= 100
    else if (/^\d+$/.test(w)) current += Number(w)
    else if (allowSoundalikes && !seen && w in SOUNDALIKES && t.split(' ').length === 1) current += SOUNDALIKES[w]!
    else return null
    seen = true
  }
  total += current
  return seen ? total : null
}

/** "twice" → 2, "three times" → 3. Returns the count and the text without it. */
export function takeRepeat(text: string): { times: number; rest: string } {
  const t = text.trim()
  const once = t.match(/^(.*?)\s*\b(once)$/)
  if (once) return { times: 1, rest: once[1]!.trim() }
  const twice = t.match(/^(.*?)\s*\b(twice)$/)
  if (twice) return { times: 2, rest: twice[1]!.trim() }
  const thrice = t.match(/^(.*?)\s*\b(thrice)$/)
  if (thrice) return { times: 3, rest: thrice[1]!.trim() }
  const words = t.split(/\s+/)
  if (words.length >= 2 && /^times?$/.test(words.at(-1)!)) {
    // Longest number first, so "twenty three times" isn't read as "three times".
    for (let k = Math.min(3, words.length - 1); k >= 1; k--) {
      const n = parseNumber(words.slice(-1 - k, -1).join(' '), k === 1)
      if (n !== null && n > 0) return { times: Math.min(n, 50), rest: words.slice(0, -1 - k).join(' ') }
    }
  }
  return { times: 1, rest: t }
}
