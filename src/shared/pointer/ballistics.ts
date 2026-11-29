// Trackpad-style pointer movement with acceleration ("pointer ballistics").
// Slow movements are scaled gently for precision; quick ones are scaled up so a small
// movement can cross the screen. Tiny movements (tremor, tracking noise) are ignored.

export interface BallisticsProfile {
  /** Screen widths of cursor travel per input unit, for slow movement. */
  gainSlow: number
  /** Same, for fast movement. */
  gainFast: number
  /** Input speed (units/s) where acceleration starts. */
  speedSlow: number
  /** Input speed (units/s) where acceleration reaches gainFast. */
  speedFast: number
  /** Below this speed (units/s) movement is treated as noise. */
  deadSpeed: number
}

/** Hand: units are camera-frame widths. Moving ~15 cm quickly crosses the screen. */
export const HAND_PROFILE: BallisticsProfile = {
  gainSlow: 1.2,
  gainFast: 5,
  speedSlow: 0.1,
  speedFast: 1,
  deadSpeed: 0.012
}

/** Head: units are degrees of head turn. A quick 15° turn crosses the screen. */
export const HEAD_PROFILE: BallisticsProfile = {
  gainSlow: 0.008,
  gainFast: 0.045,
  speedSlow: 8,
  speedFast: 70,
  deadSpeed: 1.2
}

/** A gap this long between samples is a fresh start, not one big movement. */
const MAX_GAP_SEC = 0.25

const smoothstep = (edge0: number, edge1: number, x: number): number => {
  const t = Math.min(1, Math.max(0, (x - edge0) / (edge1 - edge0)))
  return t * t * (3 - 2 * t)
}

/** The 0–1 Speed setting as a multiplier: 0.5× (slow) … 1× (middle) … 2× (fast). */
export const speedMultiplier = (speed: number): number => 0.5 * Math.pow(4, Math.min(1, Math.max(0, speed)))

export function gainAt(profile: BallisticsProfile, speed: number): number {
  const noiseGate = smoothstep(profile.deadSpeed, profile.deadSpeed * 3, speed)
  const accel = smoothstep(profile.speedSlow, profile.speedFast, speed)
  return noiseGate * (profile.gainSlow + (profile.gainFast - profile.gainSlow) * accel)
}

export class RelativeMotion {
  private last: { x: number; y: number; t: number } | null = null

  constructor(
    public profile: BallisticsProfile,
    public multiplier = 1
  ) {}

  reset(): void {
    this.last = null
  }

  /**
   * Feed the tracked point (same units on both axes) and get back how far the cursor should
   * move, in screen widths. Always call it, even while the cursor is held still, so that
   * letting go doesn't jump.
   */
  step(x: number, y: number, timeSec: number): [number, number] {
    const last = this.last
    this.last = { x, y, t: timeSec }
    if (!last) return [0, 0]
    const dt = timeSec - last.t
    if (dt <= 0 || dt > MAX_GAP_SEC) return [0, 0]
    const dx = x - last.x
    const dy = y - last.y
    const gain = gainAt(this.profile, Math.hypot(dx, dy) / dt) * this.multiplier
    return [dx * gain, dy * gain]
  }
}
