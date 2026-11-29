// Turns a stream of hand landmarks into mouse actions.
// Pure and deterministic: give it frames and timestamps, get back pointer commands.
//
//   pointing  ──pinch──▶ pressing ──release <hold──▶ click
//                            └──held ≥ hold──▶ dragging ──release──▶ button up
//   two fingers up ─▶ scrolling       fist held ─▶ paused ─▶ open hand held ─▶ pointing
//
// The cursor follows the knuckles (index and middle finger bases), not a fingertip:
// they shake far less, and they barely move when you pinch, so clicks land where you aimed.

import type { PointerCommand, PreviewFrame, Rect } from '../ipc'
import { HAND_PROFILE, RelativeMotion, speedMultiplier } from '../pointer/ballistics'
import { HAND_BETA, OneEuroFilter, smoothingToParams } from '../pointer/one-euro'
import type { Hand, HandMouseSettings } from '../settings'
import { INDEX_MCP, INDEX_TIP, MIDDLE_MCP, MIDDLE_TIP, PINCH_ENTER, PINCH_EXIT, type Point, readPose } from './pose'

export interface DetectedHand {
  /** 21 landmarks in raw (un-mirrored) camera coordinates, 0–1. */
  landmarks: readonly Point[]
  /** The person's hand according to MediaPipe. Not always right; see pickHand. */
  side: 'left' | 'right'
}

export interface ControllerOptions {
  /** Camera frame width / height. */
  frameAspect: number
  /** Screen width / height. */
  screenAspect: number
}

export const TIMING = {
  /** Pinch held this long becomes a drag instead of a click. */
  holdMs: 400,
  /** Cursor stays still after a click so a second pinch can double-click. */
  settleMs: 250,
  /** Fist or open hand must be held this long to pause or resume. */
  poseHoldMs: 1000
} as const

/** Scroll notches for moving two fingers the full height of the camera frame. */
const SCROLL_NOTCHES_PER_FRAME = 36
/** Point style: full-height movement across the box scrolls this many notches. */
const SCROLL_NOTCHES_PER_BOX = 18
const MIN_MOVE = 0.0004
/** Hold the cursor still once the thumb is this close to a pinch (between enter and exit). */
const PINCH_NEAR = (PINCH_ENTER + PINCH_EXIT) / 2

type Mode = 'pointing' | 'pressing' | 'dragging' | 'middle' | 'scrolling'

export interface ControllerStatus {
  handVisible: boolean
  paused: boolean
  mode: Mode
}

export class HandController {
  private settings: HandMouseSettings
  private options: ControllerOptions
  private fx: OneEuroFilter
  private fy: OneEuroFilter
  private motion: RelativeMotion

  private mode: Mode = 'pointing'
  private paused = false
  private handVisible = false
  private lastSent: [number, number] | null = null
  private pressStart = 0
  private frozenUntil = 0
  private scrollAnchor: number | null = null
  private fistSince: number | null = null
  private openSince: number | null = null
  /** Smoothed tracked point, mirrored camera coordinates. */
  private anchor: Point | null = null
  private lastPoints: Array<[number, number]> | null = null

  constructor(settings: HandMouseSettings, options: ControllerOptions) {
    this.settings = settings
    this.options = options
    const params = smoothingToParams(settings.smoothing, HAND_BETA)
    this.fx = new OneEuroFilter({ ...params })
    this.fy = new OneEuroFilter({ ...params })
    this.motion = new RelativeMotion(HAND_PROFILE, speedMultiplier(settings.speed))
  }

  configure(settings: HandMouseSettings, options: ControllerOptions): void {
    if (settings.movement !== this.settings.movement) this.motion.reset()
    this.settings = settings
    this.options = options
    const params = smoothingToParams(settings.smoothing, HAND_BETA)
    this.fx.params = { ...params }
    this.fy.params = { ...params }
    this.motion.multiplier = speedMultiplier(settings.speed)
  }

  status(): ControllerStatus {
    return { handVisible: this.handVisible, paused: this.paused, mode: this.mode }
  }

  /** Releases anything held down. Call when tracking stops. */
  reset(): PointerCommand[] {
    const out: PointerCommand[] = []
    if (this.mode === 'dragging') out.push({ type: 'button', button: 'left', action: 'up' })
    this.mode = 'pointing'
    this.handVisible = false
    this.scrollAnchor = null
    this.fistSince = null
    this.openSince = null
    this.fx.reset()
    this.fy.reset()
    this.motion.reset()
    this.anchor = null
    this.lastPoints = null
    return out
  }

  /** Point style: the active box in mirrored camera coordinates. */
  activeArea(): Rect {
    const w = this.settings.area
    const h = Math.min(1, (w * this.options.frameAspect) / this.options.screenAspect)
    // Keep the whole box inside the camera frame, or the screen edges become unreachable.
    const x = Math.min(1 - w, Math.max(0, this.settings.center.x - w / 2))
    const y = Math.min(1 - h, Math.max(0, this.settings.center.y - h / 2))
    return { x, y, w, h }
  }

  /** Centre the active box on where the hand is now. Returns the new centre, or null if no hand. */
  recenter(): { x: number; y: number } | null {
    if (!this.anchor) return null
    return { x: clamp01(this.anchor.x), y: clamp01(this.anchor.y) }
  }

  preview(): NonNullable<PreviewFrame['hand']> {
    return {
      points: this.lastPoints,
      anchor: this.anchor ? [this.anchor.x, this.anchor.y] : null,
      area: this.settings.movement === 'absolute' ? this.activeArea() : null
    }
  }

  /**
   * Process one camera frame.
   * @param hands every hand MediaPipe found in this frame
   * @param nowMs monotonic time in milliseconds
   */
  update(hands: readonly DetectedHand[], nowMs: number): PointerCommand[] {
    const hand = pickHand(hands, this.settings.hand, this.anchor)
    if (!hand) return this.handVisible ? this.reset() : []
    this.handVisible = true

    const mirrored = hand.landmarks.map((p) => ({ x: 1 - p.x, y: p.y }))
    this.lastPoints = mirrored.map((p) => [p.x, p.y])
    const pose = readPose(mirrored)
    const out: PointerCommand[] = []

    // Smooth the tracked point every frame, even when it isn't used, so nothing jumps later.
    const raw = knuckles(mirrored)
    const t = nowMs / 1000
    this.anchor = { x: this.fx.filter(raw.x, t), y: this.fy.filter(raw.y, t) }
    const relative = this.settings.movement === 'relative'
    // Same units on both axes (frame widths) so diagonal movement isn't skewed.
    const [rdx, rdy] = this.motion.step(this.anchor.x, this.anchor.y / this.options.frameAspect, t)

    // Pause and resume with a held fist / open hand.
    if (this.settings.gestures.fist === 'pause') {
      this.fistSince = pose.isFist ? (this.fistSince ?? nowMs) : null
      this.openSince = pose.isOpen ? (this.openSince ?? nowMs) : null
      if (!this.paused && this.fistSince !== null && nowMs - this.fistSince >= TIMING.poseHoldMs) {
        out.push(...this.reset())
        this.handVisible = true
        this.paused = true
        this.fistSince = null
        return out
      }
      if (this.paused && this.openSince !== null && nowMs - this.openSince >= TIMING.poseHoldMs) {
        this.paused = false
        this.openSince = null
      }
    } else if (this.paused) {
      this.paused = false
    }
    if (this.paused) return out
    // A fist on its way to pausing shouldn't click or move anything.
    if (pose.isFist) return out

    const g = this.settings.gestures
    const move = (): void => {
      if (relative) this.moveBy(rdx, rdy, out)
      else this.moveToAnchor(out)
    }

    switch (this.mode) {
      case 'pointing': {
        if (pose.indexPinch < PINCH_ENTER && (g.pinchIndex !== 'none' || g.pinchHold === 'drag')) {
          this.mode = 'pressing'
          this.pressStart = nowMs
          break
        }
        if (pose.middlePinch < PINCH_ENTER && g.pinchMiddle !== 'none') {
          this.mode = 'middle'
          break
        }
        if (pose.isTwoFingers && g.twoFingers === 'scroll') {
          this.mode = 'scrolling'
          this.scrollAnchor = midY(mirrored)
          break
        }
        // Hold still while fingers close in on a pinch so the click lands where you aimed.
        const aboutToPinch = pose.indexPinch < PINCH_NEAR || pose.middlePinch < PINCH_NEAR
        if (!aboutToPinch && nowMs >= this.frozenUntil) move()
        break
      }
      case 'pressing': {
        if (pose.indexPinch > PINCH_EXIT) {
          if (g.pinchIndex !== 'none') {
            out.push({ type: 'click', button: 'left', count: g.pinchIndex === 'doubleClick' ? 2 : 1 })
          }
          this.mode = 'pointing'
          this.frozenUntil = nowMs + TIMING.settleMs
        } else if (g.pinchHold === 'drag' && nowMs - this.pressStart >= TIMING.holdMs) {
          out.push({ type: 'button', button: 'left', action: 'down' })
          this.mode = 'dragging'
        }
        break
      }
      case 'dragging': {
        if (pose.indexPinch > PINCH_EXIT) {
          out.push({ type: 'button', button: 'left', action: 'up' })
          this.mode = 'pointing'
          this.frozenUntil = nowMs + TIMING.settleMs
        } else {
          move()
        }
        break
      }
      case 'middle': {
        if (pose.middlePinch > PINCH_EXIT) {
          out.push({ type: 'click', button: g.pinchMiddle === 'click' ? 'left' : 'right', count: 1 })
          this.mode = 'pointing'
          this.frozenUntil = nowMs + TIMING.settleMs
        }
        break
      }
      case 'scrolling': {
        if (!pose.isTwoFingers) {
          this.mode = 'pointing'
          this.scrollAnchor = null
          this.frozenUntil = nowMs + TIMING.settleMs
          break
        }
        const y = midY(mirrored)
        if (this.scrollAnchor !== null) {
          const perUnit = relative
            ? SCROLL_NOTCHES_PER_FRAME * speedMultiplier(this.settings.speed)
            : SCROLL_NOTCHES_PER_BOX / this.activeArea().h
          const notches = (this.scrollAnchor - y) * perUnit
          if (Math.abs(notches) >= 0.05) {
            out.push({ type: 'scroll', notches: round2(notches) })
            this.scrollAnchor = y
          }
        }
        break
      }
    }
    return out
  }

  private moveToAnchor(out: PointerCommand[]): void {
    if (!this.anchor) return
    const area = this.activeArea()
    const u = clamp01((this.anchor.x - area.x) / area.w)
    const v = clamp01((this.anchor.y - area.y) / area.h)
    const last = this.lastSent
    if (last && Math.abs(last[0] - u) < MIN_MOVE && Math.abs(last[1] - v) < MIN_MOVE) return
    this.lastSent = [u, v]
    out.push({ type: 'move', x: u, y: v })
  }

  /** @param dx,dy screen widths */
  private moveBy(dx: number, dy: number, out: PointerCommand[]): void {
    if (dx === 0 && dy === 0) return
    // Screen heights for the vertical axis.
    out.push({ type: 'moveBy', dx, dy: dy * this.options.screenAspect })
  }
}

/** Midpoint of the index and middle finger bases: steady, and still when you pinch. */
function knuckles(points: readonly Point[]): Point {
  const a = points[INDEX_MCP] as Point
  const b = points[MIDDLE_MCP] as Point
  return { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 }
}

/**
 * Which hand to follow. MediaPipe's left/right labels are unreliable, so a lone hand is always
 * followed. The chosen side only decides between two hands in view; if the labels don't settle
 * it, the hand nearest the last one wins.
 */
function pickHand(hands: readonly DetectedHand[], wanted: Hand, last: Point | null): DetectedHand | null {
  if (hands.length <= 1) return hands[0] ?? null
  const matching = wanted === 'either' ? hands : hands.filter((h) => h.side === wanted)
  const pool = matching.length > 0 ? matching : hands
  if (pool.length === 1 || !last) return pool[0] ?? null
  const distance = (h: DetectedHand): number => {
    const k = knuckles(h.landmarks)
    return Math.hypot(1 - k.x - last.x, k.y - last.y) // `last` is mirrored
  }
  return pool.reduce((best, h) => (distance(h) < distance(best) ? h : best))
}

function midY(points: readonly Point[]): number {
  return ((points[INDEX_TIP] as Point).y + (points[MIDDLE_TIP] as Point).y) / 2
}

const clamp01 = (v: number): number => Math.min(1, Math.max(0, v))
const round2 = (v: number): number => Math.round(v * 100) / 100

/**
 * The person's hand from MediaPipe's label. Older MediaPipe docs say labels assume a mirrored
 * selfie image, but tested on a real webcam (unmirrored frames, tasks-vision 1.2), a right hand
 * is labelled "Right". Labels still misfire sometimes, so they only break ties (see pickHand).
 */
export function sideFromMediaPipeLabel(label: string): 'left' | 'right' {
  return label.toLowerCase() === 'left' ? 'left' : 'right'
}
