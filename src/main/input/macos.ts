// macOS mouse and keyboard control through CoreGraphics events.
// Coordinates are points with the origin at the top-left of the main display,
// which matches Electron's screen coordinates.
// Requires Accessibility permission (System Settings → Privacy & Security → Accessibility).
import { execFile } from 'node:child_process'
import koffi from 'koffi'
import type { MouseButton } from '@shared/ipc'
import type { KeyName, Modifier } from '@shared/keys'
import type { HoldKey } from '@shared/settings'
import type { Drivers } from './types'

const kCGEventLeftMouseDown = 1
const kCGEventLeftMouseUp = 2
const kCGEventRightMouseDown = 3
const kCGEventRightMouseUp = 4
const kCGEventMouseMoved = 5
const kCGEventLeftMouseDragged = 6
const kCGEventRightMouseDragged = 7
const kCGMouseButtonLeft = 0
const kCGMouseButtonRight = 1
const kCGHIDEventTap = 0
const kCGMouseEventClickState = 1
const kCGScrollEventUnitPixel = 0
const kCGEventSourceStateCombinedSessionState = 0
/** Pixels scrolled per wheel notch. */
const PIXELS_PER_NOTCH = 32

const FLAG: Record<Modifier, bigint> = {
  shift: 0x20000n,
  ctrl: 0x40000n,
  alt: 0x80000n,
  meta: 0x100000n
}

/** Carbon virtual key codes (kVK_*). Layout-independent for letters is not guaranteed; text uses unicode. */
const KC: Record<string, number> = {
  a: 0, s: 1, d: 2, f: 3, h: 4, g: 5, z: 6, x: 7, c: 8, v: 9, b: 11, q: 12, w: 13, e: 14, r: 15,
  y: 16, t: 17, '1': 18, '2': 19, '3': 20, '4': 21, '6': 22, '5': 23, equals: 24, '9': 25, '7': 26,
  minus: 27, '8': 28, '0': 29, rightBracket: 30, o: 31, u: 32, leftBracket: 33, i: 34, p: 35,
  enter: 36, l: 37, j: 38, k: 40, comma: 43, slash: 44, n: 45, m: 46, period: 47,
  tab: 48, space: 49, backspace: 51, escape: 53,
  meta: 55, shift: 56, alt: 58, ctrl: 59,
  f1: 122, f2: 120, f3: 99, f4: 118, f5: 96, f6: 97, f7: 98, f8: 100, f9: 101, f10: 109, f11: 103, f12: 111,
  home: 115, pageUp: 116, delete: 117, end: 119, pageDown: 121,
  left: 123, right: 124, down: 125, up: 126
}

const HOLD_KC: Record<HoldKey, number> = { rightCtrl: 62, rightAlt: 61, rightMeta: 54 }

/** Real keyboards send these keys with the "fn" flag; some shortcuts (like F11) only match with it. */
const kCGEventFlagMaskSecondaryFn = 0x800000n
const FN_KEYS = new Set<number>([122, 120, 99, 118, 96, 97, 98, 100, 101, 109, 103, 111, 115, 116, 117, 119, 121, 123, 124, 125, 126])

/** After Rector moves the pointer, the system may take a moment to report the new spot. */
const MOVE_SETTLE_MS = 300

// Volume and media keys aren't ordinary key codes on a Mac: posting kVK_VolumeUp does nothing.
// Volume goes through AppleScript (no permission needed). Media keys are "system defined"
// events, posted from a short-lived osascript so a mistake there can never crash Rector.
const VOLUME_SCRIPT: Partial<Record<KeyName, string>> = {
  volumeUp: 'set volume output volume ((output volume of (get volume settings)) + 6)',
  volumeDown: 'set volume output volume ((output volume of (get volume settings)) - 6)',
  volumeMute: 'set volume output muted (not (output muted of (get volume settings)))'
}
/** NX_KEYTYPE_PLAY, NX_KEYTYPE_NEXT, NX_KEYTYPE_PREVIOUS from IOKit's ev_keymap.h. */
const MEDIA_KEY: Partial<Record<KeyName, number>> = { playPause: 16, nextTrack: 17, prevTrack: 18 }

function mediaKeyScript(key: number): string {
  // NSEventTypeSystemDefined (14), subtype 8 (NX_SUBTYPE_AUX_CONTROL_BUTTONS): down, then up.
  return `ObjC.import('Cocoa'); ObjC.import('CoreGraphics');
for (const down of [true, false]) {
  const state = down ? 0xa : 0xb;
  const e = $.NSEvent.otherEventWithTypeLocationModifierFlagsTimestampWindowNumberContextSubtypeData1Data2(
    14, $.NSMakePoint(0, 0), state << 8, 0, 0, null, 8, (${key} << 16) | (state << 8), -1);
  $.CGEventPost(0, e.CGEvent);
}`
}

function runOsascript(args: string[]): void {
  execFile('osascript', args, { timeout: 5000 }, (err) => {
    if (err) console.warn('[input] osascript failed:', err.message)
  })
}

/** Returns true when the key was a volume or media key and has been handled. */
function systemKey(key: KeyName): boolean {
  const volume = VOLUME_SCRIPT[key]
  if (volume) {
    runOsascript(['-e', volume])
    return true
  }
  const media = MEDIA_KEY[key]
  if (media !== undefined) {
    runOsascript(['-l', 'JavaScript', '-e', mediaKeyScript(media)])
    return true
  }
  return false
}

export function createMacDrivers(): Drivers {
  const cg = koffi.load('/System/Library/Frameworks/CoreGraphics.framework/CoreGraphics')
  const cf = koffi.load('/System/Library/Frameworks/CoreFoundation.framework/CoreFoundation')

  const CGPoint = koffi.struct('CGPoint', { x: 'double', y: 'double' })
  const CGEventCreate = cg.func('CGEventCreate', 'void *', ['void *'])
  const CGEventGetLocation = cg.func('CGEventGetLocation', CGPoint, ['void *'])
  const CGEventCreateMouseEvent = cg.func('CGEventCreateMouseEvent', 'void *', ['void *', 'uint32', CGPoint, 'uint32'])
  // The "2" variant takes a fixed three wheels; the original is variadic, which breaks on Apple silicon.
  const CGEventCreateScrollWheelEvent2 = cg.func('CGEventCreateScrollWheelEvent2', 'void *', [
    'void *',
    'uint32',
    'uint32',
    'int32',
    'int32',
    'int32'
  ])
  const CGEventCreateKeyboardEvent = cg.func('CGEventCreateKeyboardEvent', 'void *', ['void *', 'uint16', 'bool'])
  const CGEventKeyboardSetUnicodeString = cg.func('CGEventKeyboardSetUnicodeString', 'void', ['void *', 'ulong', 'uint16 *'])
  const CGEventSetFlags = cg.func('CGEventSetFlags', 'void', ['void *', 'uint64'])
  const CGEventSetIntegerValueField = cg.func('CGEventSetIntegerValueField', 'void', ['void *', 'uint32', 'int64'])
  const CGEventSourceKeyState = cg.func('CGEventSourceKeyState', 'bool', ['int32', 'uint16'])
  const CGEventPost = cg.func('CGEventPost', 'void', ['uint32', 'void *'])
  const CFRelease = cf.func('CFRelease', 'void', ['void *'])

  const held = { left: false, right: false }
  const scrollRemainder = { vertical: 0, horizontal: 0 }

  /** Where the pointer really is: someone may have moved the mouse or trackpad by hand. */
  const cursorNow = (): { x: number; y: number } => {
    const probe = CGEventCreate(null)
    if (!probe) return { x: 0, y: 0 }
    const p = CGEventGetLocation(probe) as { x: number; y: number }
    CFRelease(probe)
    return p
  }
  let position = cursorNow()
  let lastMoveAt = 0

  const post = (type: number, button: number, clickState?: number): void => {
    const event = CGEventCreateMouseEvent(null, type, position, button)
    if (!event) return
    if (clickState !== undefined) CGEventSetIntegerValueField(event, kCGMouseEventClickState, clickState)
    CGEventPost(kCGHIDEventTap, event)
    CFRelease(event)
  }

  const press = (button: MouseButton, down: boolean, clickState = 1): void => {
    // Mac mouse events carry a position. Use the real one (someone may have moved the mouse by
    // hand) unless Rector itself just moved the pointer and the system hasn't caught up yet.
    if (Date.now() - lastMoveAt > MOVE_SETTLE_MS) position = cursorNow()
    held[button] = down
    if (button === 'left') post(down ? kCGEventLeftMouseDown : kCGEventLeftMouseUp, kCGMouseButtonLeft, clickState)
    else post(down ? kCGEventRightMouseDown : kCGEventRightMouseUp, kCGMouseButtonRight, clickState)
  }

  const keyEvent = (code: number, down: boolean, flags: bigint | null): void => {
    const event = CGEventCreateKeyboardEvent(null, code, down)
    if (!event) return
    if (flags !== null) CGEventSetFlags(event, FN_KEYS.has(code) ? flags | kCGEventFlagMaskSecondaryFn : flags)
    CGEventPost(kCGHIDEventTap, event)
    CFRelease(event)
  }

  const code = (key: KeyName): number => {
    const c = KC[key]
    if (c === undefined) throw new Error(`The ${key} key isn't available on macOS`)
    return c
  }

  return {
    selfTest() {
      // Create one of each kind of event and release it again; nothing is posted.
      const p = cursorNow()
      const made = [
        CGEventCreateMouseEvent(null, kCGEventMouseMoved, p, kCGMouseButtonLeft),
        CGEventCreateScrollWheelEvent2(null, kCGScrollEventUnitPixel, 2, 0, 1, 0),
        CGEventCreateKeyboardEvent(null, KC['a']!, true)
      ]
      if (made.some((e) => !e)) throw new Error('CoreGraphics returned no event')
      CGEventSetFlags(made[2], FLAG.shift | kCGEventFlagMaskSecondaryFn)
      CGEventSetIntegerValueField(made[0], kCGMouseEventClickState, 1)
      CGEventKeyboardSetUnicodeString(made[2], 2, Uint16Array.of(0xd83d, 0xde00))
      CGEventSourceKeyState(kCGEventSourceStateCombinedSessionState, HOLD_KC.rightAlt)
      for (const e of made) CFRelease(e)
      return `CoreGraphics ok, pointer at ${Math.round(p.x)},${Math.round(p.y)}`
    },
    mouse: {
      moveTo(x, y) {
        position = { x, y }
        lastMoveAt = Date.now()
        if (held.left) post(kCGEventLeftMouseDragged, kCGMouseButtonLeft)
        else if (held.right) post(kCGEventRightMouseDragged, kCGMouseButtonRight)
        else post(kCGEventMouseMoved, kCGMouseButtonLeft)
      },
      button(button, down) {
        press(button, down)
      },
      click(button, count) {
        // macOS only treats it as a double-click when the click state counts up.
        for (let i = 1; i <= count; i++) {
          press(button, true, i)
          press(button, false, i)
        }
      },
      scroll(notches, horizontal) {
        const axis = horizontal ? 'horizontal' : 'vertical'
        const pixels = notches * PIXELS_PER_NOTCH + scrollRemainder[axis]
        const whole = Math.trunc(pixels)
        scrollRemainder[axis] = pixels - whole
        if (whole === 0) return
        // Wheel 1 is vertical (positive = up), wheel 2 horizontal (positive = left).
        const event = horizontal
          ? CGEventCreateScrollWheelEvent2(null, kCGScrollEventUnitPixel, 2, 0, whole, 0)
          : CGEventCreateScrollWheelEvent2(null, kCGScrollEventUnitPixel, 1, whole, 0, 0)
        if (!event) return
        CGEventPost(kCGHIDEventTap, event)
        CFRelease(event)
      }
    },
    keyboard: {
      tap(key, mods) {
        if (systemKey(key)) return
        const flags = mods.reduce((f, m) => f | FLAG[m], 0n)
        for (const m of mods) keyEvent(code(m), true, flags)
        keyEvent(code(key), true, flags)
        keyEvent(code(key), false, flags)
        for (const m of [...mods].reverse()) keyEvent(code(m), false, 0n)
      },
      key(key, down) {
        if (MEDIA_KEY[key] !== undefined || VOLUME_SCRIPT[key]) {
          if (down) systemKey(key)
          return
        }
        keyEvent(code(key), down, null)
      },
      type(text) {
        const normalized = text.replace(/\r\n?/g, '\n')
        for (const part of normalized.split(/(\n)/)) {
          if (part === '\n') {
            keyEvent(KC['enter']!, true, 0n)
            keyEvent(KC['enter']!, false, 0n)
            continue
          }
          // One character per event: some apps only read the first character of a longer one.
          for (const ch of part) {
            // An emoji is one character but two UTF-16 units; both go in the same event.
            const units = new Uint16Array(ch.length)
            for (let j = 0; j < ch.length; j++) units[j] = ch.charCodeAt(j)
            for (const down of [true, false]) {
              const event = CGEventCreateKeyboardEvent(null, 0, down)
              if (!event) continue
              CGEventSetFlags(event, 0n)
              CGEventKeyboardSetUnicodeString(event, units.length, units)
              CGEventPost(kCGHIDEventTap, event)
              CFRelease(event)
            }
          }
        }
      },
      isHeld(key) {
        return CGEventSourceKeyState(kCGEventSourceStateCombinedSessionState, HOLD_KC[key]) as boolean
      }
    }
  }
}
