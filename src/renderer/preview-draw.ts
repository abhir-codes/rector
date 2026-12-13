// Draws what Rector sees: the hand or face as lines, and the point Rector follows.
// Used by the settings window's preview and by the camera view.
import type { PreviewFrame } from '@shared/ipc'

const BONES: ReadonlyArray<readonly [number, number]> = [
  [0, 1], [1, 2], [2, 3], [3, 4],
  [0, 5], [5, 6], [6, 7], [7, 8],
  [5, 9], [9, 10], [10, 11], [11, 12],
  [9, 13], [13, 14], [14, 15], [15, 16],
  [13, 17], [17, 18], [18, 19], [19, 20],
  [0, 17]
]

export type PreviewSubject = 'hand' | 'face'

/** Where the camera frame sits inside the drawing area. */
export interface Fit {
  x: number
  y: number
  w: number
  h: number
}

/** Fit a camera frame of `aspect` inside width × height without stretching it. */
export function fitFrame(width: number, height: number, aspect: number): Fit {
  const a = aspect || 4 / 3
  const w = Math.min(width, height * a)
  const h = w / a
  return { x: (width - w) / 2, y: (height - h) / 2, w, h }
}

/** Whether the frame has a hand or face to draw. */
export function inView(f: PreviewFrame | null, subject: PreviewSubject): boolean {
  return subject === 'hand' ? !!f?.hand?.points : !!f?.face?.outline
}

export interface OutlineStyle {
  accent: string
  /** Line width multiplier, for bigger views. */
  scale?: number
  /** Face only: show how close the mouth and eyebrows are to a click. */
  meters?: boolean
}

export function drawOutline(ctx: CanvasRenderingContext2D, f: PreviewFrame, subject: PreviewSubject, fit: Fit, style: OutlineStyle): void {
  const k = style.scale ?? 1
  const X = (x: number): number => fit.x + x * fit.w
  const Y = (y: number): number => fit.y + y * fit.h
  ctx.lineCap = 'round'
  ctx.lineJoin = 'round'

  if (subject === 'hand' && f.hand) {
    const { area, points, anchor } = f.hand
    if (area) {
      ctx.setLineDash([4 * k, 3 * k])
      ctx.lineWidth = k
      ctx.strokeStyle = 'rgba(255,255,255,0.6)'
      ctx.strokeRect(X(area.x) + 0.5, Y(area.y) + 0.5, area.w * fit.w, area.h * fit.h)
      ctx.setLineDash([])
    }
    if (points) {
      ctx.lineWidth = 1.5 * k
      ctx.strokeStyle = 'rgba(255,255,255,0.92)'
      ctx.beginPath()
      for (const [a, b] of BONES) {
        const p = points[a]
        const q = points[b]
        if (!p || !q) continue
        ctx.moveTo(X(p[0]), Y(p[1]))
        ctx.lineTo(X(q[0]), Y(q[1]))
      }
      ctx.stroke()
    }
    if (anchor) dot(ctx, X(anchor[0]), Y(anchor[1]), style.accent, k)
  }

  if (subject === 'face' && f.face) {
    const { outline, anchor, mouth, brows, threshold } = f.face
    if (outline && outline.length > 2) {
      ctx.lineWidth = 1.5 * k
      ctx.strokeStyle = 'rgba(255,255,255,0.92)'
      ctx.beginPath()
      outline.forEach(([x, y], i) => (i === 0 ? ctx.moveTo(X(x), Y(y)) : ctx.lineTo(X(x), Y(y))))
      ctx.closePath()
      ctx.stroke()
    }
    if (anchor) dot(ctx, X(anchor[0]), Y(anchor[1]), style.accent, k)
    if (style.meters) {
      const bottom = fit.y + fit.h
      meter(ctx, fit.x + 10, bottom - 30, 'Mouth', mouth, threshold, style.accent)
      meter(ctx, fit.x + 10, bottom - 14, 'Eyebrows', brows, threshold, style.accent)
    }
  }
}

function dot(ctx: CanvasRenderingContext2D, x: number, y: number, accent: string, k: number): void {
  ctx.fillStyle = accent
  ctx.beginPath()
  ctx.arc(x, y, 3.5 * k, 0, Math.PI * 2)
  ctx.fill()
  ctx.strokeStyle = accent
  ctx.lineWidth = 1.5 * k
  ctx.beginPath()
  ctx.arc(x, y, 7 * k, 0, Math.PI * 2)
  ctx.stroke()
}

/** A small bar showing how far an expression is, with a tick where it clicks. */
function meter(ctx: CanvasRenderingContext2D, x: number, y: number, label: string, value: number, at: number, accent: string): void {
  const barX = x + 62
  const barW = 110
  ctx.font = '11px system-ui, sans-serif'
  ctx.textBaseline = 'middle'
  ctx.fillStyle = 'rgba(255,255,255,0.8)'
  ctx.fillText(label, x, y)
  ctx.fillStyle = 'rgba(255,255,255,0.18)'
  ctx.fillRect(barX, y - 2, barW, 4)
  ctx.fillStyle = value >= at ? accent : 'rgba(255,255,255,0.85)'
  ctx.fillRect(barX, y - 2, barW * Math.min(1, Math.max(0, value)), 4)
  ctx.fillStyle = 'rgba(255,255,255,0.9)'
  ctx.fillRect(barX + barW * at - 0.5, y - 5, 1, 10)
}
