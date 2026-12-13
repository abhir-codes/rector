// Built-in voice commands: turns what was said into an action. Anything it doesn't know is
// "unknown" and goes to the AI helper (if one is on).
import { type Chord, type KeyName, type Modifier, parseChord } from '../keys'
import { normalize, parseNumber, takeRepeat } from './text'

export type Direction = 'up' | 'down' | 'left' | 'right'
export type Amount = 'small' | 'normal' | 'large'

export type Action =
  | { kind: 'click'; button: 'left' | 'right'; count: 1 | 2 }
  | { kind: 'mouseDown' }
  | { kind: 'mouseUp' }
  | { kind: 'scroll'; direction: Direction; amount: Amount; times: number }
  | { kind: 'moveCursor'; direction: Direction; amount: Amount }
  | { kind: 'press'; chord: Chord; times: number; label: string }
  | { kind: 'type'; text: string }
  | { kind: 'open'; target: string; url?: string }
  | { kind: 'search'; query: string }
  | { kind: 'dictation'; on: boolean }
  | { kind: 'grid' }
  | { kind: 'numbers' }
  | { kind: 'hideOverlay' }
  | { kind: 'listening'; on: boolean }
  /** The camera and microphone switches, as in the tray menu. */
  | { kind: 'device'; device: 'camera' | 'microphone'; on: boolean }
  | { kind: 'cancel' }
  | { kind: 'help' }
  | { kind: 'settings' }
  | { kind: 'unsupported'; what: string }
  | { kind: 'unknown'; text: string }

/** What a command needs turned on to work. */
export function requiredControl(a: Action): 'voiceCommands' | 'dictation' | 'numbersGrid' | null {
  switch (a.kind) {
    case 'dictation':
      return 'dictation'
    case 'grid':
    case 'numbers':
    case 'hideOverlay':
      return 'numbersGrid'
    case 'listening':
    case 'device':
    case 'cancel':
    case 'help':
    case 'settings':
      return null
    default:
      return 'voiceCommands'
  }
}

type Platform = NodeJS.Platform

interface Shortcut {
  win: string | null
  mac: string | null
  label: string
}

/** Named shortcuts. `mod` is Ctrl on Windows and Cmd on macOS. */
const SHORTCUTS: Record<string, Shortcut> = {
  copy: { win: 'mod+c', mac: 'mod+c', label: 'Copy' },
  paste: { win: 'mod+v', mac: 'mod+v', label: 'Paste' },
  cut: { win: 'mod+x', mac: 'mod+x', label: 'Cut' },
  undo: { win: 'mod+z', mac: 'mod+z', label: 'Undo' },
  redo: { win: 'mod+y', mac: 'mod+shift+z', label: 'Redo' },
  selectAll: { win: 'mod+a', mac: 'mod+a', label: 'Select all' },
  save: { win: 'mod+s', mac: 'mod+s', label: 'Save' },
  find: { win: 'mod+f', mac: 'mod+f', label: 'Find' },
  print: { win: 'mod+p', mac: 'mod+p', label: 'Print' },
  newTab: { win: 'mod+t', mac: 'mod+t', label: 'New tab' },
  closeTab: { win: 'mod+w', mac: 'mod+w', label: 'Close tab' },
  reopenTab: { win: 'mod+shift+t', mac: 'mod+shift+t', label: 'Reopen tab' },
  nextTab: { win: 'ctrl+tab', mac: 'ctrl+tab', label: 'Next tab' },
  previousTab: { win: 'ctrl+shift+tab', mac: 'ctrl+shift+tab', label: 'Previous tab' },
  refresh: { win: 'f5', mac: 'mod+r', label: 'Refresh' },
  back: { win: 'alt+left', mac: 'mod+leftBracket', label: 'Back' },
  forward: { win: 'alt+right', mac: 'mod+rightBracket', label: 'Forward' },
  zoomIn: { win: 'mod+equals', mac: 'mod+equals', label: 'Zoom in' },
  zoomOut: { win: 'mod+minus', mac: 'mod+minus', label: 'Zoom out' },
  zoomReset: { win: 'mod+0', mac: 'mod+0', label: 'Reset zoom' },
  newWindow: { win: 'mod+n', mac: 'mod+n', label: 'New window' },
  closeWindow: { win: 'alt+f4', mac: 'mod+w', label: 'Close window' },
  quitApp: { win: 'alt+f4', mac: 'mod+q', label: 'Quit app' },
  minimize: { win: 'meta+down', mac: 'mod+m', label: 'Minimize' },
  maximize: { win: 'meta+up', mac: 'ctrl+mod+f', label: 'Maximize' },
  switchApp: { win: 'alt+tab', mac: 'mod+tab', label: 'Switch app' },
  showDesktop: { win: 'meta+d', mac: 'f11', label: 'Show desktop' },
  start: { win: 'meta', mac: 'mod+space', label: 'Start' },
  addressBar: { win: 'mod+l', mac: 'mod+l', label: 'Address bar' },
  volumeUp: { win: 'volumeUp', mac: 'volumeUp', label: 'Volume up' },
  volumeDown: { win: 'volumeDown', mac: 'volumeDown', label: 'Volume down' },
  mute: { win: 'volumeMute', mac: 'volumeMute', label: 'Mute' },
  playPause: { win: 'playPause', mac: 'playPause', label: 'Play or pause' },
  nextTrack: { win: 'nextTrack', mac: 'nextTrack', label: 'Next track' },
  previousTrack: { win: 'prevTrack', mac: 'prevTrack', label: 'Previous track' }
}

/** Phrases for each shortcut, after normalising. */
const SHORTCUT_PHRASES: Array<[RegExp, keyof typeof SHORTCUTS]> = [
  [/^(copy|copy that|copy this|copy it)$/, 'copy'],
  [/^(paste|paste that|paste it)$/, 'paste'],
  [/^(cut|cut that|cut it)$/, 'cut'],
  [/^(undo|undo that)$/, 'undo'],
  [/^(redo|redo that)$/, 'redo'],
  [/^select (all|everything)$/, 'selectAll'],
  [/^(save|save it|save this|save file)$/, 'save'],
  [/^(find|find on page|search (the|this) page)$/, 'find'],
  [/^print( this| page)?$/, 'print'],
  [/^(new tab|open (a )?new tab)$/, 'newTab'],
  [/^close (the |this )?tab$/, 'closeTab'],
  [/^(reopen|restore) (the |closed |last )*tab$/, 'reopenTab'],
  [/^(next tab|switch tab)$/, 'nextTab'],
  [/^(previous|last) tab$/, 'previousTab'],
  [/^(refresh|reload)( (the |this )?page)?$/, 'refresh'],
  [/^go back$|^back$/, 'back'],
  [/^go forward$|^forward$/, 'forward'],
  [/^zoom in$/, 'zoomIn'],
  [/^zoom out$/, 'zoomOut'],
  [/^(reset zoom|zoom reset|actual size)$/, 'zoomReset'],
  [/^(new window|open (a )?new window)$/, 'newWindow'],
  [/^close (the |this )?window$/, 'closeWindow'],
  [/^(quit|close) (the |this )?(app|application|program)$/, 'quitApp'],
  [/^minimi[sz]e( (the |this )?window)?$/, 'minimize'],
  [/^maximi[sz]e( (the |this )?window)?$/, 'maximize'],
  [/^(switch (apps?|windows?)|alt tab|next (app|window))$/, 'switchApp'],
  [/^show (the )?desktop$/, 'showDesktop'],
  [/^(open )?(the )?start( menu)?$|^(open )?spotlight$/, 'start'],
  [/^(go to )?(the )?address bar$/, 'addressBar'],
  [/^(turn )?(the )?volume up$|^louder$/, 'volumeUp'],
  [/^(turn )?(the )?volume down$|^quieter$/, 'volumeDown'],
  [/^(mute|unmute)( (the )?(sound|volume|audio))?$/, 'mute'],
  [/^(play|pause|resume|play pause)( (the )?(music|video|song))?$/, 'playPause'],
  [/^(next|skip) (track|song)$/, 'nextTrack'],
  [/^previous (track|song)$/, 'previousTrack']
]

/** Spoken key names for "press …". */
const SPOKEN_KEYS: Record<string, KeyName> = {
  enter: 'enter', return: 'enter', escape: 'escape', esc: 'escape', tab: 'tab', space: 'space', spacebar: 'space',
  'space bar': 'space', backspace: 'backspace', 'back space': 'backspace', delete: 'delete', up: 'up', down: 'down',
  left: 'left', right: 'right', 'up arrow': 'up', 'down arrow': 'down', 'left arrow': 'left', 'right arrow': 'right',
  'arrow up': 'up', 'arrow down': 'down', 'arrow left': 'left', 'arrow right': 'right', home: 'home', end: 'end',
  'page up': 'pageUp', 'page down': 'pageDown', minus: 'minus', dash: 'minus', equals: 'equals', plus: 'equals',
  comma: 'comma', period: 'period', dot: 'period', slash: 'slash'
}

const SPOKEN_MODS: Record<string, Modifier> = {
  control: 'ctrl', ctrl: 'ctrl', alt: 'alt', option: 'alt', shift: 'shift', command: 'meta', cmd: 'meta',
  windows: 'meta', win: 'meta', super: 'meta'
}

/** Letters as they are often transcribed: "press control see" means Ctrl+C. */
const LETTER_SOUNDS: Record<string, string> = {
  ay: 'a', bee: 'b', be: 'b', see: 'c', sea: 'c', dee: 'd', ee: 'e', ef: 'f', eff: 'f', gee: 'g', aitch: 'h',
  eye: 'i', jay: 'j', kay: 'k', el: 'l', em: 'm', en: 'n', oh: 'o', pee: 'p', queue: 'q', cue: 'q', are: 'r',
  ar: 'r', es: 's', ess: 's', tee: 't', tea: 't', you: 'u', vee: 'v', why: 'y', zed: 'z', zee: 'z',
  'double you': 'w', ex: 'x'
}

const SITES: Record<string, string> = {
  youtube: 'https://www.youtube.com',
  google: 'https://www.google.com',
  gmail: 'https://mail.google.com',
  'google docs': 'https://docs.google.com',
  'google drive': 'https://drive.google.com',
  netflix: 'https://www.netflix.com',
  wikipedia: 'https://www.wikipedia.org',
  github: 'https://github.com',
  chatgpt: 'https://chatgpt.com',
  'chat gpt': 'https://chatgpt.com',
  claude: 'https://claude.ai',
  whatsapp: 'https://web.whatsapp.com',
  'whatsapp web': 'https://web.whatsapp.com'
}

function amountOf(t: string): { amount: Amount; rest: string } {
  const m = t.match(/^(.*?)\s*\b(a lot|lots|way|much|more|far|a little|a bit|slightly|little)$/)
  if (!m) return { amount: 'normal', rest: t }
  const word = m[2]!
  const amount: Amount = /little|bit|slightly/.test(word) ? 'small' : 'large'
  return { amount, rest: m[1]!.trim() }
}

function chord(spec: string, platform: Platform): Chord {
  const c = parseChord(spec, platform)
  if (!c) throw new Error(`Bad shortcut ${spec}`)
  return c
}

function spokenChord(words: string): Chord | null {
  const tokens = words.split(' ').filter(Boolean)
  const mods: Modifier[] = []
  while (tokens.length > 1 && tokens[0]! in SPOKEN_MODS) {
    const m = SPOKEN_MODS[tokens.shift()!]!
    if (!mods.includes(m)) mods.push(m)
  }
  const rest = tokens.join(' ')
  const key: KeyName | undefined =
    SPOKEN_KEYS[rest] ??
    (/^[a-z]$/.test(rest) ? (rest as KeyName) : undefined) ??
    (/^[0-9]$/.test(rest) ? (rest as KeyName) : undefined) ??
    (/^f([1-9]|1[0-2])$/.test(rest.replace(' ', '')) ? (rest.replace(' ', '') as KeyName) : undefined) ??
    (LETTER_SOUNDS[rest] as KeyName | undefined)
  if (!key) {
    // "press control" alone presses the modifier.
    if (tokens.length === 1 && rest in SPOKEN_MODS) return { key: SPOKEN_MODS[rest]!, mods }
    return null
  }
  return { key, mods }
}

const label = (c: Chord): string =>
  [...c.mods, c.key].map((k) => (k.length === 1 ? k.toUpperCase() : k[0]!.toUpperCase() + k.slice(1))).join('+')

/** Remove polite padding: "please", "can you", "could you", trailing "please". */
function stripPolite(t: string): string {
  return t
    .replace(/^(please |can you |could you |would you |will you |now )+/, '')
    .replace(/( please| for me| now)+$/, '')
    .trim()
}

/**
 * Parse a command. `raw` is what followed the wake word, as recognised (with punctuation);
 * text to type is taken from it so capitals and punctuation survive.
 */
export function parseCommand(raw: string, platform: Platform): Action {
  const t = stripPolite(normalize(raw))
  if (!t) return { kind: 'unknown', text: raw.trim() }

  // Typing keeps the original text.
  const typed = raw.trim().match(/^(?:please\s+)?(?:type|write|enter the text)\b[\s,:]*(.+)$/i)
  if (typed) return { kind: 'type', text: typed[1]!.replace(/[.]$/, '').trim() }

  // Clicking
  if (/^(left )?click( (that|it|this|here|there))?$/.test(t)) return { kind: 'click', button: 'left', count: 1 }
  if (/^double click( (that|it|this|here|there))?$/.test(t)) return { kind: 'click', button: 'left', count: 2 }
  if (/^right click( (that|it|this|here|there))?$/.test(t)) return { kind: 'click', button: 'right', count: 1 }
  if (/^(hold click|press and hold|mouse down|hold (the )?mouse|start drag(ging)?|drag)$/.test(t)) return { kind: 'mouseDown' }
  if (/^(release|let go|drop( it)?|mouse up|stop drag(ging)?|release (the )?mouse)$/.test(t)) return { kind: 'mouseUp' }

  // Scrolling
  const scroll = t.match(/^scroll( (up|down|left|right))?(.*)$/)
  if (scroll) {
    const { times, rest } = takeRepeat(scroll[3]!.trim())
    const { amount } = amountOf(rest)
    if (/to the (top|beginning)|^top$/.test(rest)) return press(chord('home', platform), 1, 'Top')
    if (/to the (bottom|end)|^bottom$/.test(rest)) return press(chord('end', platform), 1, 'Bottom')
    return { kind: 'scroll', direction: (scroll[2] as Direction | undefined) ?? 'down', amount, times }
  }
  if (/^(go to |back to )?(the )?top( of (the )?page)?$/.test(t)) return press(chord('home', platform), 1, 'Top')
  if (/^(go to )?(the )?bottom( of (the )?page)?$/.test(t)) return press(chord('end', platform), 1, 'Bottom')
  const page = t.match(/^page (up|down)(.*)$/)
  if (page) {
    const { times } = takeRepeat(page[2]!.trim())
    return press(chord(page[1] === 'up' ? 'pageUp' : 'pageDown', platform), times, `Page ${page[1]}`)
  }

  // Moving the cursor
  const move = t.match(/^(move|go|nudge)( the)?( mouse| cursor| pointer)? (up|down|left|right)(.*)$/)
  if (move && (move[3] || move[1] !== 'go')) {
    return { kind: 'moveCursor', direction: move[4] as Direction, amount: amountOf(move[5]!.trim()).amount }
  }

  // Dictation, overlay, listening
  if (/^(start|begin) (typing|dictation|dictating)$|^dictate$|^dictation( on)?$/.test(t)) return { kind: 'dictation', on: true }
  if (/^(stop|end|finish) (typing|dictation|dictating)$|^dictation off$/.test(t)) return { kind: 'dictation', on: false }
  // "Showed grid" and "shows numbers" are common mishearings.
  if (/^((show|showed|shows|open) )?(the )?(mouse )?grid$/.test(t)) return { kind: 'grid' }
  if (/^((show|showed|shows) )?(the )?numbers$|^number (mode|labels)$/.test(t)) return { kind: 'numbers' }
  if (/^(hide|close|remove) (the )?(grid|numbers|labels)$/.test(t)) return { kind: 'hideOverlay' }
  if (/^(stop|pause) listening$|^go to sleep$|^sleep$/.test(t)) return { kind: 'listening', on: false }
  if (/^(start|resume) listening$|^wake up$/.test(t)) return { kind: 'listening', on: true }
  {
    // "camera off", "turn off the camera", "switch the microphone off", "close the mic"
    const m =
      t.match(/^(?:turn |switch )?(?:the )?(camera|webcam|microphone|mic) (off|on)$/) ??
      t.match(/^(?:turn|switch) (off|on) (?:the )?(camera|webcam|microphone|mic)$/)
    const closed = t.match(/^(?:close|stop|disable) (?:the )?(camera|webcam|microphone|mic)$/)
    if (m || closed) {
      const [what, state] = m ? (/^(off|on)$/.test(m[1]!) ? [m[2]!, m[1]!] : [m[1]!, m[2]!]) : [closed![1]!, 'off']
      return { kind: 'device', device: /camera|webcam/.test(what) ? 'camera' : 'microphone', on: state === 'on' }
    }
  }
  if (/^(cancel|never ?mind|stop|forget it|abort)$/.test(t)) return { kind: 'cancel' }
  if (/^(help|what can i say|show (me )?(the )?commands|commands)$/.test(t)) return { kind: 'help' }
  // "Open Windows settings" falls through to opening an app; plain "settings" means Rector's.
  if (/^(open )?(rector )?settings$/.test(t)) return { kind: 'settings' }

  // Keys
  const pressed = t.match(/^(press|hit|tap|push|key)\s+(.+)$/)
  if (pressed) {
    const { times, rest } = takeRepeat(pressed[2]!)
    const c = spokenChord(rest.replace(/^the /, '').replace(/ key$/, ''))
    if (c) return press(c, times, label(c))
  }
  {
    const { times, rest } = takeRepeat(t)
    const bare = SPOKEN_KEYS[rest]
    if (bare && ['enter', 'escape', 'tab', 'backspace', 'delete', 'space'].includes(bare) && rest !== 'space') {
      return press({ key: bare, mods: [] }, times, label({ key: bare, mods: [] }))
    }
    if (rest === 'new line' || rest === 'next line') return press({ key: 'enter', mods: [] }, times, 'Enter')
  }

  // Named shortcuts
  {
    const { times, rest } = takeRepeat(t)
    for (const [re, name] of SHORTCUT_PHRASES) {
      if (!re.test(rest)) continue
      const s = SHORTCUTS[name]!
      const spec = platform === 'darwin' ? s.mac : s.win
      if (!spec) return { kind: 'unsupported', what: s.label }
      return press(chord(spec, platform), times, s.label)
    }
  }

  // Search and open
  const search = t.match(/^(search (the web |google |online )?for|google|look up) (.+)$/)
  if (search) {
    const query = raw.trim().replace(/^.*?\b(?:search(?: the web| google| online)? for|google|look up)\b[\s,:]*/i, '')
    return { kind: 'search', query: query.replace(/[.?!]$/, '').trim() || search[3]! }
  }
  const open = t.match(/^(open|launch|start|go to|switch to) (.+)$/)
  if (open && !/ and | then /.test(open[2]!)) {
    const target = open[2]!.replace(/^(the |my )/, '').replace(/ (app|application|website|site)$/, '').trim()
    const site = SITES[target] ?? (/^[a-z0-9-]+(\.[a-z0-9-]+)*\.(com|org|net|edu|io|ai|co|in|uk|dev|app)$/.test(target.replace(/ dot /g, '.')) ? `https://${target.replace(/ dot /g, '.')}` : undefined)
    return site ? { kind: 'open', target, url: site } : { kind: 'open', target }
  }

  return { kind: 'unknown', text: raw.trim().replace(/[.]$/, '') }
}

function press(c: Chord, times: number, labelText: string): Action {
  return { kind: 'press', chord: c, times, label: labelText }
}

/** While numbers or the grid are on screen: "5", "click 12", "right click 3", "cancel". */
export type OverlayCommand =
  /** verb: a click word was said ("click 5"), not just the number. On the grid a bare number zooms in. */
  | { kind: 'pick'; n: number; button: 'left' | 'right'; count: 1 | 2; verb: boolean }
  | { kind: 'click'; button: 'left' | 'right'; count: 1 | 2 }
  | { kind: 'back' }
  | { kind: 'hide' }

export function parseOverlayCommand(raw: string): OverlayCommand | null {
  const t = normalize(raw)
  if (!t) return null
  if (/^(cancel|close|hide|stop|never ?mind|escape|exit|done|hide (the )?(grid|numbers))$/.test(t)) return { kind: 'hide' }
  if (/^(back|go back|undo|zoom out|up)$/.test(t)) return { kind: 'back' }
  const m = t.match(/^(?:(click|left click|double click|right click|number|pick|choose|select)\s+)?(?:number\s+)?(.+)$/)
  if (m) {
    const n = parseNumber(m[2]!, true)
    if (n !== null && n > 0) {
      const verb = m[1] ?? ''
      return {
        kind: 'pick',
        n,
        button: verb === 'right click' ? 'right' : 'left',
        count: verb === 'double click' ? 2 : 1,
        verb: /click/.test(verb)
      }
    }
  }
  if (/^(left )?click( (it|that|here|there))?$/.test(t)) return { kind: 'click', button: 'left', count: 1 }
  if (/^double click( (it|that|here|there))?$/.test(t)) return { kind: 'click', button: 'left', count: 2 }
  if (/^right click( (it|that|here|there))?$/.test(t)) return { kind: 'click', button: 'right', count: 1 }
  return null
}

/** For confirmations: yes, no, or neither. */
export function parseYesNo(raw: string): boolean | null {
  const t = normalize(raw)
  if (/^(yes|yeah|yep|yup|sure|ok|okay|do it|go ahead|confirm|correct|please do|yes please)$/.test(t)) return true
  if (/^(no|nope|nah|don't|do not|cancel|stop|never ?mind|no thanks|don't do it)$/.test(t)) return false
  return null
}
