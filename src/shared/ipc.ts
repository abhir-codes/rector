// Messages passed between the main process and Rector's windows:
// settings (visible), tracker (hidden, camera), listener (hidden, microphone),
// voice bar and overlay (click-through, always on top), and the optional camera view.
import type { FaceClickSettings, HandMouseSettings, HeadMouseSettings, Settings } from './settings'

export type MouseButton = 'left' | 'right'

/** What the trackers ask the main process to do with the real mouse. */
export type PointerCommand =
  /** Normalised position (0–1) on the primary display. */
  | { type: 'move'; x: number; y: number }
  /** Relative move, in screen widths (dx) and screen heights (dy). */
  | { type: 'moveBy'; dx: number; dy: number }
  | { type: 'button'; button: MouseButton; action: 'down' | 'up' }
  | { type: 'click'; button: MouseButton; count: 1 | 2 }
  /** Scroll amount in wheel notches. Positive scrolls up, or left when horizontal. */
  | { type: 'scroll'; notches: number; horizontal?: boolean }

export type TrackerState = 'off' | 'starting' | 'running' | 'paused' | 'error'

export interface TrackerStatus {
  state: TrackerState
  handVisible: boolean
  faceVisible: boolean
  fps: number
  /** Human-readable reason when state is 'error'. */
  error?: string
  errorKind?: 'cameraBlocked' | 'noCamera' | 'cameraBusy' | 'crashed' | 'other'
}

export const TRACKER_OFF: TrackerStatus = { state: 'off', handVisible: false, faceVisible: false, fps: 0 }

export interface Rect {
  x: number
  y: number
  w: number
  h: number
}

/** What the tracker sees, for the settings window and the camera view. All coordinates are mirrored, 0–1. */
export interface PreviewFrame {
  /** Camera frame width / height. */
  aspect: number
  /** A small mirrored JPEG of the camera picture. Only sent while the camera view shows the picture. */
  image?: Uint8Array | null
  hand: {
    points: Array<[number, number]> | null
    /** The point Rector follows. */
    anchor: [number, number] | null
    /** Point style only: the box that maps to the screen. */
    area: Rect | null
  } | null
  face: {
    outline: Array<[number, number]> | null
    /** The point Rector follows. */
    anchor: [number, number] | null
    /** 0–1 how far each click expression is, and where it triggers. */
    mouth: number
    brows: number
    threshold: number
  } | null
}

export interface TrackerConfig {
  hand: HandMouseSettings | null
  head: HeadMouseSettings | null
  faceClicks: FaceClickSettings | null
  cameraId: string | null
  /** Width / height of the display being controlled. */
  screenAspect: number
  /** Whether the settings window or the camera view wants preview frames. */
  preview: boolean
  /** Whether preview frames should carry the camera picture (camera view only). */
  picture: boolean
}

export const trackerEnabled = (c: TrackerConfig): boolean => !!(c.hand || c.head || c.faceClicks)

export interface HelperAvailability {
  claudeCode: boolean
  codex: boolean
}

export interface AppInfo {
  platform: NodeJS.Platform
  version: string
  /** A built app, rather than `npm run dev` from a terminal. */
  packaged: boolean
  /** Mouse control is simulated and only logged (RECTOR_DRY_RUN=1). */
  dryRun: boolean
  /** Why mouse and keyboard control can't work on this machine, if it can't. */
  driverError: string | null
  /** macOS only: whether Accessibility access has been granted. null elsewhere. */
  accessibilityGranted: boolean | null
  /** macOS only: whether camera access has been granted. null elsewhere. */
  cameraGranted: boolean | null
  /** macOS only: whether microphone access has been granted. null elsewhere. */
  microphoneGranted: boolean | null
  /** macOS only: whether screen recording is allowed (the AI helper needs screenshots). null elsewhere. */
  screenGranted: boolean | null
  /** macOS only: whether "show numbers" may use System Events. 'unknown' until first used. null elsewhere. */
  automation: 'granted' | 'denied' | 'unknown' | null
  /** Everything is paused from the tray menu. */
  paused: boolean
  /** When that pause ends (ms since epoch), or null if it lasts until resumed. */
  pausedUntil: number | null
}

export type SystemSettingsPane = 'camera' | 'accessibility' | 'microphone' | 'screen' | 'automation'

// ---------- Voice ----------

export type VoiceEngineState = 'off' | 'loading' | 'listening' | 'error'

export interface VoiceStatus {
  state: VoiceEngineState
  error?: string
  /** Last thing heard, for the settings page. */
  lastHeard?: string
}

export const VOICE_OFF: VoiceStatus = { state: 'off' }

export interface ListenerConfig {
  enabled: boolean
  microphoneId: string | null
}

/** What the floating voice bar shows. */
export interface VoiceBarState {
  mode: 'hidden' | 'listening' | 'heard' | 'working' | 'typing' | 'confirm' | 'done' | 'error'
  /** Main line, e.g. what was heard or what's happening. */
  text?: string
  /** Second line, e.g. a hint. */
  detail?: string
}

// ---------- Numbers and grid overlay ----------

export type OverlayState =
  | { kind: 'hidden' }
  /** Region in DIP screen coordinates, split into 3×3 numbered cells. */
  | { kind: 'grid'; region: Rect; depth: number }
  /** Numbered targets at DIP screen coordinates. */
  | { kind: 'numbers'; items: Array<{ n: number; x: number; y: number; w: number; h: number }> }
  | { kind: 'loading'; text: string }

// ---------- Bridges ----------

/** API exposed to the settings window by its preload script. */
export interface SettingsBridge {
  readonly platform: NodeJS.Platform
  getAppInfo(): Promise<AppInfo>
  getSettings(): Promise<Settings>
  getStatus(): Promise<TrackerStatus>
  getVoiceStatus(): Promise<VoiceStatus>
  saveSettings(settings: Settings): Promise<Settings>
  detectHelpers(): Promise<HelperAvailability>
  requestAccessibility(): void
  /** macOS: ask for permission to use System Events (for "show numbers"). */
  requestAutomation(): void
  openSystemSettings(pane: SystemSettingsPane): void
  /** macOS: ask for the camera or microphone (the system asks only once; after that, opens System Settings). */
  requestMediaAccess(kind: 'camera' | 'microphone'): void
  /** First-run welcome on macOS: hold the camera and microphone until the welcome has asked for them. */
  setWelcomeHold(hold: boolean): void
  /** Built app only: quit and open again (macOS applies some permissions only after a restart). */
  restart(): void
  quit(): void
  /** End a pause started from the tray menu. */
  resume(): void
  recenterHand(): void
  setPreviewWanted(wanted: boolean): void
  onSettingsChanged(cb: (s: Settings) => void): () => void
  /** Something in AppInfo may have changed (a tray pause, a permission). Fetch it again. */
  onAppInfoChanged(cb: () => void): () => void
  onTrackerStatus(cb: (s: TrackerStatus) => void): () => void
  onVoiceStatus(cb: (s: VoiceStatus) => void): () => void
  onPreview(cb: (f: PreviewFrame) => void): () => void
}

/** API exposed to the hidden tracker window by its preload script. */
export interface TrackerBridge {
  onConfig(cb: (c: TrackerConfig) => void): () => void
  onRecenter(cb: () => void): () => void
  /** The microphone hears speech: an open mouth is talking, not a click. */
  onSpeaking(cb: (speaking: boolean) => void): () => void
  ready(): void
  pointer(cmds: PointerCommand[]): void
  status(s: TrackerStatus): void
  preview(f: PreviewFrame): void
  recentered(center: { x: number; y: number }): void
}

/** API exposed to the hidden microphone window. */
export interface ListenerBridge {
  onConfig(cb: (c: ListenerConfig) => void): () => void
  ready(): void
  /** 16 kHz mono samples. */
  audio(samples: Float32Array): void
  status(s: { state: 'off' | 'starting' | 'running' | 'error'; error?: string }): void
}

/** What the camera view shows besides the picture. */
export interface CameraViewState {
  status: TrackerStatus
  /** Show the camera picture, or the outline only. */
  picture: boolean
  /** Hand mouse is on (the hand is drawn); otherwise the face is. */
  subject: 'hand' | 'face'
  /** The size can still grow or shrink. */
  canGrow: boolean
  canShrink: boolean
}

/** API exposed to the camera view window. */
export interface CameraViewBridge {
  readonly platform: NodeJS.Platform
  onFrame(cb: (f: PreviewFrame) => void): () => void
  onState(cb: (s: CameraViewState) => void): () => void
  ready(): void
  /** Hide the camera view (turns the setting off). */
  close(): void
  /** Bigger (1) or smaller (-1). */
  resize(step: 1 | -1): void
  /** Moving the window by dragging it: screen coordinates of the pointer. */
  drag(phase: 'start' | 'move' | 'end', x: number, y: number): void
}

/** API exposed to the voice bar and overlay windows. */
export interface OverlayBridge {
  readonly platform: NodeJS.Platform
  onVoiceBar(cb: (s: VoiceBarState) => void): () => void
  onOverlay(cb: (s: OverlayState) => void): () => void
  ready(): void
}

export const IPC = {
  appInfo: 'app:info',
  appInfoChanged: 'app:info-changed',
  settingsGet: 'settings:get',
  settingsSave: 'settings:save',
  settingsChanged: 'settings:changed',
  helpersDetect: 'helpers:detect',
  requestAccessibility: 'permissions:accessibility',
  requestAutomation: 'permissions:automation',
  openSystemSettings: 'permissions:open-system-settings',
  trackerStatusGet: 'tracker:status-get',
  quit: 'app:quit',
  resume: 'app:resume',
  recenter: 'hand:recenter',
  recentered: 'hand:recentered',
  previewWanted: 'preview:wanted',
  preview: 'preview:frame',
  trackerConfig: 'tracker:config',
  trackerReady: 'tracker:ready',
  trackerStatus: 'tracker:status',
  pointer: 'tracker:pointer',
  speaking: 'tracker:speaking',
  voiceStatusGet: 'voice:status-get',
  voiceStatus: 'voice:status',
  listenerConfig: 'listener:config',
  listenerReady: 'listener:ready',
  listenerAudio: 'listener:audio',
  listenerStatus: 'listener:status',
  voiceBar: 'overlay:voice-bar',
  overlay: 'overlay:state',
  overlayReady: 'overlay:ready',
  requestMediaAccess: 'permissions:media',
  welcomeHold: 'welcome:hold',
  restart: 'app:restart',
  cameraViewFrame: 'camera-view:frame',
  cameraViewState: 'camera-view:state',
  cameraViewReady: 'camera-view:ready',
  cameraViewClose: 'camera-view:close',
  cameraViewResize: 'camera-view:resize',
  cameraViewDrag: 'camera-view:drag'
} as const
