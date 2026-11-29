// Carries out the AI helper's tool calls on the real computer, one at a time, and keeps the
// voice bar saying what is happening.
import { readFileSync } from 'node:fs'
import { type Display, desktopCapturer, nativeImage, screen, shell, systemPreferences } from 'electron'
import { parseChord } from '@shared/keys'
import type { Keyboard, Pointer } from '../input'
import { launchApp } from '../voice/launch'
import type { AssistantUI } from '../voice/controller'
import type { ToolResult } from './tools-spec'

const SHOT_WIDTH = 1280
/** No run may take more steps than this. */
const MAX_STEPS = 80

interface Shot {
  display: Display
  width: number
  height: number
}

const text = (t: string, isError = false): ToolResult => ({ content: [{ type: 'text', text: t }], isError })
const sleep = (ms: number): Promise<void> => new Promise((r) => setTimeout(r, ms))

export interface ToolHostDeps {
  pointer: Pointer
  keyboard: Keyboard
  dryRun: boolean
  /** Development only: a picture to use instead of the real screen. */
  fakeScreen: string | null
}

export class ToolHost {
  private shot: Shot | null = null
  private steps = 0

  constructor(
    private readonly d: ToolHostDeps,
    private readonly ui: AssistantUI,
    private readonly display: Display
  ) {}

  async call(name: string, args: Record<string, unknown>): Promise<ToolResult> {
    if (++this.steps > MAX_STEPS) return text('Step limit reached. Stop and summarise what is left to do.', true)
    try {
      return await this.run(name, args)
    } catch (err) {
      return text(`Failed: ${err instanceof Error ? err.message : String(err)}`, true)
    }
  }

  private async run(name: string, a: Record<string, unknown>): Promise<ToolResult> {
    const { pointer, keyboard } = this.d
    switch (name) {
      case 'screenshot':
        this.ui.status('Looking at the screen…')
        return this.screenshot()
      case 'click': {
        const p = this.toScreen(a['x'], a['y'])
        const right = a['button'] === 'right'
        const double = a['double'] === true
        this.ui.status(double ? 'Double-clicking…' : right ? 'Right-clicking…' : 'Clicking…')
        pointer.jumpTo(p)
        await sleep(40)
        pointer.click(right ? 'right' : 'left', double ? 2 : 1)
        return text('Clicked.')
      }
      case 'move':
        pointer.jumpTo(this.toScreen(a['x'], a['y']))
        return text('Moved.')
      case 'drag': {
        this.ui.status('Dragging…')
        const from = this.toScreen(a['fromX'], a['fromY'])
        const to = this.toScreen(a['toX'], a['toY'])
        pointer.jumpTo(from)
        pointer.apply([{ type: 'button', button: 'left', action: 'down' }])
        for (let i = 1; i <= 10; i++) {
          await sleep(20)
          pointer.jumpTo({ x: from.x + ((to.x - from.x) * i) / 10, y: from.y + ((to.y - from.y) * i) / 10 })
        }
        pointer.apply([{ type: 'button', button: 'left', action: 'up' }])
        return text('Dragged.')
      }
      case 'type': {
        const t = String(a['text'] ?? '')
        this.ui.status('Typing…', t.length > 60 ? `${t.slice(0, 57)}…` : t)
        keyboard.type(t)
        return text('Typed.')
      }
      case 'key': {
        const spec = String(a['keys'] ?? '')
        const chord = parseChord(spec, process.platform)
        if (!chord) return text(`Unknown key: ${spec}`, true)
        const times = Math.max(1, Math.min(20, Math.round(Number(a['times'] ?? 1))))
        this.ui.status('Pressing keys…', spec)
        keyboard.press(chord, times)
        return text('Pressed.')
      }
      case 'scroll': {
        const dir = String(a['direction'] ?? 'down')
        const amount = Math.max(1, Math.min(30, Math.round(Number(a['amount'] ?? 5))))
        if (a['x'] !== undefined && a['y'] !== undefined) pointer.jumpTo(this.toScreen(a['x'], a['y']))
        this.ui.status('Scrolling…')
        if (dir === 'left' || dir === 'right') {
          keyboard.hold('shift', true)
          pointer.apply([{ type: 'scroll', notches: dir === 'left' ? amount : -amount }])
          keyboard.hold('shift', false)
        } else {
          pointer.apply([{ type: 'scroll', notches: dir === 'up' ? amount : -amount }])
        }
        return text('Scrolled.')
      }
      case 'open': {
        const target = String(a['target'] ?? '').trim()
        if (!target) return text('Say what to open.', true)
        this.ui.status(`Opening ${target}…`)
        if (/^https?:\/\//i.test(target)) {
          if (this.d.dryRun) console.log('[ai:dry-run] open', target)
          else await shell.openExternal(target)
        } else {
          await launchApp(target, keyboard, this.d.dryRun)
        }
        return text('Opened. Take a screenshot to see it.')
      }
      case 'wait': {
        const s = Math.max(0.5, Math.min(5, Number(a['seconds'] ?? 1)))
        await sleep(s * 1000)
        return text('Waited.')
      }
      case 'ask': {
        const q = String(a['question'] ?? '').trim() || 'Go ahead?'
        const yes = await this.ui.ask(q.length > 80 ? `${q.slice(0, 77)}…` : q)
        return text(yes ? 'They said yes. Go ahead.' : 'They said no. Do not do it; stop and say so.')
      }
    }
    return text(`Unknown tool: ${name}`, true)
  }

  private async screenshot(): Promise<ToolResult> {
    const display = this.display
    const b = display.bounds
    const width = SHOT_WIDTH
    const height = Math.round((SHOT_WIDTH * b.height) / b.width)
    let png: Buffer
    if (this.d.fakeScreen) {
      png = nativeImage.createFromBuffer(readFileSync(this.d.fakeScreen)).resize({ width, height }).toPNG()
    } else {
      if (process.platform === 'darwin' && systemPreferences.getMediaAccessStatus('screen') !== 'granted') {
        return text(
          'Rector is not allowed to see the screen. Tell the person to allow Screen Recording for Rector in System Settings › Privacy & Security.',
          true
        )
      }
      const sources = await desktopCapturer.getSources({ types: ['screen'], thumbnailSize: { width, height } })
      const source = sources.find((s) => s.display_id === String(display.id)) ?? sources[0]
      if (!source || source.thumbnail.isEmpty()) return text("Couldn't take a screenshot.", true)
      png = source.thumbnail.toPNG()
    }
    this.shot = { display, width, height }
    return {
      content: [
        { type: 'image', data: png.toString('base64'), mimeType: 'image/png' },
        { type: 'text', text: `Screenshot is ${width}×${height} pixels.` }
      ]
    }
  }

  /** A point in the latest screenshot, as a DIP point on the real screen. */
  private toScreen(x: unknown, y: unknown): { x: number; y: number } {
    const nx = Number(x)
    const ny = Number(y)
    if (!Number.isFinite(nx) || !Number.isFinite(ny)) throw new Error('x and y must be numbers')
    const shot = this.shot ?? { display: this.display, width: SHOT_WIDTH, height: Math.round((SHOT_WIDTH * this.display.bounds.height) / this.display.bounds.width) }
    const b = shot.display.bounds
    const px = b.x + (Math.min(shot.width - 1, Math.max(0, nx)) / shot.width) * b.width
    const py = b.y + (Math.min(shot.height - 1, Math.max(0, ny)) / shot.height) * b.height
    return { x: px, y: py }
  }
}

export function displayUnderCursor(): Display {
  return screen.getDisplayNearestPoint(screen.getCursorScreenPoint())
}
