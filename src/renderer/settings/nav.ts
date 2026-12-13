// Pages and the "Find a setting" index.
import type { AppInfo, TrackerStatus, VoiceStatus } from '@shared/ipc'
import type { Settings } from '@shared/settings'
import type { Words } from './copy'

export type PageId = 'controls' | 'handMouse' | 'headFace' | 'voice' | 'privacy' | 'general' | 'help'

export const PAGE_IDS: readonly PageId[] = ['controls', 'handMouse', 'headFace', 'voice', 'privacy', 'general', 'help']

export function pageTitle(page: PageId, mac: boolean): string {
  switch (page) {
    case 'controls':
      return 'Controls'
    case 'handMouse':
      return 'Hand mouse'
    case 'headFace':
      return mac ? 'Head & Face' : 'Head and face'
    case 'voice':
      return 'Voice'
    case 'privacy':
      return mac ? 'Privacy & Permissions' : 'Privacy'
    case 'general':
      return 'General'
    case 'help':
      return 'How to use'
  }
}

/** Everything a page needs. */
export interface PageProps {
  settings: Settings
  save: (next: Settings) => void
  info: AppInfo | null
  status: TrackerStatus
  voice: VoiceStatus
  words: Words
  mac: boolean
  go: (page: PageId, anchor?: string) => void
  /** Go through the welcome again. */
  showWelcome: () => void
}

interface SearchEntry {
  page: PageId
  anchor: string
  title: string
  /** Extra words people might type. */
  also?: string
  macOnly?: boolean
}

const INDEX: readonly SearchEntry[] = [
  { page: 'controls', anchor: 'handMouse', title: 'Hand mouse', also: 'camera finger pointer cursor' },
  { page: 'controls', anchor: 'headMouse', title: 'Head mouse', also: 'face nose pointer cursor' },
  { page: 'controls', anchor: 'numbersGrid', title: 'Numbers and grid', also: 'show numbers voice click' },
  { page: 'controls', anchor: 'voiceCommands', title: 'Voice commands', also: 'speak talk say' },
  { page: 'controls', anchor: 'dictation', title: 'Dictation', also: 'type typing wispr flow speech' },
  { page: 'controls', anchor: 'faceClicks', title: 'Face clicks', also: 'mouth eyebrows' },
  { page: 'handMouse', anchor: 'camera', title: 'Camera', also: 'webcam video preview box' },
  { page: 'handMouse', anchor: 'camera', title: 'Reset position', also: 'recenter center box' },
  { page: 'handMouse', anchor: 'cameraView', title: 'Camera view', also: 'show camera view window corner see myself picture floating' },
  { page: 'handMouse', anchor: 'cameraViewSize', title: 'Camera view size', also: 'bigger smaller resize window' },
  { page: 'handMouse', anchor: 'movement', title: 'Movement style', also: 'trackpad point relative absolute' },
  { page: 'handMouse', anchor: 'speed', title: 'Speed', also: 'fast slow sensitivity tired arm' },
  { page: 'handMouse', anchor: 'hand', title: 'Hand', also: 'left right handed' },
  { page: 'handMouse', anchor: 'smoothing', title: 'Smoothing', also: 'shaky jitter delay' },
  { page: 'handMouse', anchor: 'area', title: 'Hand area', also: 'box point size' },
  { page: 'handMouse', anchor: 'pinchIndex', title: 'Pinch thumb and index finger', also: 'click gesture' },
  { page: 'handMouse', anchor: 'pinchMiddle', title: 'Pinch thumb and middle finger', also: 'right-click gesture' },
  { page: 'handMouse', anchor: 'pinchHold', title: 'Pinch and hold', also: 'drag gesture' },
  { page: 'handMouse', anchor: 'twoFingers', title: 'Raise two fingers and move', also: 'scroll gesture' },
  { page: 'handMouse', anchor: 'fist', title: 'Make a fist', also: 'pause gesture' },
  { page: 'headFace', anchor: 'headSpeed', title: 'Head mouse speed', also: 'fast slow sensitivity' },
  { page: 'headFace', anchor: 'headSmoothing', title: 'Head mouse smoothing', also: 'shaky jitter' },
  { page: 'headFace', anchor: 'dwell', title: 'Dwell click', also: 'hold still click hover' },
  { page: 'headFace', anchor: 'mouth', title: 'Open mouth', also: 'face click' },
  { page: 'headFace', anchor: 'eyebrows', title: 'Raise eyebrows', also: 'face right-click' },
  { page: 'headFace', anchor: 'sensitivity', title: 'Face click sensitivity', also: 'expression threshold' },
  { page: 'voice', anchor: 'startListening', title: 'Start listening', also: 'hold key push to talk' },
  { page: 'voice', anchor: 'wakeWord', title: 'Wake word', also: 'hey rector' },
  { page: 'voice', anchor: 'holdKey', title: 'Hold key', also: 'right ctrl alt option push to talk' },
  { page: 'voice', anchor: 'commands', title: 'What you can say', also: 'commands help list examples' },
  { page: 'voice', anchor: 'dictationTips', title: 'Dictation', also: 'typing new line scratch that' },
  { page: 'voice', anchor: 'microphone', title: 'Microphone', also: 'mic audio input' },
  { page: 'voice', anchor: 'freeze', title: 'Freeze cursor while I talk', also: 'pointer' },
  { page: 'voice', anchor: 'aiHelper', title: 'AI helper', also: 'claude code codex chatgpt' },
  { page: 'voice', anchor: 'confirm', title: 'Confirm risky actions', also: 'safety ask delete send' },
  { page: 'privacy', anchor: 'cameraSwitch', title: 'Use camera', also: 'camera off on turn off close webcam' },
  { page: 'privacy', anchor: 'microphoneSwitch', title: 'Use microphone', also: 'microphone mic off on turn off mute' },
  { page: 'privacy', anchor: 'cameraPrivacy', title: 'Camera privacy', also: 'video' },
  { page: 'privacy', anchor: 'voicePrivacy', title: 'What leaves this computer', also: 'microphone data cloud' },
  { page: 'privacy', anchor: 'accessibility', title: 'Accessibility access', also: 'permission', macOnly: true },
  { page: 'general', anchor: 'startAtLogin', title: 'Start at sign-in', also: 'login startup boot open' },
  { page: 'general', anchor: 'version', title: 'Version', also: 'about' },
  { page: 'general', anchor: 'quit', title: 'Quit Rector', also: 'exit close stop' },
  { page: 'help', anchor: 'welcome', title: 'Welcome tour', also: 'help tutorial guide start setup practise practice learn how to use' },
  { page: 'help', anchor: 'welcome', title: 'How to use', also: 'help gestures commands troubleshooting not working' }
]

export interface SearchResult {
  page: PageId
  anchor: string
  title: string
}

export function searchSettings(query: string, mac: boolean): SearchResult[] {
  const terms = query.toLowerCase().split(/\s+/).filter(Boolean)
  if (terms.length === 0) return []
  return INDEX.filter((e) => !e.macOnly || mac)
    .filter((e) => {
      const hay = `${e.title} ${e.also ?? ''} ${pageTitle(e.page, mac)}`.toLowerCase()
      return terms.every((t) => hay.includes(t))
    })
    .map(({ page, anchor, title }) => ({
      page,
      anchor,
      title: title === 'Start at sign-in' && mac ? 'Start at login' : title
    }))
}
