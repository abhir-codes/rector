import { describe, expect, it } from 'vitest'
import {
  AVAILABLE_CONTROLS,
  CONTROL_IDS,
  DEFAULT_SETTINGS,
  type Settings,
  activeControls,
  isWaiting,
  needsCamera,
  needsMicrophone,
  normalizeSettings,
  replaceControl,
  toggleControl,
  withDevice
} from './settings'

// The rules don't depend on which controls are built yet, so tests that need
// several available controls build settings directly.
function withOn(...ids: Array<keyof Settings['controls']>): Settings {
  const controls = { ...DEFAULT_SETTINGS.controls }
  for (const k of Object.keys(controls) as Array<keyof typeof controls>) controls[k] = ids.includes(k)
  return { ...DEFAULT_SETTINGS, controls }
}

describe('toggleControl', () => {
  it('turns a control off', () => {
    const r = toggleControl(withOn('handMouse'), 'handMouse', false)
    expect(r.kind).toBe('ok')
    if (r.kind === 'ok') expect(activeControls(r.settings)).toEqual([])
  })

  it('refuses controls that are not available', () => {
    const onlyHand = new Set(['handMouse'] as const)
    expect(toggleControl(withOn(), 'headMouse', true, onlyHand)).toEqual({ kind: 'unavailable' })
  })

  it('every control is available in this build', () => {
    expect([...AVAILABLE_CONTROLS].sort()).toEqual([...CONTROL_IDS].sort())
  })

  it('turns an available control on when there is room', () => {
    const r = toggleControl(withOn(), 'handMouse', true)
    expect(r.kind).toBe('ok')
    if (r.kind === 'ok') expect(r.settings.controls.handMouse).toBe(true)
  })

  it('does not mutate the input', () => {
    const s = withOn()
    toggleControl(s, 'handMouse', true)
    expect(s.controls.handMouse).toBe(false)
  })
})

describe('rules once every control is built', () => {
  const ALL = new Set(CONTROL_IDS)

  it('blocks Head mouse while Hand mouse is on', () => {
    expect(toggleControl(withOn('handMouse'), 'headMouse', true, ALL)).toEqual({ kind: 'conflict', with: 'handMouse' })
    expect(toggleControl(withOn('headMouse'), 'handMouse', true, ALL)).toEqual({ kind: 'conflict', with: 'headMouse' })
  })

  it('allows two controls together', () => {
    const r = toggleControl(withOn('handMouse'), 'voiceCommands', true, ALL)
    expect(r.kind).toBe('ok')
    if (r.kind === 'ok') expect(activeControls(r.settings)).toEqual(['handMouse', 'voiceCommands'])
  })

  it('asks which to replace when two are already on', () => {
    expect(toggleControl(withOn('handMouse', 'voiceCommands'), 'dictation', true, ALL)).toEqual({
      kind: 'needsReplace',
      candidates: ['handMouse', 'voiceCommands']
    })
  })

  it('replaces the chosen control', () => {
    const r = replaceControl(withOn('handMouse', 'voiceCommands'), 'dictation', 'handMouse', ALL)
    expect(r.kind).toBe('ok')
    if (r.kind === 'ok') expect(activeControls(r.settings)).toEqual(['voiceCommands', 'dictation'])
  })

  it('swapping Hand mouse for Head mouse works through replace', () => {
    const r = replaceControl(withOn('handMouse', 'voiceCommands'), 'headMouse', 'handMouse', ALL)
    expect(r.kind).toBe('ok')
    if (r.kind === 'ok') expect(activeControls(r.settings)).toEqual(['headMouse', 'voiceCommands'])
  })
})

describe('normalizeSettings', () => {
  it('returns defaults for garbage', () => {
    expect(normalizeSettings(null)).toEqual(DEFAULT_SETTINGS)
    expect(normalizeSettings('nope')).toEqual(DEFAULT_SETTINGS)
  })

  it('clamps numbers and rejects unknown enum values', () => {
    const s = normalizeSettings({
      handMouse: { smoothing: 7, area: 0, hand: 'tentacle', gestures: { pinchIndex: 'explode' } }
    })
    expect(s.handMouse.smoothing).toBe(1)
    expect(s.handMouse.area).toBe(0.2)
    expect(s.handMouse.hand).toBe('right')
    expect(s.handMouse.gestures.pinchIndex).toBe('click')
  })

  it('switches off controls that are not available', () => {
    const onlyHand = new Set(['handMouse'] as const)
    const s = normalizeSettings({ controls: { headMouse: true, voiceCommands: true } }, onlyHand)
    expect(s.controls.headMouse).toBe(false)
    expect(s.controls.voiceCommands).toBe(false)
  })

  it('moves the camera choice from older settings files', () => {
    expect(normalizeSettings({ handMouse: { cameraId: 'cam-1' } }).general.cameraId).toBe('cam-1')
    expect(normalizeSettings({ general: { cameraId: 'cam-2' }, handMouse: { cameraId: 'cam-1' } }).general.cameraId).toBe('cam-2')
  })

  it('fills in settings added in later builds', () => {
    const s = normalizeSettings({ handMouse: { smoothing: 0.3 } })
    expect(s.handMouse.movement).toBe('relative')
    expect(s.headMouse).toEqual(DEFAULT_SETTINGS.headMouse)
    expect(s.faceClicks).toEqual(DEFAULT_SETTINGS.faceClicks)
    expect(s.voice.holdKey).toBe('rightCtrl')
  })

  it('never leaves conflicting or too many controls on', () => {
    const s = normalizeSettings({ controls: { handMouse: true, headMouse: true } })
    expect(s.controls.handMouse && s.controls.headMouse).toBe(false)
    expect(activeControls(s).length).toBeLessThanOrEqual(2)
  })

  it('trims and caps the wake word', () => {
    expect(normalizeSettings({ voice: { wakeWord: '   ' } }).voice.wakeWord).toBe('Hey Rector')
    expect(normalizeSettings({ voice: { wakeWord: ' Hi there ' } }).voice.wakeWord).toBe('Hi there')
  })
})

describe('camera and microphone switches', () => {
  it('are on by default and survive a reload', () => {
    expect(DEFAULT_SETTINGS.general.cameraOn).toBe(true)
    expect(DEFAULT_SETTINGS.general.microphoneOn).toBe(true)
    const off = withDevice(withDevice(DEFAULT_SETTINGS, 'camera', false), 'microphone', false)
    const reloaded = normalizeSettings(JSON.parse(JSON.stringify(off)))
    expect(reloaded.general.cameraOn).toBe(false)
    expect(reloaded.general.microphoneOn).toBe(false)
  })

  it('hold back only the controls that need the switched-off device', () => {
    const s = withDevice(withOn('handMouse', 'voiceCommands'), 'camera', false)
    expect(isWaiting(s, 'handMouse')).toBe(true)
    expect(isWaiting(s, 'voiceCommands')).toBe(false)
    expect(needsCamera(s)).toBe(false)
    expect(needsMicrophone(s)).toBe(true)
    // The controls themselves stay on, so switching the camera back resumes them.
    expect(s.controls.handMouse).toBe(true)
    expect(needsCamera(withDevice(s, 'camera', true))).toBe(true)
  })

  it('keep the camera closed when no camera control is on', () => {
    expect(needsCamera(withOn('voiceCommands'))).toBe(false)
    expect(needsMicrophone(withOn('handMouse'))).toBe(false)
  })
})

describe('hold-to-talk key', () => {
  it('defaults to a key every keyboard has', () => {
    // MacBook keyboards have no right Control key.
    expect(normalizeSettings({}, undefined, 'darwin').voice.holdKey).toBe('rightAlt')
    expect(normalizeSettings({}, undefined, 'win32').voice.holdKey).toBe('rightCtrl')
  })

  it('keeps Right Command on a Mac but not on Windows', () => {
    expect(normalizeSettings({ voice: { holdKey: 'rightMeta' } }, undefined, 'darwin').voice.holdKey).toBe('rightMeta')
    expect(normalizeSettings({ voice: { holdKey: 'rightMeta' } }, undefined, 'win32').voice.holdKey).toBe('rightCtrl')
  })
})
