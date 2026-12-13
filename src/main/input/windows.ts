// Windows mouse and keyboard control through user32's SendInput.
// Mouse coordinates are physical pixels on the virtual desktop.
import koffi from 'koffi'
import type { MouseButton } from '@shared/ipc'
import type { KeyName, Modifier } from '@shared/keys'
import type { HoldKey } from '@shared/settings'
import type { Drivers } from './types'

const INPUT_MOUSE = 0
const INPUT_KEYBOARD = 1
const MOUSEEVENTF_MOVE = 0x0001
const MOUSEEVENTF_LEFTDOWN = 0x0002
const MOUSEEVENTF_LEFTUP = 0x0004
const MOUSEEVENTF_RIGHTDOWN = 0x0008
const MOUSEEVENTF_RIGHTUP = 0x0010
const MOUSEEVENTF_WHEEL = 0x0800
const MOUSEEVENTF_HWHEEL = 0x1000
const MOUSEEVENTF_VIRTUALDESK = 0x4000
const MOUSEEVENTF_ABSOLUTE = 0x8000
const WHEEL_DELTA = 120

const KEYEVENTF_EXTENDEDKEY = 0x0001
const KEYEVENTF_KEYUP = 0x0002
const KEYEVENTF_UNICODE = 0x0004
const MAPVK_VK_TO_VSC = 0

const SM_XVIRTUALSCREEN = 76
const SM_YVIRTUALSCREEN = 77
const SM_CXVIRTUALSCREEN = 78
const SM_CYVIRTUALSCREEN = 79

/** Virtual-key codes. Extended keys (arrows, navigation, Windows key, media) need a flag. */
const VK: Record<string, number> = {
  enter: 0x0d, escape: 0x1b, tab: 0x09, space: 0x20, backspace: 0x08, delete: 0x2e,
  up: 0x26, down: 0x28, left: 0x25, right: 0x27, home: 0x24, end: 0x23, pageUp: 0x21, pageDown: 0x22,
  ctrl: 0xa2, alt: 0xa4, shift: 0xa0, meta: 0x5b,
  minus: 0xbd, equals: 0xbb, comma: 0xbc, period: 0xbe, slash: 0xbf, leftBracket: 0xdb, rightBracket: 0xdd,
  volumeMute: 0xad, volumeDown: 0xae, volumeUp: 0xaf, nextTrack: 0xb0, prevTrack: 0xb1, playPause: 0xb3
}
for (let i = 1; i <= 12; i++) VK[`f${i}`] = 0x6f + i
for (const c of 'abcdefghijklmnopqrstuvwxyz') VK[c] = c.toUpperCase().charCodeAt(0)
for (const c of '0123456789') VK[c] = c.charCodeAt(0)

const EXTENDED = new Set([0x2e, 0x26, 0x28, 0x25, 0x27, 0x24, 0x23, 0x21, 0x22, 0x5b, 0xad, 0xae, 0xaf, 0xb0, 0xb1, 0xb3])

const HOLD_VK: Record<HoldKey, number> = { rightCtrl: 0xa3, rightAlt: 0xa5, rightMeta: 0x5c }

interface MouseInput {
  dx: number
  dy: number
  mouseData: number
  dwFlags: number
  time: number
  dwExtraInfo: number
}

interface KeyInput {
  wVk: number
  wScan: number
  dwFlags: number
  time: number
  dwExtraInfo: number
}

export function createWindowsDrivers(): Drivers {
  const user32 = koffi.load('user32.dll')

  const MOUSEINPUT = koffi.struct('MOUSEINPUT', {
    dx: 'int32',
    dy: 'int32',
    mouseData: 'uint32',
    dwFlags: 'uint32',
    time: 'uint32',
    dwExtraInfo: 'uintptr_t'
  })
  const KEYBDINPUT = koffi.struct('KEYBDINPUT', {
    wVk: 'uint16',
    wScan: 'uint16',
    dwFlags: 'uint32',
    time: 'uint32',
    dwExtraInfo: 'uintptr_t'
  })
  const HARDWAREINPUT = koffi.struct('HARDWAREINPUT', { uMsg: 'uint32', wParamL: 'uint16', wParamH: 'uint16' })
  const INPUT = koffi.struct('INPUT', {
    type: 'uint32',
    u: koffi.union('INPUT_UNION', { mi: MOUSEINPUT, ki: KEYBDINPUT, hi: HARDWAREINPUT })
  })

  const SendInput = user32.func('__stdcall', 'SendInput', 'uint32', ['uint32', koffi.pointer(INPUT), 'int32'])
  const GetSystemMetrics = user32.func('__stdcall', 'GetSystemMetrics', 'int32', ['int32'])
  const GetAsyncKeyState = user32.func('__stdcall', 'GetAsyncKeyState', 'int16', ['int32'])
  const MapVirtualKeyW = user32.func('__stdcall', 'MapVirtualKeyW', 'uint32', ['uint32', 'uint32'])
  const inputSize = koffi.sizeof(INPUT)

  const sendRaw = (inputs: Array<{ type: number; u: { mi: MouseInput } | { ki: KeyInput } }>): void => {
    if (inputs.length === 0) return
    const sent = SendInput(inputs.length, inputs, inputSize) as number
    if (sent !== inputs.length) {
      // Windows blocks input sent to apps running as administrator (UIPI) and on the lock screen.
      console.warn(`[input] SendInput delivered ${sent}/${inputs.length} events`)
    }
  }
  const sendMouse = (events: MouseInput[]): void => sendRaw(events.map((mi) => ({ type: INPUT_MOUSE, u: { mi } })))
  const sendKeys = (events: KeyInput[]): void => sendRaw(events.map((ki) => ({ type: INPUT_KEYBOARD, u: { ki } })))

  const mouse = (dwFlags: number, mouseData = 0, dx = 0, dy = 0): MouseInput => ({
    dx,
    dy,
    mouseData,
    dwFlags,
    time: 0,
    dwExtraInfo: 0
  })
  const flags = (button: MouseButton, down: boolean): number =>
    button === 'left'
      ? down
        ? MOUSEEVENTF_LEFTDOWN
        : MOUSEEVENTF_LEFTUP
      : down
        ? MOUSEEVENTF_RIGHTDOWN
        : MOUSEEVENTF_RIGHTUP

  const keyEvent = (name: KeyName, down: boolean): KeyInput => {
    const vk = VK[name]
    if (vk === undefined) throw new Error(`Unknown key: ${name}`)
    // Sending the scan code too makes keys work in apps that read hardware codes.
    const scan = MapVirtualKeyW(vk, MAPVK_VK_TO_VSC) as number
    return {
      wVk: vk,
      wScan: scan,
      dwFlags: (down ? 0 : KEYEVENTF_KEYUP) | (EXTENDED.has(vk) ? KEYEVENTF_EXTENDEDKEY : 0),
      time: 0,
      dwExtraInfo: 0
    }
  }

  const unicode = (code: number, down: boolean): KeyInput => ({
    wVk: 0,
    wScan: code,
    dwFlags: KEYEVENTF_UNICODE | (down ? 0 : KEYEVENTF_KEYUP),
    time: 0,
    dwExtraInfo: 0
  })

  return {
    selfTest() {
      const width = GetSystemMetrics(SM_CXVIRTUALSCREEN) as number
      const scan = MapVirtualKeyW(VK['a']!, MAPVK_VK_TO_VSC) as number
      GetAsyncKeyState(HOLD_VK.rightCtrl)
      // Building the events checks the structure layout; SendInput is never called.
      keyEvent('enter', true)
      unicode(0x41, true)
      if (inputSize !== (process.arch === 'ia32' ? 28 : 40)) throw new Error(`INPUT is ${inputSize} bytes`)
      if (!width || !scan) throw new Error('user32 returned nothing')
      return `user32 ok, desktop ${width}px wide`
    },
    mouse: {
      moveTo(x, y) {
        const left = GetSystemMetrics(SM_XVIRTUALSCREEN) as number
        const top = GetSystemMetrics(SM_YVIRTUALSCREEN) as number
        const width = Math.max(2, GetSystemMetrics(SM_CXVIRTUALSCREEN) as number)
        const height = Math.max(2, GetSystemMetrics(SM_CYVIRTUALSCREEN) as number)
        // Absolute coordinates are 0–65535 across the whole virtual desktop.
        const nx = Math.round(((x - left) * 65535) / (width - 1))
        const ny = Math.round(((y - top) * 65535) / (height - 1))
        sendMouse([mouse(MOUSEEVENTF_MOVE | MOUSEEVENTF_ABSOLUTE | MOUSEEVENTF_VIRTUALDESK, 0, nx, ny)])
      },
      button(button, down) {
        sendMouse([mouse(flags(button, down))])
      },
      click(button, count) {
        const events: MouseInput[] = []
        for (let i = 0; i < count; i++) events.push(mouse(flags(button, true)), mouse(flags(button, false)))
        sendMouse(events)
      },
      scroll(notches, horizontal) {
        // The horizontal wheel counts positive to the right; ours counts positive to the left.
        const delta = Math.round((horizontal ? -notches : notches) * WHEEL_DELTA)
        if (delta === 0) return
        // mouseData is a DWORD; negative deltas are passed as their two's-complement value.
        sendMouse([mouse(horizontal ? MOUSEEVENTF_HWHEEL : MOUSEEVENTF_WHEEL, delta >>> 0)])
      }
    },
    keyboard: {
      tap(key: KeyName, mods: readonly Modifier[]) {
        const events: KeyInput[] = []
        for (const m of mods) events.push(keyEvent(m, true))
        events.push(keyEvent(key, true), keyEvent(key, false))
        for (const m of [...mods].reverse()) events.push(keyEvent(m, false))
        sendKeys(events)
      },
      key(key, down) {
        sendKeys([keyEvent(key, down)])
      },
      type(text) {
        const events: KeyInput[] = []
        for (const ch of text.replace(/\r\n?/g, '\n')) {
          if (ch === '\n') events.push(keyEvent('enter', true), keyEvent('enter', false))
          else if (ch === '\t') events.push(keyEvent('tab', true), keyEvent('tab', false))
          else {
            // Characters outside the basic plane are two UTF-16 units, sent one after the other.
            for (let i = 0; i < ch.length; i++) {
              const code = ch.charCodeAt(i)
              events.push(unicode(code, true), unicode(code, false))
            }
          }
        }
        // Big batches can be dropped by some apps; send in chunks.
        for (let i = 0; i < events.length; i += 200) sendKeys(events.slice(i, i + 200))
      },
      isHeld(key) {
        return ((GetAsyncKeyState(HOLD_VK[key]) as number) & 0x8000) !== 0
      }
    }
  }
}
