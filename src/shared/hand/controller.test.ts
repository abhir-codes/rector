import { describe, expect, it } from 'vitest'
import type { PointerCommand } from '../ipc'
import { DEFAULT_SETTINGS, type HandMouseSettings } from '../settings'
import { type DetectedHand, HandController, TIMING, sideFromMediaPipeLabel } from './controller'
import { readPose } from './pose'

type Shape = 'open' | 'pinch' | 'middlePinch' | 'fist' | 'two'

// Offsets from the wrist for a right hand facing the camera (image coordinates, y down).
const OPEN: Array<[number, number]> = [
  [0, 0],
  [-0.08, -0.05], [-0.14, -0.1], [-0.18, -0.16], [-0.21, -0.22], // thumb 1–4
  [-0.06, -0.2], [-0.07, -0.3], [-0.075, -0.36], [-0.08, -0.42], // index 5–8
  [0, -0.21], [0, -0.32], [0, -0.39], [0, -0.45], // middle 9–12
  [0.05, -0.2], [0.06, -0.3], [0.065, -0.36], [0.07, -0.41], // ring 13–16
  [0.1, -0.17], [0.12, -0.25], [0.13, -0.3], [0.14, -0.34] // pinky 17–20
]

function fold(p: Array<[number, number]>, mcp: number): void {
  const [bx, by] = p[mcp] as [number, number]
  p[mcp + 1] = [bx, by - 0.07]
  p[mcp + 2] = [bx + 0.01, by - 0.01]
  p[mcp + 3] = [bx + 0.01, by + 0.05]
}

function hand(shape: Shape, wristX = 0.5, wristY = 0.75, side: 'left' | 'right' = 'right'): DetectedHand {
  const p = OPEN.map(([x, y]) => [x, y] as [number, number])
  if (shape === 'pinch') p[4] = [(p[8] as [number, number])[0] + 0.01, (p[8] as [number, number])[1] + 0.01]
  if (shape === 'middlePinch') p[4] = [(p[12] as [number, number])[0] + 0.01, (p[12] as [number, number])[1] + 0.01]
  if (shape === 'fist') {
    for (const mcp of [5, 9, 13, 17]) fold(p, mcp)
    p[4] = [0.02, -0.1]
  }
  if (shape === 'two') {
    fold(p, 13)
    fold(p, 17)
    p[4] = [0.03, -0.1]
  }
  return { side, landmarks: p.map(([x, y]) => ({ x: wristX + x, y: wristY + y })) }
}

const opts = { frameAspect: 4 / 3, screenAspect: 16 / 9 }

/** Point style unless asked otherwise: most gesture tests read absolute positions. */
function make(overrides: Partial<HandMouseSettings> = {}): HandController {
  return new HandController(
    { ...DEFAULT_SETTINGS.handMouse, movement: 'absolute', area: 0.5, center: { x: 0.5, y: 0.45 }, ...overrides },
    opts
  )
}

/** Move an open hand's wrist from one x to another over `ms`, then hold still for 400 ms. */
function sweep(c: HandController, fromX: number, toX: number, startMs: number, ms: number): PointerCommand[] {
  const out: PointerCommand[] = []
  let t = startMs
  for (; t < startMs + ms; t += 33) out.push(...c.update([hand('open', fromX + ((toX - fromX) * (t - startMs)) / ms)], t))
  for (const end = t + 400; t < end; t += 33) out.push(...c.update([hand('open', toX)], t))
  return out
}

const sumDx = (cmds: PointerCommand[]): number => ofType(cmds, 'moveBy').reduce((s, m) => s + m.dx, 0)

/** Feed the same pose for `ms` milliseconds at 30 fps, collecting every command. */
function hold(c: HandController, h: DetectedHand | null, startMs: number, ms: number): [PointerCommand[], number] {
  const out: PointerCommand[] = []
  let t = startMs
  for (; t < startMs + ms; t += 33) out.push(...c.update(h ? [h] : [], t))
  return [out, t]
}

const ofType = <T extends PointerCommand['type']>(cmds: PointerCommand[], type: T) =>
  cmds.filter((c): c is Extract<PointerCommand, { type: T }> => c.type === type)

describe('readPose', () => {
  it('recognises each test shape', () => {
    const mirror = (h: DetectedHand) => h.landmarks.map((p) => ({ x: 1 - p.x, y: p.y }))
    expect(readPose(mirror(hand('open'))).isOpen).toBe(true)
    expect(readPose(mirror(hand('fist'))).isFist).toBe(true)
    expect(readPose(mirror(hand('two'))).isTwoFingers).toBe(true)
    expect(readPose(mirror(hand('pinch'))).indexPinch).toBeLessThan(0.22)
    expect(readPose(mirror(hand('middlePinch'))).middlePinch).toBeLessThan(0.22)
  })
})

describe('HandController', () => {
  it('moves the cursor and settles on a steady hand', () => {
    const c = make({ center: { x: 0.5, y: 0.45 } })
    const [cmds] = hold(c, hand('open'), 0, 1500)
    const moves = ofType(cmds, 'move')
    expect(moves.length).toBeGreaterThan(0)
    const last = moves.at(-1)!
    expect(last.x).toBeGreaterThan(0)
    expect(last.x).toBeLessThan(1)
    // Steady hand: the last few frames should send no new moves.
    const [tail] = hold(c, hand('open'), 1500, 300)
    expect(ofType(tail, 'move')).toHaveLength(0)
  })

  it('moving the hand right moves the cursor right (mirrored camera)', () => {
    const c = make()
    hold(c, hand('open', 0.5), 0, 1000)
    // In the raw camera image the person's rightward move goes left.
    const [cmds] = hold(c, hand('open', 0.4), 1000, 1000)
    const before = 0.5
    expect(ofType(cmds, 'move').at(-1)!.x).toBeGreaterThan(before)
  })

  it('a quick pinch clicks once and does not move the cursor', () => {
    const c = make()
    let [, t] = hold(c, hand('open'), 0, 600)
    const [during] = hold(c, hand('pinch'), t, 150)
    t += 150
    const [after] = hold(c, hand('open'), t, 100)
    const all = [...during, ...after]
    expect(ofType(all, 'click')).toEqual([{ type: 'click', button: 'left', count: 1 }])
    expect(ofType(during, 'move')).toHaveLength(0)
  })

  it('a held pinch drags and releases', () => {
    const c = make()
    let [, t] = hold(c, hand('open'), 0, 600)
    const [press] = hold(c, hand('pinch'), t, TIMING.holdMs + 100)
    t += TIMING.holdMs + 100
    expect(ofType(press, 'button')).toEqual([{ type: 'button', button: 'left', action: 'down' }])
    const [drag] = hold(c, hand('pinch', 0.4), t, 400)
    t += 400
    expect(ofType(drag, 'move').length).toBeGreaterThan(0)
    const [release] = hold(c, hand('open', 0.4), t, 100)
    expect(ofType(release, 'button')).toEqual([{ type: 'button', button: 'left', action: 'up' }])
    expect(ofType([...press, ...drag, ...release], 'click')).toHaveLength(0)
  })

  it('releases a drag if the hand leaves the camera', () => {
    const c = make()
    let [, t] = hold(c, hand('open'), 0, 600)
    ;[, t] = hold(c, hand('pinch'), t, TIMING.holdMs + 100)
    const [gone] = hold(c, null, t, 100)
    expect(ofType(gone, 'button')).toEqual([{ type: 'button', button: 'left', action: 'up' }])
  })

  it('a middle-finger pinch right-clicks', () => {
    const c = make()
    let [, t] = hold(c, hand('open'), 0, 600)
    const [a] = hold(c, hand('middlePinch'), t, 150)
    t += 150
    const [b] = hold(c, hand('open'), t, 100)
    expect(ofType([...a, ...b], 'click')).toEqual([{ type: 'click', button: 'right', count: 1 }])
  })

  it('two fingers moving up scrolls up', () => {
    const c = make()
    let [, t] = hold(c, hand('open'), 0, 600)
    ;[, t] = hold(c, hand('two', 0.5, 0.75), t, 100)
    const [cmds] = hold(c, hand('two', 0.5, 0.65), t, 200)
    const total = ofType(cmds, 'scroll').reduce((s, c) => s + c.notches, 0)
    expect(total).toBeGreaterThan(1)
  })

  it('a held fist pauses, a held open hand resumes', () => {
    const c = make()
    let [, t] = hold(c, hand('open'), 0, 600)
    ;[, t] = hold(c, hand('fist'), t, TIMING.poseHoldMs + 100)
    expect(c.status().paused).toBe(true)
    // Paused: pinching does nothing.
    const [paused] = hold(c, hand('pinch'), t, 300)
    t += 300
    expect(paused).toEqual([])
    ;[, t] = hold(c, hand('open'), t, TIMING.poseHoldMs + 100)
    expect(c.status().paused).toBe(false)
  })

  it('follows a lone hand even when MediaPipe labels it the other side', () => {
    const c = make({ hand: 'right' })
    const [cmds] = hold(c, hand('open', 0.5, 0.75, 'left'), 0, 500)
    expect(ofType(cmds, 'move').length).toBeGreaterThan(0)
    expect(c.status().handVisible).toBe(true)
  })

  it('follows the chosen side when both hands are in view', () => {
    const right = hand('open', 0.35, 0.75, 'right')
    const left = hand('open', 0.65, 0.75, 'left')
    const alone = make({ hand: 'right' })
    const both = make({ hand: 'right' })
    let t = 0
    let aloneMoves: PointerCommand[] = []
    let bothMoves: PointerCommand[] = []
    for (; t < 500; t += 33) {
      aloneMoves = [...aloneMoves, ...alone.update([right], t)]
      bothMoves = [...bothMoves, ...both.update([left, right], t)]
    }
    expect(bothMoves).toEqual(aloneMoves)
  })

  it('does nothing for gestures set to none', () => {
    const c = make({ gestures: { ...DEFAULT_SETTINGS.handMouse.gestures, pinchIndex: 'none', pinchHold: 'none' } })
    let [, t] = hold(c, hand('open'), 0, 600)
    const [a] = hold(c, hand('pinch'), t, 600)
    t += 600
    const [b] = hold(c, hand('open'), t, 100)
    expect(ofType([...a, ...b], 'click')).toHaveLength(0)
    expect(ofType([...a, ...b], 'button')).toHaveLength(0)
  })
})

describe('HandController, trackpad style', () => {
  const relative = { movement: 'relative' as const }

  it('a steady hand leaves the cursor alone', () => {
    const c = make(relative)
    const [cmds] = hold(c, hand('open'), 0, 1500)
    expect(ofType(cmds, 'moveBy')).toHaveLength(0)
    expect(ofType(cmds, 'move')).toHaveLength(0)
  })

  it('moving the hand right moves the cursor right, and quick moves go further', () => {
    const slow = sumDx(sweep(make(relative), 0.5, 0.42, 0, 1200))
    const fast = sumDx(sweep(make(relative), 0.5, 0.42, 0, 150))
    expect(slow).toBeGreaterThan(0)
    expect(fast).toBeGreaterThan(slow * 1.5)
  })

  it('ignores tracking jitter', () => {
    const c = make(relative)
    const out: PointerCommand[] = []
    for (let t = 0; t < 2000; t += 33) out.push(...c.update([hand('open', t % 66 === 0 ? 0.5 : 0.5008)], t))
    const travel = ofType(out, 'moveBy').reduce((s, m) => s + Math.abs(m.dx), 0)
    expect(travel).toBeLessThan(0.002)
  })

  it('a faster Speed setting moves further for the same hand movement', () => {
    const slow = sumDx(sweep(make({ ...relative, speed: 0.2 }), 0.5, 0.45, 0, 400))
    const fast = sumDx(sweep(make({ ...relative, speed: 0.8 }), 0.5, 0.45, 0, 400))
    expect(fast).toBeGreaterThan(slow * 1.5)
  })

  it('a quick pinch clicks without nudging the cursor', () => {
    const c = make(relative)
    let [, t] = hold(c, hand('open'), 0, 600)
    const [during] = hold(c, hand('pinch'), t, 150)
    t += 150
    const [after] = hold(c, hand('open'), t, 100)
    expect(ofType([...during, ...after], 'click')).toEqual([{ type: 'click', button: 'left', count: 1 }])
    expect(ofType(during, 'moveBy')).toHaveLength(0)
  })
})

describe('sideFromMediaPipeLabel', () => {
  it('uses the label as the person’s own hand', () => {
    expect(sideFromMediaPipeLabel('Left')).toBe('left')
    expect(sideFromMediaPipeLabel('Right')).toBe('right')
  })
})
