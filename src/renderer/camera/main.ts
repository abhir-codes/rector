// The camera view window: the camera picture (or a dark background) with the outline Rector
// follows, a short status line, and buttons to resize or hide it. Drag anywhere to move it.
import type { CameraViewBridge, CameraViewState, PreviewFrame } from '@shared/ipc'
import { drawOutline, inView } from '../preview-draw'
import './styles.css'

declare global {
  interface Window {
    rectorCamera: CameraViewBridge
  }
}

const bridge = window.rectorCamera
const mac = bridge.platform === 'darwin'
document.documentElement.dataset['platform'] = mac ? 'mac' : 'win'
const ACCENT = mac ? '#0A84FF' : '#4CC2FF'

const canvas = document.getElementById('view') as HTMLCanvasElement
const message = document.getElementById('message')!
const ctx = canvas.getContext('2d')!

let state: CameraViewState | null = null
let frame: PreviewFrame | null = null
let picture: ImageBitmap | null = null
let decoding = false
let raf = 0

function schedule(): void {
  if (!raf) raf = requestAnimationFrame(draw)
}

function draw(): void {
  raf = 0
  const w = window.innerWidth
  const h = window.innerHeight
  const dpr = window.devicePixelRatio || 1
  if (canvas.width !== Math.round(w * dpr) || canvas.height !== Math.round(h * dpr)) {
    canvas.width = Math.round(w * dpr)
    canvas.height = Math.round(h * dpr)
  }
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0)
  ctx.fillStyle = '#1c1c1c'
  ctx.fillRect(0, 0, w, h)

  const running = state?.status.state === 'running' || state?.status.state === 'paused'
  if (running && state?.picture && picture) ctx.drawImage(picture, 0, 0, w, h)
  const subject = state?.subject ?? 'hand'
  if (running && frame && inView(frame, subject)) {
    // The window has the camera's shape, so the frame fills it.
    drawOutline(ctx, frame, subject, { x: 0, y: 0, w, h }, { accent: ACCENT, scale: Math.max(1, w / 280) })
  }
  message.textContent = describe()
  message.hidden = !message.textContent
}

function describe(): string {
  if (!state) return ''
  const s = state.status
  if (s.state === 'starting' || s.state === 'off') return 'Starting the camera…'
  if (s.state === 'error') return 'Camera not available'
  if (s.state === 'paused') return 'Paused. Open your hand to continue.'
  if (state.subject === 'hand' && !s.handVisible) return 'Show your hand'
  if (state.subject === 'face' && !s.faceVisible) return 'Face the camera'
  return ''
}

bridge.onState((s) => {
  state = s
  ;(document.getElementById('bigger') as HTMLButtonElement).disabled = !s.canGrow
  ;(document.getElementById('smaller') as HTMLButtonElement).disabled = !s.canShrink
  if (!s.picture && picture) {
    picture.close()
    picture = null
  }
  schedule()
})

bridge.onFrame((f) => {
  frame = f
  // Decode one picture at a time; if one is still decoding, this frame's picture is skipped.
  if (f.image && state?.picture && !decoding) {
    decoding = true
    createImageBitmap(new Blob([f.image as Uint8Array<ArrayBuffer>], { type: 'image/jpeg' }))
      .then((bitmap) => {
        picture?.close()
        picture = bitmap
      })
      .catch(() => {})
      .finally(() => {
        decoding = false
        schedule()
      })
  }
  schedule()
})

window.addEventListener('resize', schedule)

// Buttons.
document.getElementById('smaller')!.addEventListener('click', () => bridge.resize(-1))
document.getElementById('bigger')!.addEventListener('click', () => bridge.resize(1))
document.getElementById('close')!.addEventListener('click', () => bridge.close())

// Drag anywhere except the buttons to move the window. (A drag region would need the window to
// take focus on some systems; this way it never does.)
let dragging: number | null = null
document.body.addEventListener('pointerdown', (e) => {
  if (e.button !== 0 || (e.target as HTMLElement).closest('button')) return
  dragging = e.pointerId
  document.body.setPointerCapture(e.pointerId)
  document.body.classList.add('is-dragging')
  bridge.drag('start', e.screenX, e.screenY)
})
document.body.addEventListener('pointermove', (e) => {
  if (dragging === e.pointerId) bridge.drag('move', e.screenX, e.screenY)
})
const endDrag = (e: PointerEvent): void => {
  if (dragging !== e.pointerId) return
  dragging = null
  document.body.classList.remove('is-dragging')
  bridge.drag('end', e.screenX, e.screenY)
}
document.body.addEventListener('pointerup', endDrag)
document.body.addEventListener('pointercancel', endDrag)

// Show the buttons for a moment when the view appears, so people know they're there.
document.body.classList.add('show-tools')
window.setTimeout(() => document.body.classList.remove('show-tools'), 4000)

draw()
bridge.ready()
