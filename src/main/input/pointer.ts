// Applies pointer commands to the real mouse.
//
// The camera delivers 20–30 frames a second, so moving the cursor straight to each new spot
// looks steppy. Instead the cursor glides from where it is to each new target at ~120 Hz,
// taking about one frame's time to get there: smooth motion for one frame of delay.
import { screen } from 'electron'
import type { MouseButton, PointerCommand } from '@shared/ipc'
import type { MouseDriver } from './types'

interface P {
  x: number
  y: number
}

const TICK_MS = 8
/** After this long without a new target, the glide stops and the real cursor is trusted again. */
const IDLE_MS = 250
/** If the real cursor is this far from where we put it, someone moved the mouse by hand. */
const TAKEOVER_DIP = 4

export class Pointer {
  private held = new Set<MouseButton>()
  private lastLog = 0

  private from: P | null = null
  private to: P | null = null
  private placed: P | null = null
  private segStart = 0
  private segMs = 33
  private lastTargetAt = 0
  private timer: NodeJS.Timeout | null = null

  constructor(
    private readonly driver: MouseDriver | null,
    private readonly dryRun: boolean
  ) {}

  apply(cmds: readonly PointerCommand[]): void {
    for (const cmd of cmds) {
      try {
        this.applyOne(cmd)
      } catch (err) {
        console.error('[pointer] failed', cmd, err)
      }
    }
  }

  /** Let go of anything still held. Called on pause, stop, and quit. */
  releaseAll(): void {
    for (const b of [...this.held]) this.applyOne({ type: 'button', button: b, action: 'up' })
  }

  /** Where the cursor is now, in DIP screen coordinates. */
  cursor(): P {
    return this.to && this.timer ? { ...this.to } : screen.getCursorScreenPoint()
  }

  /** Jump straight to a DIP point (no glide). */
  jumpTo(p: P): void {
    this.stopGlide()
    this.place(p)
  }

  click(button: MouseButton, count: 1 | 2): void {
    this.apply([{ type: 'click', button, count }])
  }

  private applyOne(cmd: PointerCommand): void {
    if (cmd.type === 'move') {
      const b = screen.getPrimaryDisplay().bounds
      this.glideTo({ x: b.x + cmd.x * (b.width - 1), y: b.y + cmd.y * (b.height - 1) })
      return
    }
    if (cmd.type === 'moveBy') {
      const base = this.glideBase()
      // Relative moves are scaled to the primary display so speed feels the same everywhere.
      const unit = screen.getPrimaryDisplay().bounds
      const target = { x: base.x + cmd.dx * unit.width, y: base.y + cmd.dy * unit.height }
      // Let the cursor cross onto a neighbouring screen, but never off every screen.
      const b = screen.getDisplayNearestPoint({ x: Math.round(target.x), y: Math.round(target.y) }).bounds
      this.glideTo({
        x: Math.min(b.x + b.width - 1, Math.max(b.x, target.x)),
        y: Math.min(b.y + b.height - 1, Math.max(b.y, target.y))
      })
      return
    }

    // Anything else happens at the cursor's final spot, not halfway through a glide.
    this.finishGlide()
    if (cmd.type === 'button') {
      if (cmd.action === 'down') this.held.add(cmd.button)
      else this.held.delete(cmd.button)
    }
    if (this.dryRun || !this.driver) {
      console.log('[pointer:dry-run]', JSON.stringify(cmd))
      return
    }
    switch (cmd.type) {
      case 'button':
        this.driver.button(cmd.button, cmd.action === 'down')
        break
      case 'click':
        this.driver.click(cmd.button, cmd.count)
        break
      case 'scroll':
        this.driver.scroll(cmd.notches, cmd.horizontal === true)
        break
    }
  }

  /** Where a relative move starts from: the glide's target, unless the user grabbed the mouse. */
  private glideBase(): P {
    const now = Date.now()
    const real = screen.getCursorScreenPoint()
    if (!this.to || now - this.lastTargetAt > IDLE_MS) return real
    if (this.placed && Math.hypot(real.x - this.placed.x, real.y - this.placed.y) > TAKEOVER_DIP) {
      this.stopGlide()
      return real
    }
    return this.to
  }

  private glideTo(target: P): void {
    const now = Date.now()
    const gap = now - this.lastTargetAt
    // Each glide lasts about as long as the gap between camera frames.
    if (gap > 0 && gap < 200) this.segMs = Math.min(70, Math.max(16, this.segMs * 0.7 + gap * 0.3))
    this.lastTargetAt = now
    this.from = this.timer && this.placed ? this.placed : this.to && gap < IDLE_MS ? this.to : screen.getCursorScreenPoint()
    this.to = target
    this.segStart = now
    if (!this.timer) this.timer = setInterval(() => this.tick(), TICK_MS)
    this.tick()
  }

  private tick(): void {
    if (!this.from || !this.to) return this.stopGlide()
    const now = Date.now()
    const t = Math.min(1, (now - this.segStart) / this.segMs)
    this.place({ x: this.from.x + (this.to.x - this.from.x) * t, y: this.from.y + (this.to.y - this.from.y) * t })
    if (t >= 1 && now - this.lastTargetAt > IDLE_MS) this.stopGlide()
  }

  private finishGlide(): void {
    if (this.to && this.timer) this.place(this.to)
    this.stopGlide()
  }

  private stopGlide(): void {
    if (this.timer) clearInterval(this.timer)
    this.timer = null
  }

  private place(p: P): void {
    const last = this.placed
    this.placed = p
    if (last && Math.abs(last.x - p.x) < 0.3 && Math.abs(last.y - p.y) < 0.3) return
    if (this.dryRun || !this.driver) {
      const now = Date.now()
      if (now - this.lastLog > 500) {
        this.lastLog = now
        console.log('[pointer:dry-run] move', Math.round(p.x), Math.round(p.y))
      }
      return
    }
    // Windows input uses physical pixels; macOS uses the same points Electron does.
    const native = process.platform === 'win32' ? screen.dipToScreenPoint(p) : p
    this.driver.moveTo(native.x, native.y)
  }
}
