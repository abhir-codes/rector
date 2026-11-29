import { describe, expect, it } from 'vitest'
import type { PointerCommand } from '../ipc'
import { DEFAULT_SETTINGS, type FaceClickSettings, type HeadMouseSettings } from '../settings'
import { type DetectedFace, FACE_TIMING, FaceController, LM } from './controller'

const opts = { frameAspect: 4 / 3, screenAspect: 16 / 9 }

/**
 * A synthetic face. `turn` and `nod` shift the nose tip inside the face (raw camera coordinates,
 * so turning to the person's right moves the nose left in the raw image).
 */
function face(turn = 0, nod = 0, blend: Record<string, number> = {}, shiftX = 0): DetectedFace {
  const landmarks = Array.from({ length: 478 }, () => ({ x: 0.5 + shiftX, y: 0.5 }))
  landmarks[LM.cheekA] = { x: 0.4 + shiftX, y: 0.5 }
  landmarks[LM.cheekB] = { x: 0.6 + shiftX, y: 0.5 }
  landmarks[LM.forehead] = { x: 0.5 + shiftX, y: 0.32 }
  landmarks[LM.chin] = { x: 0.5 + shiftX, y: 0.68 }
  landmarks[LM.noseTip] = { x: 0.5 + shiftX - turn, y: 0.52 + nod }
  return { landmarks, blendshapes: blend }
}

const head = (o: Partial<HeadMouseSettings> = {}): HeadMouseSettings => ({ ...DEFAULT_SETTINGS.headMouse, ...o })
const clicks = (o: Partial<FaceClickSettings> = {}): FaceClickSettings => ({ ...DEFAULT_SETTINGS.faceClicks, ...o })

function run(c: FaceController, frames: (t: number) => DetectedFace | null, startMs: number, ms: number): PointerCommand[] {
  const out: PointerCommand[] = []
  for (let t = startMs; t < startMs + ms; t += 33) out.push(...c.update(frames(t), t))
  return out
}

const of = <T extends PointerCommand['type']>(cmds: PointerCommand[], type: T) =>
  cmds.filter((c): c is Extract<PointerCommand, { type: T }> => c.type === type)
const sum = (cmds: PointerCommand[], k: 'dx' | 'dy'): number => of(cmds, 'moveBy').reduce((s, m) => s + m[k], 0)

describe('FaceController, head mouse', () => {
  it('a still head leaves the cursor alone', () => {
    const c = new FaceController(head(), null, opts)
    expect(of(run(c, () => face(), 0, 1500), 'moveBy')).toHaveLength(0)
  })

  it('turning right moves the cursor right, looking down moves it down', () => {
    const right = new FaceController(head(), null, opts)
    run(right, () => face(), 0, 300)
    const r = run(right, (t) => face(Math.min(0.03, ((t - 300) / 300) * 0.03)), 300, 900)
    expect(sum(r, 'dx')).toBeGreaterThan(0.02)

    const down = new FaceController(head(), null, opts)
    run(down, () => face(), 0, 300)
    const d = run(down, (t) => face(0, Math.min(0.03, ((t - 300) / 300) * 0.03)), 300, 900)
    expect(sum(d, 'dy')).toBeGreaterThan(0.02)
  })

  it('moving the whole body sideways without turning does not move the cursor', () => {
    const c = new FaceController(head(), null, opts)
    run(c, () => face(), 0, 300)
    const cmds = run(c, (t) => face(0, 0, {}, Math.min(0.1, ((t - 300) / 300) * 0.1)), 300, 900)
    expect(Math.abs(sum(cmds, 'dx'))).toBeLessThan(0.002)
  })
})

describe('FaceController, face clicks', () => {
  const open = { jawOpen: 0.8 }
  const brows = { browInnerUp: 0.8 }

  it('holding the mouth open clicks once', () => {
    const c = new FaceController(null, clicks(), opts)
    run(c, () => face(), 0, 300)
    const cmds = run(c, () => face(0, 0, open), 300, 1000)
    expect(of(cmds, 'click')).toEqual([{ type: 'click', button: 'left', count: 1 }])
  })

  it('a quick mouth movement (talking) does not click', () => {
    const c = new FaceController(null, clicks(), opts)
    const cmds = run(c, (t) => face(0, 0, Math.floor(t / 150) % 2 ? open : {}), 0, 1500)
    expect(of(cmds, 'click')).toHaveLength(0)
  })

  it('never clicks with the mouth while Rector hears speech', () => {
    const c = new FaceController(null, clicks(), opts)
    c.setSpeaking(true)
    expect(of(run(c, () => face(0, 0, open), 0, 1000), 'click')).toHaveLength(0)
  })

  it('raised eyebrows right-click, and need relaxing before clicking again', () => {
    const c = new FaceController(null, clicks(), opts)
    const first = run(c, () => face(0, 0, brows), 0, FACE_TIMING.holdMs + 500)
    expect(of(first, 'click')).toEqual([{ type: 'click', button: 'right', count: 1 }])
    const relaxed = run(c, () => face(), 1000, 300)
    const second = run(c, () => face(0, 0, brows), 1300, FACE_TIMING.holdMs + 100)
    expect(of([...relaxed, ...second], 'click')).toHaveLength(1)
  })

  it('higher sensitivity reacts to smaller expressions', () => {
    const small = { jawOpen: 0.35 }
    const low = new FaceController(null, clicks({ sensitivity: 0 }), opts)
    const high = new FaceController(null, clicks({ sensitivity: 1 }), opts)
    expect(of(run(low, () => face(0, 0, small), 0, 800), 'click')).toHaveLength(0)
    expect(of(run(high, () => face(0, 0, small), 0, 800), 'click')).toHaveLength(1)
  })

  it('the cursor holds still while an expression is made', () => {
    const c = new FaceController(head(), clicks(), opts)
    run(c, () => face(), 0, 300)
    const cmds = run(c, (t) => face(Math.min(0.03, ((t - 300) / 300) * 0.03), 0, open), 300, 600)
    expect(of(cmds, 'moveBy')).toHaveLength(0)
  })
})

describe('FaceController, dwell click', () => {
  it('clicks once after coming to rest, not again until it moves', () => {
    const c = new FaceController(head({ dwellClick: true, dwellMs: 800 }), null, opts)
    // Starting still never clicks.
    expect(of(run(c, () => face(), 0, 1500), 'click')).toHaveLength(0)
    // Move, then rest.
    const moved = run(c, (t) => face(Math.min(0.04, ((t - 1500) / 300) * 0.04)), 1500, 600)
    const rest = run(c, () => face(0.04), 2100, 2500)
    expect(of([...moved, ...rest], 'click')).toHaveLength(1)
  })

  it('does nothing when dwell clicking is off', () => {
    const c = new FaceController(head({ dwellClick: false }), null, opts)
    run(c, (t) => face(Math.min(0.04, (t / 300) * 0.04)), 0, 600)
    expect(of(run(c, () => face(0.04), 600, 2500), 'click')).toHaveLength(0)
  })
})
