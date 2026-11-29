// Keyboard actions for voice commands, dictation and the AI helper, with test-mode logging.
import type { Chord, KeyName } from '@shared/keys'
import type { HoldKey } from '@shared/settings'
import type { KeyboardDriver } from './types'

export class Keyboard {
  constructor(
    private readonly driver: KeyboardDriver | null,
    private readonly dryRun: boolean
  ) {}

  press(chord: Chord, times = 1): void {
    for (let i = 0; i < times; i++) {
      if (this.live()) this.driver!.tap(chord.key, chord.mods)
      else console.log('[keyboard:dry-run] press', [...chord.mods, chord.key].join('+'))
    }
  }

  hold(key: KeyName, down: boolean): void {
    if (this.live()) this.driver!.key(key, down)
    else console.log('[keyboard:dry-run]', down ? 'hold' : 'release', key)
  }

  type(text: string): void {
    if (!text) return
    if (this.live()) this.driver!.type(text)
    else console.log('[keyboard:dry-run] type', JSON.stringify(text))
  }

  /** Push-to-talk works in test mode too: reading a key changes nothing. */
  isHeld(key: HoldKey): boolean {
    return this.driver?.isHeld(key) ?? false
  }

  private live(): boolean {
    return !this.dryRun && this.driver !== null
  }
}
