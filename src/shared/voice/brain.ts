// Decides what each thing heard means: a command, text to type, a number on screen, an answer
// to a question, or nothing (people talk to other people too). Pure logic, no side effects.
import type { ControlId } from '../settings'
import { type Action, type OverlayCommand, parseCommand, parseOverlayCommand, parseYesNo, requiredControl } from './commands'
import { normalize } from './text'
import { matchWake } from './wake'

export interface BrainSettings {
  platform: NodeJS.Platform
  startListening: 'wakeWord' | 'holdKey'
  wakeWord: string
  /** Which voice controls are on. */
  on: { voiceCommands: boolean; dictation: boolean; numbersGrid: boolean }
  /** Whether unknown commands can go to the AI helper. */
  aiAvailable: boolean
}

export type Outcome =
  | { kind: 'ignore' }
  /** The wake word on its own: listen for the command. */
  | { kind: 'awaiting' }
  | { kind: 'action'; action: Action; heard: string }
  | { kind: 'overlay'; command: OverlayCommand; heard: string }
  | { kind: 'type'; text: string }
  | { kind: 'dictationEdit'; edit: 'newLine' | 'newParagraph' | 'scratch' }
  | { kind: 'answer'; yes: boolean }
  | { kind: 'ai'; request: string }
  | { kind: 'needsControl'; control: ControlId; heard: string }
  | { kind: 'asleep' }
  | { kind: 'notUnderstood'; heard: string }

/** How long after "Hey Rector" on its own the command may follow. */
export const AWAIT_MS = 6000
/** After a command, another may follow without the wake word for this long. */
export const FOLLOW_UP_MS = 5000

export class VoiceBrain {
  private awaitingUntil = 0
  private followUpUntil = 0
  private dictating = false
  private asleep = false
  private asking = false
  private overlay: 'none' | 'grid' | 'numbers' = 'none'
  /** Text typed so far this dictation session, segment by segment, for "scratch that". */
  private typed: string[] = []

  constructor(private settings: BrainSettings) {}

  configure(settings: BrainSettings): void {
    this.settings = settings
    if (!settings.on.dictation) this.setDictating(false)
    if (!settings.on.numbersGrid) this.overlay = 'none'
  }

  setDictating(on: boolean): void {
    this.dictating = on
    this.typed = []
  }
  isDictating(): boolean {
    return this.dictating
  }
  setAsleep(asleep: boolean): void {
    this.asleep = asleep
  }
  isAsleep(): boolean {
    return this.asleep
  }
  setOverlay(o: 'none' | 'grid' | 'numbers'): void {
    this.overlay = o
  }
  /** A yes/no question is on screen. */
  setAsking(asking: boolean): void {
    this.asking = asking
  }
  isAwaiting(now: number): boolean {
    return now < this.awaitingUntil
  }
  cancelAwaiting(): void {
    this.awaitingUntil = 0
  }

  /** Remember what was typed by dictation, so it can be taken back. */
  noteTyped(text: string): void {
    this.typed.push(text)
  }
  /** The last dictated piece, removed from memory (for "scratch that"). */
  takeLastTyped(): string | null {
    return this.typed.pop() ?? null
  }

  heard(raw: string, opts: { hold: boolean; now: number }): Outcome {
    const text = raw.trim()
    if (!normalize(text)) return { kind: 'ignore' }
    const { now } = opts
    const s = this.settings

    // Work out whether this was meant for Rector, and if so, what the command part is.
    let command: string | null = null
    let followUp = false
    if (opts.hold) command = text
    else if (s.startListening === 'wakeWord' || this.dictating || this.overlay !== 'none' || this.asking) {
      const wake = matchWake(text, s.wakeWord)
      if (wake && s.startListening === 'wakeWord') {
        if (!normalize(wake.rest)) {
          this.awaitingUntil = now + AWAIT_MS
          return { kind: 'awaiting' }
        }
        command = wake.rest
      } else if (wake && s.startListening === 'holdKey' && normalize(wake.rest)) {
        // The wake word also works in hold-key mode for overlay and dictation follow-ups.
        command = wake.rest
      } else if (now < this.awaitingUntil) {
        command = text
      }
    }
    if (command !== null) this.awaitingUntil = 0

    // Answers to a question on screen need no wake word.
    if (this.asking) {
      const yes = parseYesNo(command ?? text)
      if (yes !== null) return { kind: 'answer', yes }
      if (command === null) return { kind: 'ignore' }
    }

    if (this.asleep) {
      if (command === null) return { kind: 'ignore' }
      const a = parseCommand(command, s.platform)
      if (a.kind === 'listening' && a.on) return this.act(a, command, now)
      return { kind: 'asleep' }
    }

    // Numbers and grid: a number on its own is enough.
    if (this.overlay !== 'none') {
      const o = parseOverlayCommand(command ?? text)
      if (o) return { kind: 'overlay', command: o, heard: command ?? text }
    }

    if (command === null && this.dictating) return this.dictate(text, now)

    if (command === null && now < this.followUpUntil && s.startListening === 'wakeWord') {
      command = text
      followUp = true
    }
    if (command === null) return { kind: 'ignore' }

    const action = parseCommand(command, s.platform)
    if (action.kind === 'unknown') {
      // A follow-up that isn't a command was probably meant for someone else.
      if (followUp) return { kind: 'ignore' }
      if (s.on.voiceCommands && s.aiAvailable) return { kind: 'ai', request: action.text }
      return { kind: 'notUnderstood', heard: command }
    }
    return this.act(action, command, now)
  }

  private act(action: Action, heard: string, now: number): Outcome {
    const needs = requiredControl(action)
    if (needs && !this.settings.on[needs]) return { kind: 'needsControl', control: needs, heard }
    if (this.settings.startListening === 'wakeWord' && action.kind !== 'cancel' && action.kind !== 'listening') {
      this.followUpUntil = now + FOLLOW_UP_MS
    } else {
      this.followUpUntil = 0
    }
    return { kind: 'action', action, heard }
  }

  private dictate(text: string, now: number): Outcome {
    const t = normalize(text)
    if (/^(stop|end|finish) (typing|dictation|dictating)$|^dictation off$/.test(t)) {
      return this.act({ kind: 'dictation', on: false }, text, now)
    }
    if (/^(new|next) line$/.test(t)) return { kind: 'dictationEdit', edit: 'newLine' }
    if (/^new paragraph$/.test(t)) return { kind: 'dictationEdit', edit: 'newParagraph' }
    if (/^(scratch that|delete that|undo that|strike that)$/.test(t)) return { kind: 'dictationEdit', edit: 'scratch' }
    return { kind: 'type', text: formatDictation(text, this.typed.length > 0) }
  }
}

const SPOKEN_PUNCTUATION: Array<[RegExp, string]> = [
  [/\s*\b(full stop|period)\b[.,]?/gi, '.'],
  [/\s*\bcomma\b[.,]?/gi, ','],
  [/\s*\bquestion mark\b[.,]?/gi, '?'],
  [/\s*\bexclamation (mark|point)\b[.,]?/gi, '!'],
  [/\s*\bcolon\b[.,]?/gi, ':'],
  [/\s*\bsemicolon\b[.,]?/gi, ';']
]

/** Dictated text as it should be typed: spoken punctuation turned into marks, joined with a space. */
export function formatDictation(text: string, continuing: boolean): string {
  let t = text.trim()
  for (const [re, mark] of SPOKEN_PUNCTUATION) t = t.replace(re, mark)
  // "Hello, comma." comes out as "Hello,,"; tidy doubled marks.
  t = t.replace(/([,.?!:;])[,.]+/g, '$1').replace(/\s+([,.?!:;])/g, '$1')
  return continuing ? ` ${t}` : t
}
