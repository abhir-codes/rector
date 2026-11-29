// Reads a hand pose from MediaPipe's 21 landmarks.
// Landmark indices: https://ai.google.dev/edge/mediapipe/solutions/vision/hand_landmarker
//   0 wrist · 4 thumb tip · 5/9/13/17 finger bases · 6/10/14/18 middle joints · 8/12/16/20 fingertips

export interface Point {
  x: number
  y: number
}

export const WRIST = 0
export const THUMB_TIP = 4
export const INDEX_MCP = 5
export const INDEX_PIP = 6
export const INDEX_TIP = 8
export const MIDDLE_MCP = 9
export const MIDDLE_PIP = 10
export const MIDDLE_TIP = 12
export const RING_PIP = 14
export const RING_TIP = 16
export const PINKY_PIP = 18
export const PINKY_TIP = 20

/** Pinch thresholds, as a fraction of hand size, with hysteresis so clicks don't flicker. */
export const PINCH_ENTER = 0.22
export const PINCH_EXIT = 0.32
/** A finger counts as straight when its tip is this much further from the wrist than its middle joint. */
const EXTENDED_RATIO = 1.1

export const dist = (a: Point, b: Point): number => Math.hypot(a.x - b.x, a.y - b.y)

export interface Pose {
  /** Wrist to middle-finger base. Used to make every distance independent of how close the hand is. */
  size: number
  indexPinch: number
  middlePinch: number
  extended: { index: boolean; middle: boolean; ring: boolean; pinky: boolean }
  isFist: boolean
  isOpen: boolean
  isTwoFingers: boolean
}

function at(points: readonly Point[], i: number): Point {
  const p = points[i]
  if (!p) throw new Error(`Missing landmark ${i}`)
  return p
}

export function readPose(points: readonly Point[]): Pose {
  const wrist = at(points, WRIST)
  const size = Math.max(1e-6, dist(wrist, at(points, MIDDLE_MCP)))
  const straight = (tip: number, pip: number): boolean =>
    dist(at(points, tip), wrist) > dist(at(points, pip), wrist) * EXTENDED_RATIO

  const extended = {
    index: straight(INDEX_TIP, INDEX_PIP),
    middle: straight(MIDDLE_TIP, MIDDLE_PIP),
    ring: straight(RING_TIP, RING_PIP),
    pinky: straight(PINKY_TIP, PINKY_PIP)
  }
  const indexPinch = dist(at(points, THUMB_TIP), at(points, INDEX_TIP)) / size
  const middlePinch = dist(at(points, THUMB_TIP), at(points, MIDDLE_TIP)) / size
  const count = Number(extended.index) + Number(extended.middle) + Number(extended.ring) + Number(extended.pinky)

  return {
    size,
    indexPinch,
    middlePinch,
    extended,
    isFist: count === 0,
    isOpen: count === 4 && indexPinch > PINCH_EXIT,
    isTwoFingers:
      extended.index && extended.middle && !extended.ring && !extended.pinky && indexPinch > PINCH_EXIT && middlePinch > PINCH_EXIT
  }
}
