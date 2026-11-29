// Turns face landmarks into mouse actions: head movement steers the cursor (trackpad style,
// with acceleration), and held expressions click. Pure and deterministic, like the hand controller.
//
// Head direction comes from where the nose tip sits inside the face: turn right and the nose
// moves right of the face's centre; look down and it moves down. That works whatever the
// distance to the camera, and doesn't move when you shift your whole body.

import type { PointerCommand, PreviewFrame } from '../ipc'
import { HEAD_PROFILE, RelativeMotion, speedMultiplier } from '../pointer/ballistics'
import { HEAD_BETA, OneEuroFilter, smoothingToParams } from '../pointer/one-euro'
import type { FaceClickSettings, HeadMouseSettings } from '../settings'

export interface Point {
  x: number
  y: number
}

export interface DetectedFace {
  /** 478 landmarks in raw (un-mirrored) camera coordinates, 0–1. */
  landmarks: readonly Point[]
  /** MediaPipe blendshape scores by name, 0–1. */
  blendshapes: Readonly<Record<string, number>>
}

export interface FaceOptions {
  frameAspect: number
  screenAspect: number
}

export const LM = { noseTip: 1, forehead: 10, chin: 152, cheekA: 234, cheekB: 454 } as const

/** Approximate degrees of head turn per unit of nose offset (as a fraction of face size). */
const YAW_DEG = 190
const PITCH_DEG = 250

export const FACE_TIMING = {
  /** An expression must be held this long to click, so talking and blinking don't. */
  holdMs: 250,
  /** Cursor stays still this long after a click. */
  settleMs: 300
} as const

/** Dwell clicks need the cursor to stay within this much of the screen width. */
const DWELL_STILL = 0.006
/** After a dwell click, the cursor must move this far before another can happen. */
const DWELL_REARM = 0.03

const FACE_OVAL = [
  10, 338, 297, 332, 284, 251, 389, 356, 454, 323, 361, 288, 397, 365, 379, 378, 400, 377, 152, 148, 176, 149, 150, 136,
  172, 58, 132, 93, 234, 127, 162, 21, 54, 103, 67, 109
]

/** Thresholds for an expression to count, from the 0–1 sensitivity setting. */
export function expressionThreshold(sensitivity: number): number {
  return 0.6 - 0.35 * Math.min(1, Math.max(0, sensitivity))
}

interface Expression {
  since: number | null
  armed: boolean
}

export class FaceController {
  private head: HeadMouseSettings | null
  private clicks: FaceClickSettings | null
  private options: FaceOptions
  private fYaw: OneEuroFilter
  private fPitch: OneEuroFilter
  private motion: RelativeMotion

  private faceVisible = false
  private speaking = false
  private frozenUntil = 0
  private mouth: Expression = { since: null, armed: true }
  private brows: Expression = { since: null, armed: true }
  private lastMouth = 0
  private lastBrows = 0
  private anchor: Point | null = null
  private outline: Array<[number, number]> | null = null

  // Dwell click state.
  private dwellStill = 0
  private dwellStart: number | null = null
  /** Needs movement first, so starting up with a still head doesn't click. */
  private dwellArmed = false
  private sinceDwell = 0

  constructor(head: HeadMouseSettings | null, clicks: FaceClickSettings | null, options: FaceOptions) {
    this.head = head
    this.clicks = clicks
    this.options = options
    const params = smoothingToParams(head?.smoothing ?? 0.5, HEAD_BETA)
    this.fYaw = new OneEuroFilter({ ...params })
    this.fPitch = new OneEuroFilter({ ...params })
    this.motion = new RelativeMotion(HEAD_PROFILE, speedMultiplier(head?.speed ?? 0.5))
  }

  configure(head: HeadMouseSettings | null, clicks: FaceClickSettings | null, options: FaceOptions): void {
    this.head = head
    this.clicks = clicks
    this.options = options
    const params = smoothingToParams(head?.smoothing ?? 0.5, HEAD_BETA)
    this.fYaw.params = { ...params }
    this.fPitch.params = { ...params }
    this.motion.multiplier = speedMultiplier(head?.speed ?? 0.5)
  }

  /** While the person is talking, an open mouth is speech, not a click. */
  setSpeaking(speaking: boolean): void {
    this.speaking = speaking
    if (speaking) this.mouth.since = null
  }

  status(): { faceVisible: boolean } {
    return { faceVisible: this.faceVisible }
  }

  reset(): PointerCommand[] {
    this.faceVisible = false
    this.fYaw.reset()
    this.fPitch.reset()
    this.motion.reset()
    this.mouth = { since: null, armed: true }
    this.brows = { since: null, armed: true }
    this.anchor = null
    this.outline = null
    this.dwellStart = null
    this.dwellStill = 0
    this.dwellArmed = false
    this.sinceDwell = 0
    return []
  }

  preview(): NonNullable<PreviewFrame['face']> {
    return {
      outline: this.outline,
      anchor: this.anchor ? [this.anchor.x, this.anchor.y] : null,
      mouth: this.lastMouth,
      brows: this.lastBrows,
      threshold: expressionThreshold(this.clicks?.sensitivity ?? 0.5)
    }
  }

  update(face: DetectedFace | null, nowMs: number): PointerCommand[] {
    if (!face) return this.faceVisible ? this.reset() : []
    this.faceVisible = true
    const out: PointerCommand[] = []
    const t = nowMs / 1000

    const m = (i: number): Point => {
      const p = face.landmarks[i] ?? { x: 0.5, y: 0.5 }
      return { x: 1 - p.x, y: p.y }
    }
    const nose = m(LM.noseTip)
    const a = m(LM.cheekA)
    const b = m(LM.cheekB)
    const top = m(LM.forehead)
    const bottom = m(LM.chin)
    const width = Math.max(1e-4, Math.abs(b.x - a.x))
    const height = Math.max(1e-4, Math.abs(bottom.y - top.y))
    const yaw = ((nose.x - (a.x + b.x) / 2) / width) * YAW_DEG
    const pitch = ((nose.y - (top.y + bottom.y) / 2) / height) * PITCH_DEG
    this.anchor = nose
    this.outline = FACE_OVAL.map((i) => {
      const p = m(i)
      return [p.x, p.y]
    })

    // Expressions first: they decide whether the cursor may move this frame.
    const threshold = expressionThreshold(this.clicks?.sensitivity ?? 0.5)
    const bs = face.blendshapes
    const mouthScore = bs['jawOpen'] ?? 0
    const browScore = Math.max(bs['browInnerUp'] ?? 0, ((bs['browOuterUpLeft'] ?? 0) + (bs['browOuterUpRight'] ?? 0)) / 2)
    this.lastMouth = mouthScore
    this.lastBrows = browScore
    let expressing = false
    if (this.clicks) {
      const c = this.clicks
      const mouthAction = this.speaking ? 'none' : c.mouthOpen
      if (this.track(this.mouth, mouthScore, threshold, nowMs, mouthAction !== 'none')) {
        out.push({ type: 'click', button: 'left', count: mouthAction === 'doubleClick' ? 2 : 1 })
        this.frozenUntil = nowMs + FACE_TIMING.settleMs
      }
      if (this.track(this.brows, browScore, threshold, nowMs, c.eyebrowsRaise !== 'none')) {
        out.push({ type: 'click', button: c.eyebrowsRaise === 'click' ? 'left' : 'right', count: 1 })
        this.frozenUntil = nowMs + FACE_TIMING.settleMs
      }
      // Pulling a face moves the nose a little; hold the cursor still while it happens.
      expressing =
        (mouthAction !== 'none' && mouthScore > threshold * 0.5) ||
        (c.eyebrowsRaise !== 'none' && browScore > threshold * 0.5)
    }

    if (!this.head) return out

    const fy = this.fYaw.filter(yaw, t)
    const fp = this.fPitch.filter(pitch, t)
    const [dx, dy] = this.motion.step(fy, fp, t)
    const still = expressing || nowMs < this.frozenUntil
    if (!still && (dx !== 0 || dy !== 0)) out.push({ type: 'moveBy', dx, dy: dy * this.options.screenAspect })

    if (this.head.dwellClick) this.dwell(still ? 0 : Math.hypot(dx, dy), nowMs, out)
    return out
  }

  /** Returns true on the frame an expression should click. */
  private track(e: Expression, score: number, threshold: number, nowMs: number, enabled: boolean): boolean {
    if (!enabled) {
      e.since = null
      return false
    }
    if (score >= threshold) {
      e.since ??= nowMs
      if (e.armed && nowMs - e.since >= FACE_TIMING.holdMs) {
        e.armed = false
        return true
      }
    } else if (score < threshold * 0.6) {
      // Relax the face fully before the next click.
      e.since = null
      e.armed = true
    }
    return false
  }

  /**
   * One click each time the cursor comes to rest after moving. Resting again without moving
   * first never clicks twice, so reading a page doesn't rain clicks.
   */
  private dwell(moved: number, nowMs: number, out: PointerCommand[]): void {
    this.sinceDwell += moved
    if (!this.dwellArmed && this.sinceDwell >= DWELL_REARM) {
      this.dwellArmed = true
      this.dwellStart = nowMs
      this.dwellStill = 0
    }
    this.dwellStill += moved
    if (this.dwellStart === null || this.dwellStill > DWELL_STILL) {
      this.dwellStart = nowMs
      this.dwellStill = 0
    }
    if (this.dwellArmed && nowMs - this.dwellStart >= this.head!.dwellMs) {
      out.push({ type: 'click', button: 'left', count: 1 })
      this.dwellArmed = false
      this.sinceDwell = 0
      this.frozenUntil = nowMs + FACE_TIMING.settleMs
    }
  }

  /** 0–1 progress toward a dwell click, for on-screen feedback. */
  dwellProgress(nowMs: number): number {
    if (!this.head?.dwellClick || !this.dwellArmed || this.dwellStart === null) return 0
    return Math.min(1, (nowMs - this.dwellStart) / this.head.dwellMs)
  }
}
