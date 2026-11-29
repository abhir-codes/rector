import { describe, expect, it } from 'vitest'
import { AWAIT_MS, type BrainSettings, FOLLOW_UP_MS, VoiceBrain, formatDictation } from './brain'

const base: BrainSettings = {
  platform: 'win32',
  startListening: 'wakeWord',
  wakeWord: 'Hey Rector',
  on: { voiceCommands: true, dictation: true, numbersGrid: true },
  aiAvailable: true
}

const make = (patch: Partial<BrainSettings> = {}) => new VoiceBrain({ ...base, ...patch })
const said = (b: VoiceBrain, text: string, now = 0, hold = false) => b.heard(text, { hold, now })

describe('VoiceBrain with a wake word', () => {
  it('runs commands that start with the wake word', () => {
    const b = make()
    expect(said(b, 'Hey Rector, scroll down.')).toMatchObject({ kind: 'action', action: { kind: 'scroll' } })
  })

  it('ignores speech without the wake word', () => {
    const b = make()
    expect(said(b, 'Scroll down.')).toEqual({ kind: 'ignore' })
    expect(said(b, 'Can you pass the salt?')).toEqual({ kind: 'ignore' })
  })

  it('waits for the command after the wake word alone', () => {
    const b = make()
    expect(said(b, 'Hey Rector.', 0)).toEqual({ kind: 'awaiting' })
    expect(said(b, 'Click.', 2000)).toMatchObject({ kind: 'action', action: { kind: 'click' } })
    // Only once.
    expect(said(b, 'What a nice day.', FOLLOW_UP_MS + 3000)).toEqual({ kind: 'ignore' })
  })

  it('stops waiting after a while', () => {
    const b = make()
    said(b, 'Hey Rector.', 0)
    expect(said(b, 'Click.', AWAIT_MS + 1)).toEqual({ kind: 'ignore' })
  })

  it('takes a quick follow-up command without the wake word, but not chatter', () => {
    const b = make()
    said(b, 'Hey Rector, scroll down.', 0)
    expect(said(b, 'Scroll down.', 2000)).toMatchObject({ kind: 'action', action: { kind: 'scroll' } })
    expect(said(b, 'I wonder what is for dinner.', 3000)).toEqual({ kind: 'ignore' })
    expect(said(b, 'Scroll down.', 3000 + FOLLOW_UP_MS + 1)).toEqual({ kind: 'ignore' })
  })

  it('sends unknown commands to the AI helper, or says it did not understand', () => {
    expect(said(make(), 'Hey Rector, open YouTube and play lo-fi music.')).toEqual({
      kind: 'ai',
      request: 'open YouTube and play lo-fi music'
    })
    expect(said(make({ aiAvailable: false }), 'Hey Rector, do the thing.')).toMatchObject({ kind: 'notUnderstood' })
  })

  it('says which control a command needs', () => {
    const b = make({ on: { voiceCommands: true, dictation: false, numbersGrid: false } })
    expect(said(b, 'Hey Rector, start typing.')).toEqual({ kind: 'needsControl', control: 'dictation', heard: 'start typing.' })
    expect(said(b, 'Hey Rector, show numbers.')).toMatchObject({ kind: 'needsControl', control: 'numbersGrid' })
  })
})

describe('VoiceBrain with a hold key', () => {
  it('treats everything said while holding as a command', () => {
    const b = make({ startListening: 'holdKey' })
    expect(said(b, 'Scroll down.', 0, true)).toMatchObject({ kind: 'action', action: { kind: 'scroll' } })
    expect(said(b, 'Scroll down.', 100, false)).toEqual({ kind: 'ignore' })
  })
})

describe('dictation', () => {
  it('types what is said until told to stop', () => {
    const b = make()
    b.setDictating(true)
    expect(said(b, 'Hello there.')).toEqual({ kind: 'type', text: 'Hello there.' })
    b.noteTyped('Hello there.')
    expect(said(b, 'How are you?')).toEqual({ kind: 'type', text: ' How are you?' })
    expect(said(b, 'New line.')).toEqual({ kind: 'dictationEdit', edit: 'newLine' })
    expect(said(b, 'Scratch that.')).toEqual({ kind: 'dictationEdit', edit: 'scratch' })
    expect(said(b, 'Stop typing.')).toMatchObject({ kind: 'action', action: { kind: 'dictation', on: false } })
  })

  it('still takes commands with the wake word', () => {
    const b = make()
    b.setDictating(true)
    expect(said(b, 'Hey Rector, press enter.')).toMatchObject({ kind: 'action', action: { kind: 'press' } })
  })

  it('turns spoken punctuation into marks', () => {
    expect(formatDictation('Hello comma how are you question mark', false)).toBe('Hello, how are you?')
    expect(formatDictation('See you soon period', true)).toBe(' See you soon.')
    expect(formatDictation('Hello, comma.', false)).toBe('Hello,')
  })
})

describe('numbers and grid', () => {
  it('takes a number on its own while they are shown', () => {
    const b = make()
    expect(said(b, 'Five.')).toEqual({ kind: 'ignore' })
    b.setOverlay('numbers')
    expect(said(b, 'Five.')).toMatchObject({ kind: 'overlay', command: { kind: 'pick', n: 5 } })
    expect(said(b, 'Cancel.')).toMatchObject({ kind: 'overlay', command: { kind: 'hide' } })
  })
})

describe('questions and sleep', () => {
  it('takes yes or no without the wake word', () => {
    const b = make()
    b.setAsking(true)
    expect(said(b, 'Yes.')).toEqual({ kind: 'answer', yes: true })
    expect(said(b, 'No, thanks.')).toEqual({ kind: 'answer', yes: false })
    expect(said(b, 'Hmm, let me think.')).toEqual({ kind: 'ignore' })
  })

  it('only wakes up when asked', () => {
    const b = make()
    b.setAsleep(true)
    expect(said(b, 'Hey Rector, scroll down.')).toEqual({ kind: 'asleep' })
    expect(said(b, 'Hey Rector, wake up.')).toMatchObject({ kind: 'action', action: { kind: 'listening', on: true } })
  })
})
