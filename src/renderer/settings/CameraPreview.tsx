// Outline-only camera preview in the settings window: the hand or face as lines, and the point Rector follows.
// No video reaches this window; the tracker sends only a few dozen points per frame.
import { useEffect, useRef, useState } from 'react'
import type { PreviewFrame, TrackerStatus } from '@shared/ipc'
import { type PreviewSubject, drawOutline, fitFrame, inView } from '../preview-draw'

const WIDTH = 256
const HEIGHT = 192

/** Accent colours that read well on the dark preview. */
const ACCENT = window.rector.platform === 'darwin' ? '#0A84FF' : '#4CC2FF'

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
    // Something to draw only once the hand or face is actually in view.
    const seen = inView(f, subject)
    setHasFrame(seen)
    if (!f || !seen) return
    drawOutline(ctx, f, subject, fitFrame(WIDTH, HEIGHT, f.aspect), { accent: ACCENT, meters: showMeters.current })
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
