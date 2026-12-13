import { describe, expect, it } from 'vitest'
import type { PreviewFrame } from '@shared/ipc'
import { drawOutline, fitFrame, inView } from './preview-draw'

/** Records the drawing calls a canvas would get. */
function recorder() {
  const calls: string[] = []
  const ctx = new Proxy({} as Record<string, unknown>, {
    get: (target, key: string) => (key in target ? target[key] : (...args: unknown[]) => calls.push(`${key}(${args.map((a) => (typeof a === 'number' ? Math.round(a) : a)).join(',')})`)),
    set: (target, key: string, value) => {
      target[key] = value
      return true
    }
  })
  return { ctx: ctx as unknown as CanvasRenderingContext2D, calls }
}

const hand: PreviewFrame = {
  aspect: 4 / 3,
  hand: { points: Array.from({ length: 21 }, (_, i) => [0.5 + i / 100, 0.5] as [number, number]), anchor: [0.5, 0.5], area: null },
  face: null
}

describe('preview drawing', () => {
  it('fits the camera frame without stretching it', () => {
    expect(fitFrame(256, 192, 16 / 9)).toEqual({ x: 0, y: 24, w: 256, h: 144 })
    expect(fitFrame(400, 300, 4 / 3)).toEqual({ x: 0, y: 0, w: 400, h: 300 })
  })

  it('draws the hand’s bones and the point Rector follows, where the camera saw them', () => {
    const { ctx, calls } = recorder()
    expect(inView(hand, 'hand')).toBe(true)
    drawOutline(ctx, hand, 'hand', { x: 0, y: 0, w: 400, h: 300 }, { accent: '#0A84FF' })
    expect(calls.filter((c) => c.startsWith('lineTo')).length).toBe(21)
    // The anchor at the middle of the frame is drawn in the middle of the view.
    expect(calls).toContain('arc(200,150,4,0,6)')
  })

  it('draws nothing for the face when only a hand was seen', () => {
    const { ctx, calls } = recorder()
    expect(inView(hand, 'face')).toBe(false)
    drawOutline(ctx, hand, 'face', { x: 0, y: 0, w: 400, h: 300 }, { accent: '#0A84FF' })
    expect(calls).toEqual([])
  })
})
