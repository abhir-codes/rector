// Turns what was heard into what happens: runs commands, types dictation, drives numbers and
// the grid, asks yes/no questions, and keeps the voice bar up to date.
import { type Display, screen, shell } from 'electron'
import type { OverlayState, Rect, VoiceBarState } from '@shared/ipc'
import { CONTROL_LABELS, type Device, type Settings, holdKeyLabel } from '@shared/settings'
import { type Outcome, VoiceBrain, AWAIT_MS } from '@shared/voice/brain'
import type { Action, Amount, OverlayCommand } from '@shared/voice/commands'
import type { Keyboard, Pointer } from '../input'
import type { Overlays } from '../overlay'
import type { TrackerHost } from '../tracker-host'
import { launchApp } from './launch'
import type { Heard, VoiceHost } from './voice-host'

export interface Target {
  x: number
  y: number
  w: number
  h: number
}

/** Finds clickable things in the front window, in DIP screen coordinates. */
export interface TargetScanner {
  scan(): Promise<Target[]>
}

/** What the AI helper can do with the voice bar while it works. */
export interface AssistantUI {
  status(text: string, detail?: string): void
  ask(question: string): Promise<boolean>
}

export interface Assistant {
  available(): boolean
  busy(): boolean
  run(request: string, ui: AssistantUI): Promise<{ ok: boolean; message?: string }>
  cancel(): void
}

interface Deps {
  voice: VoiceHost
  tracker: TrackerHost
  pointer: Pointer
  keyboard: Keyboard
  overlays: Overlays
  scanner: TargetScanner | null
  assistant: Assistant | null
  openSettings: () => void
  /** The camera and microphone switches from the tray menu. */
  setDevice: (device: Device, on: boolean) => void
  dryRun: boolean
}

interface P {
  x: number
  y: number
}

const SCROLL_NOTCHES: Record<Amount, number> = { small: 2, normal: 5, large: 15 }
const MOVE_DIP: Record<Amount, number> = { small: 20, normal: 80, large: 300 }
/** The grid stops zooming after this many levels and a number clicks. */
const GRID_MAX_DEPTH = 3
const BAR_BRIEF_MS = 1800
const BAR_LONG_MS = 6000
const QUESTION_MS = 20000

const sleep = (ms: number): Promise<void> => new Promise((r) => setTimeout(r, ms))

/** What to say when the screen couldn't be read for "show numbers" (macOS permissions). */
const SCAN_PROBLEMS = {
  automation: {
    mode: 'error',
    text: 'Rector needs permission to find things on screen',
    detail: 'Open Rector settings › Privacy and allow System Events. Until then, say “show grid”.'
  },
  accessibility: {
    mode: 'error',
    text: 'Rector needs Accessibility access',
    detail: 'Open Rector settings › Privacy to allow it. Until then, say “show grid”.'
  },
  timeout: {
    mode: 'error',
    text: 'That took too long',
    detail: 'If your Mac asked for permission, allow it, then say “show numbers” again.'
  }
} as const satisfies Record<string, VoiceBarState>
const isMac = process.platform === 'darwin'

export class VoiceController {
  private readonly brain: VoiceBrain
  private settings: Settings | null = null
  private enabled = false
  private bar: VoiceBarState = { mode: 'hidden' }
  private barTimer: NodeJS.Timeout | null = null
  private holding = false

  /** Where the cursor was when speech started, for voice clicks. */
  private frozenAt: P | null = null
  private frozenTimer: NodeJS.Timeout | null = null

  private grid: { display: Display; regions: Rect[] } | null = null
  private numbers: { display: Display; items: Target[] } | null = null
  private question: { resolve: (yes: boolean) => void; timer: NodeJS.Timeout } | null = null

  constructor(private readonly d: Deps) {
    this.brain = new VoiceBrain({
      platform: process.platform,
      startListening: 'wakeWord',
      wakeWord: 'Hey Rector',
      on: { voiceCommands: false, dictation: false, numbersGrid: false },
      aiAvailable: false
    })
    d.voice.on('heard', (h) => void this.onHeard(h))
    d.voice.on('speaking', (on) => this.onSpeaking(on))
    d.voice.on('holding', (on) => this.onHolding(on))
  }

  configure(s: Settings, enabled: boolean, aiAvailable: boolean): void {
    this.settings = s
    const wasEnabled = this.enabled
    this.enabled = enabled
    this.brain.configure({
      platform: process.platform,
      startListening: s.voice.startListening,
      wakeWord: s.voice.wakeWord,
      on: {
        voiceCommands: enabled && s.controls.voiceCommands,
        dictation: enabled && s.controls.dictation,
        numbersGrid: enabled && s.controls.numbersGrid
      },
      aiAvailable: aiAvailable && !!this.d.assistant
    })
    if (!enabled && wasEnabled) this.stopEverything()
    if (!(enabled && s.controls.numbersGrid)) this.hideOverlay()
    if (this.brain.isDictating() && !s.controls.dictation) this.showBar({ mode: 'hidden' })
  }

  /** Dictation and sleep, for the tray menu. */
  state(): { dictating: boolean; asleep: boolean } {
    return { dictating: this.brain.isDictating(), asleep: this.brain.isAsleep() }
  }

  setAsleep(asleep: boolean): void {
    this.brain.setAsleep(asleep)
    if (asleep) this.brief({ mode: 'done', text: 'Rector is asleep', detail: this.wakeHint() }, BAR_LONG_MS)
    else this.brief({ mode: 'done', text: 'Listening again' })
  }

  private stopEverything(): void {
    this.brain.setDictating(false)
    this.d.assistant?.cancel()
    this.answer(false)
    this.hideOverlay()
    this.unfreeze()
    this.showBar({ mode: 'hidden' })
  }

  // ---------- Events from the microphone ----------

  private onSpeaking(on: boolean): void {
    this.d.tracker.setSpeaking(on)
    const s = this.settings
    if (!this.enabled || !s) return
    if (on) {
      if (!s.voice.freezeCursorWhileTalking) return
      this.frozenAt = this.d.pointer.cursor()
      // Talking moves the head, so head pointing pauses while you speak.
      if (s.controls.headMouse) this.d.tracker.mute(true)
      if (this.frozenTimer) clearTimeout(this.frozenTimer)
      this.frozenTimer = setTimeout(() => this.unfreeze(), 15000)
    } else if (this.frozenTimer) {
      // No words came of it (a cough, a door): let go shortly.
      clearTimeout(this.frozenTimer)
      this.frozenTimer = setTimeout(() => this.unfreeze(), 2500)
    }
  }

  private unfreeze(): void {
    if (this.frozenTimer) clearTimeout(this.frozenTimer)
    this.frozenTimer = null
    this.frozenAt = null
    this.d.tracker.mute(false)
  }

  private onHolding(on: boolean): void {
    this.holding = on
    if (!this.enabled) return
    if (on) {
      const key = holdKeyLabel(this.settings?.voice.holdKey ?? 'rightCtrl', process.platform)
      this.showBar({ mode: 'listening', text: 'Listening…', detail: `Let go of ${key} when you’re done` })
    } else if (this.bar.mode === 'listening') {
      this.showBar({ mode: 'working', text: 'One moment…' })
    }
  }

  private async onHeard(h: Heard): Promise<void> {
    if (!this.enabled) return
    const outcome = this.brain.heard(h.text, { hold: h.hold, now: Date.now() })
    if (outcome.kind !== 'ignore') console.log('[voice]', JSON.stringify(outcome))
    try {
      await this.handle(outcome, h)
    } catch (err) {
      console.error('[voice] failed', outcome, err)
      this.brief({ mode: 'error', text: "That didn't work", detail: err instanceof Error ? err.message : undefined })
    } finally {
      if (outcome.kind !== 'awaiting') this.unfreeze()
    }
  }

  private async handle(o: Outcome, h: Heard): Promise<void> {
    switch (o.kind) {
      case 'ignore':
        // A hold that produced nothing useful still needs the bar cleared.
        if (h.hold && this.bar.mode === 'working' && !this.d.assistant?.busy()) this.restingBar()
        return
      case 'awaiting':
        this.brief({ mode: 'listening', text: 'Listening…', detail: 'Say a command, like “scroll down”' }, AWAIT_MS)
        return
      case 'action':
        await this.run(o.action)
        return
      case 'overlay':
        await this.overlayCommand(o.command)
        return
      case 'type':
        this.d.keyboard.type(o.text)
        this.brain.noteTyped(o.text)
        this.showBar({ mode: 'typing', text: 'Dictation on', detail: o.text.trim() })
        return
      case 'dictationEdit':
        if (o.edit === 'newLine') this.d.keyboard.press({ key: 'enter', mods: [] })
        else if (o.edit === 'newParagraph') this.d.keyboard.press({ key: 'enter', mods: [] }, 2)
        else {
          const last = this.brain.takeLastTyped()
          if (last) this.d.keyboard.press({ key: 'backspace', mods: [] }, last.length)
        }
        this.showBar({ mode: 'typing', text: 'Dictation on', detail: this.dictationHint() })
        return
      case 'answer':
        this.answer(o.yes)
        return
      case 'ai':
        await this.runAssistant(o.request)
        return
      case 'needsControl':
        this.brief(
          { mode: 'error', text: `${CONTROL_LABELS[o.control]} is off`, detail: 'Turn it on in Rector settings to do that.' },
          BAR_LONG_MS
        )
        return
      case 'asleep':
        this.brief({ mode: 'done', text: 'Rector is asleep', detail: this.wakeHint() })
        return
      case 'notUnderstood':
        this.brief({ mode: 'error', text: "Didn't catch that", detail: `Heard “${o.heard.replace(/[.]$/, '')}”` })
        return
    }
  }

  // ---------- Commands ----------

  private async run(a: Action): Promise<void> {
    const { pointer, keyboard } = this.d
    switch (a.kind) {
      case 'click':
        this.clickAt(this.frozenAt, a.button, a.count)
        this.brief({ mode: 'heard', text: a.count === 2 ? 'Double-click' : a.button === 'right' ? 'Right-click' : 'Click' })
        return
      case 'mouseDown':
        if (this.frozenAt) pointer.jumpTo(this.frozenAt)
        pointer.apply([{ type: 'button', button: 'left', action: 'down' }])
        this.brief({ mode: 'heard', text: 'Holding the mouse button', detail: 'Say “release” to let go' }, BAR_LONG_MS)
        return
      case 'mouseUp':
        pointer.apply([{ type: 'button', button: 'left', action: 'up' }])
        this.brief({ mode: 'heard', text: 'Released' })
        return
      case 'scroll': {
        const notches = SCROLL_NOTCHES[a.amount] * a.times
        const horizontal = a.direction === 'left' || a.direction === 'right'
        const toStart = a.direction === 'up' || a.direction === 'left'
        pointer.apply([{ type: 'scroll', notches: toStart ? notches : -notches, horizontal }])
        this.brief({ mode: 'heard', text: `Scroll ${a.direction}` })
        return
      }
      case 'moveCursor': {
        const c = pointer.cursor()
        const step = MOVE_DIP[a.amount]
        const dx = a.direction === 'left' ? -step : a.direction === 'right' ? step : 0
        const dy = a.direction === 'up' ? -step : a.direction === 'down' ? step : 0
        pointer.jumpTo(clampToScreens({ x: c.x + dx, y: c.y + dy }))
        this.brief({ mode: 'heard', text: `Move ${a.direction}` })
        return
      }
      case 'press':
        keyboard.press(a.chord, a.times)
        this.brief({ mode: 'heard', text: a.times > 1 ? `${a.label} ×${a.times}` : a.label })
        return
      case 'type':
        keyboard.type(a.text)
        this.brief({ mode: 'heard', text: 'Typed', detail: a.text })
        return
      case 'open':
        this.brief({ mode: 'heard', text: `Opening ${titleCase(a.target)}` })
        if (a.url) await shell.openExternal(a.url)
        else await launchApp(a.target, keyboard, this.d.dryRun)
        return
      case 'search':
        this.brief({ mode: 'heard', text: `Searching for “${a.query}”` })
        await shell.openExternal(`https://www.google.com/search?q=${encodeURIComponent(a.query)}`)
        return
      case 'dictation':
        this.brain.setDictating(a.on)
        if (a.on) this.showBar({ mode: 'typing', text: 'Dictation on', detail: this.dictationHint() })
        else this.brief({ mode: 'done', text: 'Dictation off' })
        return
      case 'grid':
        this.showGrid()
        return
      case 'numbers':
        await this.showNumbers()
        return
      case 'hideOverlay':
        this.hideOverlay()
        this.restingBar()
        return
      case 'listening':
        this.setAsleep(!a.on)
        return
      case 'device':
        await this.switchDevice(a.device, a.on)
        return
      case 'cancel':
        this.d.assistant?.cancel()
        this.answer(false)
        this.hideOverlay()
        if (this.brain.isDictating()) this.brain.setDictating(false)
        this.brief({ mode: 'done', text: 'Cancelled' })
        return
      case 'help':
        this.brief(
          {
            mode: 'done',
            text: 'Try “scroll down”, “click”, “open YouTube”',
            detail: '“start typing”, “show numbers”, “show grid”, “go back”, “stop listening”'
          },
          9000
        )
        return
      case 'settings':
        this.d.openSettings()
        this.brief({ mode: 'heard', text: 'Opening Rector settings' })
        return
      case 'unsupported':
        this.brief({ mode: 'error', text: `${a.what} isn't available on ${isMac ? 'Mac' : 'Windows'}` })
        return
      case 'unknown':
        return
    }
  }

  private async switchDevice(device: Device, on: boolean): Promise<void> {
    const s = this.settings
    if (!s) return
    const current = device === 'camera' ? s.general.cameraOn : s.general.microphoneOn
    const name = device === 'camera' ? 'Camera' : 'Microphone'
    if (current === on) {
      this.brief({ mode: 'done', text: `${name} is already ${on ? 'on' : 'off'}` })
      return
    }
    if (device === 'camera') {
      this.d.setDevice('camera', on)
      this.brief(
        on ? { mode: 'done', text: 'Camera on' } : { mode: 'done', text: 'Camera off', detail: 'Say “camera on” to turn it back on' },
        BAR_LONG_MS
      )
      return
    }
    // Voice can't turn the microphone back on, so check first.
    const where = isMac ? 'the Rector icon in the menu bar' : 'the Rector icon in the taskbar'
    if (!(await this.ask(`Turn off the microphone? To turn it back on, use ${where}.`))) {
      this.brief({ mode: 'done', text: 'Microphone stays on' })
      return
    }
    this.brief({ mode: 'done', text: 'Microphone off', detail: `Turn it back on from ${where}` }, BAR_LONG_MS)
    // Leave the message up for a moment; switching off stops voice and clears the bar.
    await sleep(1500)
    this.d.setDevice('microphone', false)
  }

  private clickAt(p: P | null, button: 'left' | 'right', count: 1 | 2): void {
    // Keep head or hand movement from nudging the cursor mid-click.
    this.d.tracker.mute(true)
    if (p) this.d.pointer.jumpTo(p)
    this.d.pointer.click(button, count)
    setTimeout(() => {
      if (!this.frozenAt) this.d.tracker.mute(false)
    }, 250)
  }

  // ---------- Grid and numbers ----------

  private showGrid(): void {
    this.numbers = null
    const display = screen.getDisplayNearestPoint(this.d.pointer.cursor())
    const b = display.bounds
    this.grid = { display, regions: [{ x: b.x, y: b.y, w: b.width, h: b.height }] }
    this.brain.setOverlay('grid')
    this.drawGrid()
    this.brief({ mode: 'listening', text: 'Say a number to zoom in', detail: '“click 5” clicks it, “back” zooms out, “cancel” closes' }, 8000)
  }

  private drawGrid(): void {
    const g = this.grid
    if (!g) return
    const region = g.regions.at(-1)!
    const state: OverlayState = { kind: 'grid', region, depth: g.regions.length - 1 }
    this.d.overlays.showOverlay(state, g.display)
  }

  private async showNumbers(): Promise<void> {
    const scanner = this.d.scanner
    if (!scanner) {
      this.brief({ mode: 'error', text: "Numbers aren't available here", detail: 'Say “show grid” instead.' }, BAR_LONG_MS)
      return
    }
    this.grid = null
    const display = screen.getDisplayNearestPoint(this.d.pointer.cursor())
    // On the voice bar, not over the screen: the scan checks what's visible at each spot.
    this.showBar({ mode: 'working', text: 'Finding things to click…' })
    let items: Target[]
    try {
      items = await scanner.scan()
    } catch (err) {
      console.error('[numbers]', err)
      const problem = (err as { problem?: string }).problem
      if (problem) {
        this.d.overlays.showOverlay({ kind: 'hidden' })
        this.brief(SCAN_PROBLEMS[problem as keyof typeof SCAN_PROBLEMS], 9000)
        return
      }
      items = []
    }
    // Only what's on the display being shown.
    const b = display.bounds
    items = items.filter((i) => i.x + i.w / 2 >= b.x && i.x + i.w / 2 < b.x + b.width && i.y + i.h / 2 >= b.y && i.y + i.h / 2 < b.y + b.height)
    if (items.length === 0) {
      this.d.overlays.showOverlay({ kind: 'hidden' })
      this.brief({ mode: 'error', text: 'Nothing to number here', detail: 'Say “show grid” to click anywhere.' }, BAR_LONG_MS)
      return
    }
    this.numbers = { display, items }
    this.brain.setOverlay('numbers')
    this.d.overlays.showOverlay({ kind: 'numbers', items: items.map((it, i) => ({ n: i + 1, ...it })) }, display)
    this.brief({ mode: 'listening', text: 'Say a number to click it', detail: '“right click 3”, “double click 7”, or “cancel”' }, 8000)
  }

  private hideOverlay(): void {
    this.grid = null
    this.numbers = null
    this.brain.setOverlay('none')
    this.d.overlays.showOverlay({ kind: 'hidden' })
  }

  private async overlayCommand(c: OverlayCommand): Promise<void> {
    if (c.kind === 'hide') {
      this.hideOverlay()
      this.brief({ mode: 'done', text: 'Closed' })
      return
    }
    if (this.numbers) {
      const items = this.numbers.items
      if (c.kind === 'pick') {
        const item = items[c.n - 1]
        if (!item) {
          this.brief({ mode: 'error', text: `There's no ${c.n}`, detail: `Say a number from 1 to ${items.length}` })
          return
        }
        this.hideOverlay()
        await sleep(60) // let the overlay go before clicking under it
        this.clickAt(center(item), c.button, c.count)
        this.brief({ mode: 'heard', text: `${clickWord(c.button, c.count)} ${c.n}` })
      } else if (c.kind === 'back') {
        this.hideOverlay()
        this.restingBar()
      }
      return
    }
    if (this.grid) {
      const g = this.grid
      const region = g.regions.at(-1)!
      if (c.kind === 'back') {
        if (g.regions.length > 1) {
          g.regions.pop()
          this.drawGrid()
        } else {
          this.hideOverlay()
          this.restingBar()
        }
        return
      }
      if (c.kind === 'click') {
        this.hideOverlay()
        await sleep(60)
        this.clickAt(center(region), c.button, c.count)
        this.brief({ mode: 'heard', text: clickWord(c.button, c.count) })
        return
      }
      if (c.n < 1 || c.n > 9) {
        this.brief({ mode: 'error', text: `There's no ${c.n}`, detail: 'Say a number from 1 to 9' })
        return
      }
      const cell = gridCell(region, c.n)
      if (c.verb || g.regions.length > GRID_MAX_DEPTH) {
        this.hideOverlay()
        await sleep(60)
        this.clickAt(center(cell), c.button, c.count)
        this.brief({ mode: 'heard', text: clickWord(c.button, c.count) })
        return
      }
      g.regions.push(cell)
      this.d.pointer.jumpTo(center(cell))
      this.drawGrid()
    }
  }

  // ---------- AI helper ----------

  private async runAssistant(request: string): Promise<void> {
    const a = this.d.assistant
    if (!a) return
    if (a.busy()) {
      this.brief({ mode: 'working', text: 'Still working on the last request', detail: 'Say “cancel” to stop it' })
      return
    }
    this.showBar({ mode: 'working', text: `“${request}”`, detail: 'Working on it…' })
    const result = await a.run(request, {
      status: (text, detail) => this.showBar({ mode: 'working', text, detail }),
      ask: (q) => this.ask(q)
    })
    console.log('[ai] finished', JSON.stringify(result))
    if (result.ok) this.brief({ mode: 'done', text: result.message ?? 'Done' }, 3500)
    else this.brief({ mode: 'error', text: result.message ?? "That didn't work" }, BAR_LONG_MS)
  }

  /** Ask a yes/no question on the voice bar. No answer within 20 s counts as no. */
  ask(question: string): Promise<boolean> {
    this.answer(false)
    this.brain.setAsking(true)
    this.showBar({ mode: 'confirm', text: question, detail: 'Say “yes” or “no”' })
    return new Promise((resolve) => {
      const timer = setTimeout(() => this.answer(false), QUESTION_MS)
      this.question = { resolve, timer }
    })
  }

  private answer(yes: boolean): void {
    const q = this.question
    if (!q) return
    this.question = null
    clearTimeout(q.timer)
    this.brain.setAsking(false)
    q.resolve(yes)
    this.showBar({ mode: 'working', text: yes ? 'OK' : 'Stopped', detail: yes ? 'Carrying on…' : undefined })
  }

  // ---------- Voice bar ----------

  private wakeHint(): string {
    const wake = this.settings?.voice.wakeWord ?? 'Hey Rector'
    return `Say “${wake}, wake up”`
  }

  private dictationHint(): string {
    return 'Say “stop typing” when you’re done'
  }

  /** What the bar shows when nothing is happening: dictation, or nothing. */
  private restingBar(): void {
    if (this.holding) return
    if (this.question) return
    if (this.brain.isDictating()) this.showBar({ mode: 'typing', text: 'Dictation on', detail: this.dictationHint() })
    else this.showBar({ mode: 'hidden' })
  }

  private brief(state: VoiceBarState, ms = BAR_BRIEF_MS): void {
    this.showBar(state)
    this.barTimer = setTimeout(() => {
      this.barTimer = null
      if (this.d.assistant?.busy()) return
      this.restingBar()
    }, ms)
  }

  private showBar(state: VoiceBarState): void {
    if (this.barTimer) clearTimeout(this.barTimer)
    this.barTimer = null
    this.bar = state
    this.d.overlays.showBar(state)
  }
}

function center(r: Target | Rect): P {
  return { x: r.x + r.w / 2, y: r.y + r.h / 2 }
}

function gridCell(r: Rect, n: number): Rect {
  const col = (n - 1) % 3
  const row = Math.floor((n - 1) / 3)
  const w = r.w / 3
  const h = r.h / 3
  return { x: r.x + col * w, y: r.y + row * h, w, h }
}

function clickWord(button: 'left' | 'right', count: 1 | 2): string {
  return count === 2 ? 'Double-click' : button === 'right' ? 'Right-click' : 'Click'
}

function titleCase(s: string): string {
  return s.replace(/\b[a-z]/g, (c) => c.toUpperCase())
}

function clampToScreens(p: P): P {
  const b = screen.getDisplayNearestPoint({ x: Math.round(p.x), y: Math.round(p.y) }).bounds
  return { x: Math.min(b.x + b.width - 1, Math.max(b.x, p.x)), y: Math.min(b.y + b.height - 1, Math.max(b.y, p.y)) }
}
