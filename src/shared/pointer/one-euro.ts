// One Euro filter (Casiez et al., CHI 2012): smooths jitter when the hand is still
// while keeping lag low when it moves fast.

class LowPass {
  private value: number | null = null

  filter(x: number, alpha: number): number {
    this.value = this.value === null ? x : alpha * x + (1 - alpha) * this.value
    return this.value
  }

  last(): number | null {
    return this.value
  }

  reset(): void {
    this.value = null
  }
}

const alphaFor = (cutoffHz: number, dtSec: number): number => {
  const tau = 1 / (2 * Math.PI * cutoffHz)
  return 1 / (1 + tau / dtSec)
}

export interface OneEuroParams {
  /** Lower = smoother when still. */
  minCutoff: number
  /** Higher = less lag when moving fast. */
  beta: number
  derivativeCutoff: number
}

export class OneEuroFilter {
  private readonly x = new LowPass()
  private readonly dx = new LowPass()
  private lastTime: number | null = null

  constructor(public params: OneEuroParams) {}

  /** @param timeSec monotonic time in seconds */
  filter(value: number, timeSec: number): number {
    const prev = this.x.last()
    const dt = this.lastTime === null ? 1 / 30 : Math.max(1e-3, timeSec - this.lastTime)
    this.lastTime = timeSec
    const rawSpeed = prev === null ? 0 : (value - prev) / dt
    const speed = this.dx.filter(rawSpeed, alphaFor(this.params.derivativeCutoff, dt))
    const cutoff = this.params.minCutoff + this.params.beta * Math.abs(speed)
    return this.x.filter(value, alphaFor(cutoff, dt))
  }

  reset(): void {
    this.x.reset()
    this.dx.reset()
    this.lastTime = null
  }
}

/**
 * Map the 0–1 "Smoothing" setting to filter parameters.
 * @param beta how quickly smoothing backs off as speed rises, in the input's units
 *   (hand: frame widths, head: degrees). Higher = less lag on fast moves.
 */
export function smoothingToParams(smoothing: number, beta: number): OneEuroParams {
  const s = Math.min(1, Math.max(0, smoothing))
  return {
    // 3 Hz (snappy) down to 0.3 Hz (very steady) when still.
    minCutoff: 3 * Math.pow(0.1, s),
    beta,
    derivativeCutoff: 1
  }
}

/** Beta for hand positions measured in camera-frame widths. */
export const HAND_BETA = 5
/** Beta for head angles measured in degrees. */
export const HEAD_BETA = 0.06
