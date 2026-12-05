// Outline-only camera preview: the hand or face as lines, and the point Rector follows.
// No video reaches this window; the tracker sends only a few dozen points per frame.
import { useEffect, useRef, useState } from 'react'
import type { PreviewFrame, TrackerStatus } from '@shared/ipc'

const BONES: ReadonlyArray<readonly [number, number]> = [
  [0, 1], [1, 2], [2, 3], [3, 4],
  [0, 5], [5, 6], [6, 7], [7, 8],
  [5, 9], [9, 10], [10, 11], [11, 12],
  [9, 13], [13, 14], [14, 15], [15, 16],
  [13, 17], [17, 18], [18, 19], [19, 20],
  [0, 17]
]

const WIDTH = 256
const HEIGHT = 192

/** Accent colours that read well on the dark preview. */
const ACCENT = window.rector.platform === 'darwin' ? '#0A84FF' : '#4CC2FF'

export type PreviewSubject = 'hand' | 'face'

interface Props {
  subject: PreviewSubject
  /** Whether the control this preview is for is turned on. */
  enabled: boolean
  /** Shown when it's off, e.g. "Hand mouse is off". */
  offText: string
  status: TrackerStatus
  /** The camera switch (tray menu or Privacy). */
  cameraOn: boolean
  /** Face only: show how close the mouth and eyebrows are to a click. */
  meters?: boolean
}

export function CameraPreview({ subject, enabled, offText, status, cameraOn, meters = false }: Props) {
  const showMeters = useRef(meters)
  showMeters.current = meters
  const canvas = useRef<HTMLCanvasElement>(null)
  const latest = useRef<PreviewFrame | null>(null)
  const [hasFrame, setHasFrame] = useState(false)

  useEffect(() => {
    window.rector.setPreviewWanted(true)
    let raf = 0
    const off = window.rector.onPreview((frame) => {
      latest.current = frame
      if (!raf) {
        raf = requestAnimationFrame(() => {
          raf = 0
          draw()
        })
      }
    })
    return () => {
      off()
      cancelAnimationFrame(raf)
      window.rector.setPreviewWanted(false)
    }
  }, [subject])

  const running = enabled && (status.state === 'running' || status.state === 'paused')
  useEffect(() => {
    if (!running) {
      latest.current = null
      draw()
    }
  }, [running])

  function draw(): void {
    const el = canvas.current
    const ctx = el?.getContext('2d')
    if (!el || !ctx) return
    const dpr = window.devicePixelRatio || 1
    if (el.width !== WIDTH * dpr) {
      el.width = WIDTH * dpr
      el.height = HEIGHT * dpr
    }
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0)
    ctx.clearRect(0, 0, WIDTH, HEIGHT)
    const f = latest.current
    const part = f ? (subject === 'hand' ? f.hand : f.face) : null
    // Something to draw only once the hand or face is actually in view.
    const seen = !!part && (subject === 'hand' ? !!f?.hand?.points : !!f?.face?.outline)
    setHasFrame(seen)
    if (!f || !part || !seen) return

    // Fit the camera frame inside the preview without stretching it.
    const aspect = f.aspect || 4 / 3
    const w = Math.min(WIDTH, HEIGHT * aspect)
    const h = w / aspect
    const ox = (WIDTH - w) / 2
    const oy = (HEIGHT - h) / 2
    const X = (x: number): number => ox + x * w
    const Y = (y: number): number => oy + y * h

    ctx.lineCap = 'round'
    ctx.lineJoin = 'round'

    if (f.hand && subject === 'hand') {
      const { area, points, anchor } = f.hand
      if (area) {
        ctx.setLineDash([4, 3])
        ctx.lineWidth = 1
        ctx.strokeStyle = 'rgba(255,255,255,0.5)'
        ctx.strokeRect(X(area.x) + 0.5, Y(area.y) + 0.5, area.w * w, area.h * h)
        ctx.setLineDash([])
      }
      if (points) {
        ctx.lineWidth = 1.5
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
      if (anchor) dot(ctx, X(anchor[0]), Y(anchor[1]))
    }

    if (f.face && subject === 'face') {
      const { outline, anchor, mouth, brows, threshold } = f.face
      if (outline && outline.length > 2) {
        ctx.lineWidth = 1.5
        ctx.strokeStyle = 'rgba(255,255,255,0.92)'
        ctx.beginPath()
        outline.forEach(([x, y], i) => (i === 0 ? ctx.moveTo(X(x), Y(y)) : ctx.lineTo(X(x), Y(y))))
        ctx.closePath()
        ctx.stroke()
      }
      if (anchor) dot(ctx, X(anchor[0]), Y(anchor[1]))
      if (showMeters.current) {
        meter(ctx, 10, HEIGHT - 30, 'Mouth', mouth, threshold)
        meter(ctx, 10, HEIGHT - 14, 'Eyebrows', brows, threshold)
      }
    }
  }

  const visible = subject === 'hand' ? status.handVisible : status.faceVisible
  let message: string | null = null
  if (!enabled) message = offText
  else if (!cameraOn) message = 'Camera is off'
  else if (status.state === 'starting') message = 'Starting the camera…'
  else if (status.state === 'error') message = 'Camera not available'
  else if (status.state === 'off') message = 'Paused'
  else if (!hasFrame || !visible) message = subject === 'hand' ? 'Show your hand to the camera' : 'Face the camera'

  return (
    <div className={`preview${hasFrame ? '' : ' is-empty'}`} style={{ width: WIDTH, height: HEIGHT }}>
      <canvas ref={canvas} style={{ width: WIDTH, height: HEIGHT }} aria-hidden="true" />
      {message && <div className="preview-message">{message}</div>}
    </div>
  )
}

function dot(ctx: CanvasRenderingContext2D, x: number, y: number): void {
  ctx.fillStyle = ACCENT
  ctx.beginPath()
  ctx.arc(x, y, 3.5, 0, Math.PI * 2)
  ctx.fill()
  ctx.strokeStyle = ACCENT
  ctx.lineWidth = 1.5
  ctx.beginPath()
  ctx.arc(x, y, 7, 0, Math.PI * 2)
  ctx.stroke()
}

/** A small bar showing how far an expression is, with a tick where it clicks. */
function meter(ctx: CanvasRenderingContext2D, x: number, y: number, label: string, value: number, at: number): void {
  const barX = x + 62
  const barW = 110
  ctx.font = '11px system-ui, sans-serif'
  ctx.textBaseline = 'middle'
  ctx.fillStyle = 'rgba(255,255,255,0.8)'
  ctx.fillText(label, x, y)
  ctx.fillStyle = 'rgba(255,255,255,0.18)'
  ctx.fillRect(barX, y - 2, barW, 4)
  ctx.fillStyle = value >= at ? ACCENT : 'rgba(255,255,255,0.85)'
  ctx.fillRect(barX, y - 2, barW * Math.min(1, Math.max(0, value)), 4)
  ctx.fillStyle = 'rgba(255,255,255,0.9)'
  ctx.fillRect(barX + barW * at - 0.5, y - 5, 1, 10)
}
