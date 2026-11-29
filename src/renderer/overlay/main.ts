// Draws the voice bar or the numbers/grid overlay, depending on which window this is.
// Plain DOM: these windows must appear instantly.
import type { OverlayBridge, OverlayState, VoiceBarState } from '@shared/ipc'
import './styles.css'

declare global {
  interface Window {
    rectorOverlay: OverlayBridge
  }
}

const bridge = window.rectorOverlay
const root = document.getElementById('root')!
document.documentElement.dataset['platform'] = bridge.platform === 'darwin' ? 'mac' : 'win'
const which = location.hash.replace('#', '') === 'bar' ? 'bar' : 'overlay'
document.documentElement.dataset['window'] = which

const SVG = 'http://www.w3.org/2000/svg'

/** Small line icons, drawn like the system ones (1.5 px strokes on a 20 px grid). */
const GLYPHS: Record<string, string> = {
  mic: 'M10 2.5a2.5 2.5 0 0 0-2.5 2.5v5a2.5 2.5 0 0 0 5 0V5A2.5 2.5 0 0 0 10 2.5Z M5 9.5a5 5 0 0 0 10 0 M10 14.5v3',
  check: 'M4.5 10.5l3.5 3.5 7.5-8',
  keyboard: 'M3 5.5h14v9H3z M6 8.5h.01 M9 8.5h.01 M12 8.5h.01 M15 8.5h-.01 M7 11.5h6',
  question: 'M10 17.5a7.5 7.5 0 1 0 0-15 7.5 7.5 0 0 0 0 15Z M7.8 7.8a2.3 2.3 0 0 1 4.4.9c0 1.5-2.2 2-2.2 3.3 M10 14.2h.01',
  info: 'M10 17.5a7.5 7.5 0 1 0 0-15 7.5 7.5 0 0 0 0 15Z M10 9v4.5 M10 6.5h.01',
  moon: 'M16 12.2A6.5 6.5 0 0 1 7.8 4a6.5 6.5 0 1 0 8.2 8.2Z'
}

function glyph(name: string): SVGSVGElement {
  const svg = document.createElementNS(SVG, 'svg')
  svg.setAttribute('viewBox', '0 0 20 20')
  svg.setAttribute('aria-hidden', 'true')
  const path = document.createElementNS(SVG, 'path')
  path.setAttribute('d', GLYPHS[name] ?? GLYPHS['info']!)
  svg.append(path)
  return svg
}

const GLYPH_FOR: Record<VoiceBarState['mode'], string> = {
  hidden: 'mic',
  listening: 'mic',
  heard: 'check',
  working: 'spinner',
  typing: 'keyboard',
  confirm: 'question',
  done: 'check',
  error: 'info'
}

function renderBar(s: VoiceBarState): void {
  root.replaceChildren()
  if (s.mode === 'hidden') return
  const bar = document.createElement('div')
  bar.className = 'bar'
  bar.dataset['mode'] = s.mode
  bar.setAttribute('role', 'status')

  const icon = document.createElement('div')
  icon.className = 'bar-icon'
  if (GLYPH_FOR[s.mode] === 'spinner') {
    const ring = document.createElement('div')
    ring.className = 'spinner'
    icon.append(ring)
  } else {
    icon.append(glyph(s.text === 'Rector is asleep' ? 'moon' : GLYPH_FOR[s.mode]))
  }

  const text = document.createElement('div')
  text.className = 'bar-text'
  const primary = document.createElement('div')
  primary.className = 'bar-primary'
  primary.textContent = s.text ?? ''
  text.append(primary)
  if (s.detail) {
    const detail = document.createElement('div')
    detail.className = 'bar-detail'
    detail.textContent = s.detail
    text.append(detail)
  }
  bar.append(icon, text)
  root.append(bar)
}

function renderOverlay(s: OverlayState): void {
  root.replaceChildren()
  if (s.kind === 'hidden') return

  if (s.kind === 'loading') {
    const chip = document.createElement('div')
    chip.className = 'loading'
    const ring = document.createElement('div')
    ring.className = 'spinner'
    const label = document.createElement('span')
    label.textContent = s.text
    chip.append(ring, label)
    root.append(chip)
    return
  }

  if (s.kind === 'grid') {
    const { region } = s
    const grid = document.createElement('div')
    grid.className = 'grid'
    Object.assign(grid.style, {
      left: `${region.x}px`,
      top: `${region.y}px`,
      width: `${region.w}px`,
      height: `${region.h}px`
    })
    const small = Math.min(region.w, region.h) < 180
    if (small) grid.classList.add('is-small')
    for (let i = 1; i <= 9; i++) {
      const cell = document.createElement('div')
      cell.className = 'cell'
      const n = document.createElement('span')
      n.className = 'cell-number'
      n.textContent = String(i)
      cell.append(n)
      grid.append(cell)
    }
    root.append(grid)
    return
  }

  // Numbers: a label at the top-left corner of each thing, kept on screen.
  const W = window.innerWidth
  const H = window.innerHeight
  for (const item of s.items) {
    const box = document.createElement('div')
    box.className = 'target'
    Object.assign(box.style, {
      left: `${item.x}px`,
      top: `${item.y}px`,
      width: `${item.w}px`,
      height: `${item.h}px`
    })
    const label = document.createElement('div')
    label.className = 'label'
    label.textContent = String(item.n)
    label.style.left = `${Math.min(Math.max(0, item.x), W - 28)}px`
    label.style.top = `${Math.min(Math.max(0, item.y), H - 20)}px`
    root.append(box, label)
  }
}

if (which === 'bar') bridge.onVoiceBar(renderBar)
else bridge.onOverlay(renderOverlay)
bridge.ready()
