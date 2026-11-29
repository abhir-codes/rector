// macOS mouse and keyboard control through CoreGraphics events.
// Coordinates are points with the origin at the top-left of the main display,
// which matches Electron's screen coordinates.
// Requires Accessibility permission (System Settings → Privacy & Security → Accessibility).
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
  volumeUp: 72, volumeDown: 73, volumeMute: 74,
  f1: 122, f2: 120, f3: 99, f4: 118, f5: 96, f6: 97, f7: 98, f8: 100, f9: 101, f10: 109, f11: 103, f12: 111,
  home: 115, pageUp: 116, delete: 117, end: 119, pageDown: 121,
  left: 123, right: 124, down: 125, up: 126
}

const HOLD_KC: Record<HoldKey, number> = { rightCtrl: 62, rightAlt: 61 }

export function createMacDrivers(): Drivers {
  const cg = koffi.load('/System/Library/Frameworks/CoreGraphics.framework/CoreGraphics')
  const cf = koffi.load('/System/Library/Frameworks/CoreFoundation.framework/CoreFoundation')

  const CGPoint = koffi.struct('CGPoint', { x: 'double', y: 'double' })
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

  let position = { x: 0, y: 0 }
  const held = { left: false, right: false }
  let scrollRemainder = 0

  const post = (type: number, button: number, clickState?: number): void => {
    const event = CGEventCreateMouseEvent(null, type, position, button)
    if (!event) return
    if (clickState !== undefined) CGEventSetIntegerValueField(event, kCGMouseEventClickState, clickState)
    CGEventPost(kCGHIDEventTap, event)
    CFRelease(event)
  }

  const press = (button: MouseButton, down: boolean, clickState = 1): void => {
    held[button] = down
    if (button === 'left') post(down ? kCGEventLeftMouseDown : kCGEventLeftMouseUp, kCGMouseButtonLeft, clickState)
    else post(down ? kCGEventRightMouseDown : kCGEventRightMouseUp, kCGMouseButtonRight, clickState)
  }

  const keyEvent = (code: number, down: boolean, flags: bigint | null): void => {
    const event = CGEventCreateKeyboardEvent(null, code, down)
    if (!event) return
    if (flags !== null) CGEventSetFlags(event, flags)
    CGEventPost(kCGHIDEventTap, event)
    CFRelease(event)
  }

  const code = (key: KeyName): number => {
    const c = KC[key]
    if (c === undefined) throw new Error(`The ${key} key isn't available on macOS`)
    return c
  }

  return {
    mouse: {
      moveTo(x, y) {
        position = { x, y }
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
      scroll(notches) {
        const pixels = notches * PIXELS_PER_NOTCH + scrollRemainder
        const whole = Math.trunc(pixels)
        scrollRemainder = pixels - whole
        if (whole === 0) return
        const event = CGEventCreateScrollWheelEvent2(null, kCGScrollEventUnitPixel, 1, whole, 0, 0)
        if (!event) return
        CGEventPost(kCGHIDEventTap, event)
        CFRelease(event)
      }
    },
    keyboard: {
      tap(key, mods) {
        const flags = mods.reduce((f, m) => f | FLAG[m], 0n)
        for (const m of mods) keyEvent(code(m), true, flags)
        keyEvent(code(key), true, flags)
        keyEvent(code(key), false, flags)
        for (const m of [...mods].reverse()) keyEvent(code(m), false, 0n)
      },
      key(key, down) {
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
          // macOS accepts up to 20 UTF-16 units per event.
          for (let i = 0; i < part.length; i += 20) {
            const chunk = part.slice(i, i + 20)
            const units = Uint16Array.from(chunk, (_, j) => chunk.charCodeAt(j))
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
