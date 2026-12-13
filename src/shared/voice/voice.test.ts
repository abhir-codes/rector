import { describe, expect, it } from 'vitest'
import { parseCommand, parseOverlayCommand, parseYesNo, requiredControl } from './commands'
import { parseNumber, takeRepeat } from './text'
import { matchWake } from './wake'

describe('matchWake', () => {
  const wake = 'Hey Rector'

  it('finds the wake word and keeps the rest as said', () => {
    expect(matchWake('Hey rector, scroll down.', wake)).toEqual({ rest: 'scroll down.' })
    expect(matchWake('Hey Rector, type Hello World.', wake)).toEqual({ rest: 'type Hello World.' })
    expect(matchWake('Hey Rector.', wake)).toEqual({ rest: '' })
  })

  it('tolerates the usual misspellings and greetings', () => {
    expect(matchWake('Hey Hector, close the tab.', wake)?.rest).toBe('close the tab.')
    expect(matchWake('Hi Rector, go back.', wake)?.rest).toBe('go back.')
    expect(matchWake('Okay, rector. Copy.', wake)?.rest).toBe('Copy.')
    expect(matchWake('Um, hey rector, click.', wake)?.rest).toBe('click.')
    expect(matchWake('Rector, scroll up.', wake)?.rest).toBe('scroll up.')
  })

  it('ignores ordinary speech', () => {
    expect(matchWake('Hey, can you pass the salt?', wake)).toBeNull()
    expect(matchWake('I think the rector said no.', wake)).toBeNull()
    expect(matchWake('Hello there.', wake)).toBeNull()
    expect(matchWake('', wake)).toBeNull()
  })

  it('works with a custom wake word', () => {
    expect(matchWake('Computer, scroll down.', 'Computer')?.rest).toBe('scroll down.')
    expect(matchWake('Okay Jarvis open notepad', 'Okay Jarvis')?.rest).toBe('open notepad')
  })
})

describe('numbers', () => {
  it('reads digits and words', () => {
    expect(parseNumber('23')).toBe(23)
    expect(parseNumber('twenty three')).toBe(23)
    expect(parseNumber('Twenty-three.')).toBe(23)
    expect(parseNumber('one hundred and five')).toBe(105)
    expect(parseNumber('banana')).toBeNull()
    expect(parseNumber('for')).toBeNull()
    expect(parseNumber('for', true)).toBe(4)
  })

  it('reads repeats', () => {
    expect(takeRepeat('scroll down three times')).toEqual({ times: 3, rest: 'scroll down' })
    expect(takeRepeat('press enter twice')).toEqual({ times: 2, rest: 'press enter' })
    expect(takeRepeat('go back')).toEqual({ times: 1, rest: 'go back' })
  })
})

describe('parseCommand', () => {
  const win = (s: string) => parseCommand(s, 'win32')
  const mac = (s: string) => parseCommand(s, 'darwin')

  it('clicks', () => {
    expect(win('Click.')).toEqual({ kind: 'click', button: 'left', count: 1 })
    expect(win('double click')).toEqual({ kind: 'click', button: 'left', count: 2 })
    expect(win('Right-click.')).toEqual({ kind: 'click', button: 'right', count: 1 })
    expect(win('click that')).toEqual({ kind: 'click', button: 'left', count: 1 })
  })

  it('scrolls', () => {
    expect(win('scroll down.')).toEqual({ kind: 'scroll', direction: 'down', amount: 'normal', times: 1 })
    expect(win('Scroll up a lot.')).toEqual({ kind: 'scroll', direction: 'up', amount: 'large', times: 1 })
    expect(win('scroll down a little')).toEqual({ kind: 'scroll', direction: 'down', amount: 'small', times: 1 })
    expect(win('scroll down three times')).toMatchObject({ kind: 'scroll', times: 3 })
    expect(win('scroll to the top')).toMatchObject({ kind: 'press', chord: { key: 'home', mods: [] } })
    expect(win('page down twice')).toMatchObject({ kind: 'press', chord: { key: 'pageDown' }, times: 2 })
  })

  it('uses the right shortcut on each system', () => {
    expect(win('Close the Clock tab.')).toMatchObject({ kind: 'unknown' })
    expect(win('close tab')).toMatchObject({ kind: 'press', chord: { key: 'w', mods: ['ctrl'] } })
    expect(mac('close tab')).toMatchObject({ kind: 'press', chord: { key: 'w', mods: ['meta'] } })
    expect(win('copy')).toMatchObject({ chord: { key: 'c', mods: ['ctrl'] } })
    expect(mac('Paste.')).toMatchObject({ chord: { key: 'v', mods: ['meta'] } })
    expect(win('go back')).toMatchObject({ chord: { key: 'left', mods: ['alt'] } })
    expect(mac('go back')).toMatchObject({ chord: { key: 'leftBracket', mods: ['meta'] } })
    expect(win('redo')).toMatchObject({ chord: { key: 'y', mods: ['ctrl'] } })
    expect(mac('redo')).toMatchObject({ chord: { key: 'z', mods: ['meta', 'shift'] } })
    expect(mac('next track')).toEqual({ kind: 'press', chord: { key: 'nextTrack', mods: [] }, times: 1, label: 'Next track' })
    expect(win('Volume up three times')).toMatchObject({ chord: { key: 'volumeUp' }, times: 3 })
  })

  it('presses keys and chords', () => {
    expect(win('press enter')).toMatchObject({ kind: 'press', chord: { key: 'enter', mods: [] }, times: 1 })
    expect(win('Press Enter twice.')).toMatchObject({ chord: { key: 'enter' }, times: 2 })
    expect(win('press control shift t')).toMatchObject({ chord: { key: 't', mods: ['ctrl', 'shift'] } })
    expect(win('press control see')).toMatchObject({ chord: { key: 'c', mods: ['ctrl'] } })
    expect(win('press F5')).toMatchObject({ chord: { key: 'f5', mods: [] } })
    expect(win('press the down arrow')).toMatchObject({ chord: { key: 'down', mods: [] } })
    expect(win('Escape.')).toMatchObject({ chord: { key: 'escape', mods: [] } })
    expect(win('new line')).toMatchObject({ chord: { key: 'enter' } })
  })

  it('types text as said', () => {
    expect(win('Type Hello, World.')).toEqual({ kind: 'type', text: 'Hello, World' })
    expect(win('write I will be late?')).toEqual({ kind: 'type', text: 'I will be late?' })
  })

  it('opens apps and sites, and searches', () => {
    expect(win('Open YouTube.')).toEqual({ kind: 'open', target: 'youtube', url: 'https://www.youtube.com' })
    expect(win('open notepad')).toEqual({ kind: 'open', target: 'notepad' })
    expect(win('open the calculator app')).toEqual({ kind: 'open', target: 'calculator' })
    expect(win('Search for lo-fi music.')).toEqual({ kind: 'search', query: 'lo-fi music' })
    // Several steps at once goes to the AI helper.
    expect(win('Open YouTube and search for lo-fi music.')).toMatchObject({ kind: 'unknown' })
  })

  it('moves the cursor', () => {
    expect(win('move up')).toEqual({ kind: 'moveCursor', direction: 'up', amount: 'normal' })
    expect(win('move the mouse left a lot')).toEqual({ kind: 'moveCursor', direction: 'left', amount: 'large' })
  })

  it('controls Rector itself', () => {
    expect(win('Start typing.')).toEqual({ kind: 'dictation', on: true })
    expect(win('stop dictation')).toEqual({ kind: 'dictation', on: false })
    expect(win('Show numbers.')).toEqual({ kind: 'numbers' })
    expect(win('show grid')).toEqual({ kind: 'grid' })
    expect(win('hide the grid')).toEqual({ kind: 'hideOverlay' })
    expect(win('stop listening')).toEqual({ kind: 'listening', on: false })
    expect(win('never mind')).toEqual({ kind: 'cancel' })
    expect(win('open settings')).toEqual({ kind: 'settings' })
    expect(win('what can I say?')).toEqual({ kind: 'help' })
  })

  it('is polite-proof', () => {
    expect(win('Please scroll down.')).toMatchObject({ kind: 'scroll' })
    expect(win('could you copy that please')).toMatchObject({ chord: { key: 'c' } })
  })

  it('knows which control each command needs', () => {
    expect(requiredControl(win('scroll down'))).toBe('voiceCommands')
    expect(requiredControl(win('start typing'))).toBe('dictation')
    expect(requiredControl(win('show numbers'))).toBe('numbersGrid')
    expect(requiredControl(win('stop listening'))).toBeNull()
  })
})

describe('parseOverlayCommand', () => {
  it('picks numbers', () => {
    expect(parseOverlayCommand('5')).toEqual({ kind: 'pick', n: 5, button: 'left', count: 1, verb: false })
    expect(parseOverlayCommand('Five.')).toEqual({ kind: 'pick', n: 5, button: 'left', count: 1, verb: false })
    expect(parseOverlayCommand('click twelve')).toEqual({ kind: 'pick', n: 12, button: 'left', count: 1, verb: true })
    expect(parseOverlayCommand('right click 3')).toEqual({ kind: 'pick', n: 3, button: 'right', count: 1, verb: true })
    expect(parseOverlayCommand('double click number 7')).toEqual({ kind: 'pick', n: 7, button: 'left', count: 2, verb: true })
    expect(parseOverlayCommand('For.')).toEqual({ kind: 'pick', n: 4, button: 'left', count: 1, verb: false })
  })

  it('clicks, goes back, hides', () => {
    expect(parseOverlayCommand('Click.')).toEqual({ kind: 'click', button: 'left', count: 1 })
    expect(parseOverlayCommand('back')).toEqual({ kind: 'back' })
    expect(parseOverlayCommand('Cancel.')).toEqual({ kind: 'hide' })
    expect(parseOverlayCommand('what a nice day')).toBeNull()
  })
})

describe('parseYesNo', () => {
  it('reads answers', () => {
    expect(parseYesNo('Yes.')).toBe(true)
    expect(parseYesNo('go ahead')).toBe(true)
    expect(parseYesNo('No.')).toBe(false)
    expect(parseYesNo('Maybe later.')).toBeNull()
  })
})

describe('camera and microphone commands', () => {
  const win = (t: string) => parseCommand(t, 'win32')

  it('understand the usual ways of saying it', () => {
    expect(win('camera off')).toEqual({ kind: 'device', device: 'camera', on: false })
    expect(win('Turn off the camera.')).toEqual({ kind: 'device', device: 'camera', on: false })
    expect(win('turn the webcam on')).toEqual({ kind: 'device', device: 'camera', on: true })
    expect(win('switch on camera')).toEqual({ kind: 'device', device: 'camera', on: true })
    expect(win('close the camera')).toEqual({ kind: 'device', device: 'camera', on: false })
    expect(win('turn off the microphone')).toEqual({ kind: 'device', device: 'microphone', on: false })
    expect(win('mic off')).toEqual({ kind: 'device', device: 'microphone', on: false })
  })

  it('work whichever voice control is on', () => {
    expect(requiredControl(win('camera off'))).toBeNull()
  })

  it('leave opening the Camera app alone', () => {
    expect(win('open camera')).toEqual({ kind: 'open', target: 'camera' })
  })
})

describe('common mishearings', () => {
  it('still shows the grid and numbers', () => {
    expect(parseCommand('Showed Grid.', 'win32')).toEqual({ kind: 'grid' })
    expect(parseCommand('shows numbers', 'win32')).toEqual({ kind: 'numbers' })
    expect(parseCommand('show the mouse grid', 'win32')).toEqual({ kind: 'grid' })
  })
})
