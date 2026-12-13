import type { MouseButton } from '@shared/ipc'
import type { KeyName, Modifier } from '@shared/keys'
import type { HoldKey } from '@shared/settings'

/** Low-level mouse control for one operating system. Coordinates are in that OS's native units. */
export interface MouseDriver {
  moveTo(x: number, y: number): void
  button(button: MouseButton, down: boolean): void
  click(button: MouseButton, count: 1 | 2): void
  /** Wheel notches; positive scrolls up (or left, when horizontal). Fractions allowed. */
  scroll(notches: number, horizontal: boolean): void
}

/** Low-level keyboard control for one operating system. */
export interface KeyboardDriver {
  /** Press a key with modifiers held, then release everything. */
  tap(key: KeyName, mods: readonly Modifier[]): void
  /** Hold or release a single key (for "hold shift" style commands). */
  key(key: KeyName, down: boolean): void
  /** Type text as if on a keyboard, whatever the keyboard layout. */
  type(text: string): void
  /** Whether a push-to-talk key is physically held right now. */
  isHeld(key: HoldKey): boolean
}

export interface Drivers {
  mouse: MouseDriver
  keyboard: KeyboardDriver
  /** For the self-test: call every system function used, without sending any input. */
  selfTest(): string
}
