// Key names shared by voice commands, the AI helper's tools, and the OS keyboard drivers.

export const LETTERS = 'abcdefghijklmnopqrstuvwxyz'.split('') as Letter[]
export const DIGITS = '0123456789'.split('') as Digit[]

type Letter =
  | 'a' | 'b' | 'c' | 'd' | 'e' | 'f' | 'g' | 'h' | 'i' | 'j' | 'k' | 'l' | 'm'
  | 'n' | 'o' | 'p' | 'q' | 'r' | 's' | 't' | 'u' | 'v' | 'w' | 'x' | 'y' | 'z'
type Digit = '0' | '1' | '2' | '3' | '4' | '5' | '6' | '7' | '8' | '9'
type FKey = 'f1' | 'f2' | 'f3' | 'f4' | 'f5' | 'f6' | 'f7' | 'f8' | 'f9' | 'f10' | 'f11' | 'f12'

export type Modifier = 'ctrl' | 'alt' | 'shift' | 'meta'

export type KeyName =
  | Letter
  | Digit
  | FKey
  | Modifier
  | 'enter' | 'escape' | 'tab' | 'space' | 'backspace' | 'delete'
  | 'up' | 'down' | 'left' | 'right' | 'home' | 'end' | 'pageUp' | 'pageDown'
  | 'minus' | 'equals' | 'comma' | 'period' | 'slash' | 'leftBracket' | 'rightBracket'
  | 'volumeUp' | 'volumeDown' | 'volumeMute' | 'playPause' | 'nextTrack' | 'prevTrack'

export const MODIFIERS: readonly Modifier[] = ['ctrl', 'alt', 'shift', 'meta']

const OTHER_KEYS: readonly KeyName[] = [
  'f1', 'f2', 'f3', 'f4', 'f5', 'f6', 'f7', 'f8', 'f9', 'f10', 'f11', 'f12',
  'enter', 'escape', 'tab', 'space', 'backspace', 'delete',
  'up', 'down', 'left', 'right', 'home', 'end', 'pageUp', 'pageDown',
  'minus', 'equals', 'comma', 'period', 'slash', 'leftBracket', 'rightBracket',
  'volumeUp', 'volumeDown', 'volumeMute', 'playPause', 'nextTrack', 'prevTrack'
]

export const ALL_KEYS: ReadonlySet<KeyName> = new Set<KeyName>([...LETTERS, ...DIGITS, ...MODIFIERS, ...OTHER_KEYS])

export const isKeyName = (v: unknown): v is KeyName => typeof v === 'string' && ALL_KEYS.has(v as KeyName)

/** Chords are typed in any case: "pageup" and "pageUp" are the same key. */
const BY_LOWERCASE = new Map<string, KeyName>([...ALL_KEYS].map((k) => [k.toLowerCase(), k]))

/** A key with modifiers, e.g. ctrl+shift+t. `mod` means Ctrl on Windows and Cmd on macOS. */
export interface Chord {
  key: KeyName
  mods: Modifier[]
}

/** Parse "ctrl+shift+t", "mod+c", "Enter". Returns null for anything unknown. */
export function parseChord(text: string, platform: NodeJS.Platform): Chord | null {
  const parts = text
    .toLowerCase()
    .split('+')
    .map((p) => p.trim())
    .filter(Boolean)
  if (parts.length === 0) return null
  const mods: Modifier[] = []
  for (const p of parts.slice(0, -1)) {
    const m = MODIFIER_ALIASES[p] ?? (p === 'mod' ? (platform === 'darwin' ? 'meta' : 'ctrl') : undefined)
    if (!m) return null
    if (!mods.includes(m)) mods.push(m)
  }
  const last = parts.at(-1)!
  const key = KEY_ALIASES[last] ?? BY_LOWERCASE.get(last) ?? null
  if (!key) return null
  return { key, mods }
}

const MODIFIER_ALIASES: Record<string, Modifier> = {
  ctrl: 'ctrl',
  control: 'ctrl',
  alt: 'alt',
  option: 'alt',
  opt: 'alt',
  shift: 'shift',
  meta: 'meta',
  cmd: 'meta',
  command: 'meta',
  win: 'meta',
  windows: 'meta',
  super: 'meta'
}

const KEY_ALIASES: Record<string, KeyName> = {
  return: 'enter',
  esc: 'escape',
  del: 'delete',
  pageup: 'pageUp',
  pagedown: 'pageDown',
  pgup: 'pageUp',
  pgdn: 'pageDown',
  arrowup: 'up',
  arrowdown: 'down',
  arrowleft: 'left',
  arrowright: 'right',
  '-': 'minus',
  '=': 'equals',
  '+': 'equals',
  ',': 'comma',
  '.': 'period',
  '/': 'slash',
  '[': 'leftBracket',
  ']': 'rightBracket',
  ' ': 'space'
}
