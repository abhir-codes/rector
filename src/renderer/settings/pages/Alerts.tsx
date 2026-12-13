// Problems that stop Rector from working, with the one action that fixes each.
import {
  CAMERA_CONTROLS,
  CONTROL_LABELS,
  type ControlId,
  VOICE_CONTROLS,
  activeControls,
  needsCamera,
  needsMicrophone,
  withDevice
} from '@shared/settings'
import { Button, InfoBar } from '../ui'
import type { PageProps } from '../nav'

const names = (ids: ControlId[]): string => ids.map((id) => CONTROL_LABELS[id]).join(' and ')

export function Alerts({ settings, save, info, status, voice, words, mac }: PageProps) {
  if (!info) return null
  const active = activeControls(settings)
  const cameraControls = active.filter((id) => CAMERA_CONTROLS.has(id))
  const micControls = active.filter((id) => VOICE_CONTROLS.has(id))
  // Permission and device problems only matter while the device is meant to be open.
  const cameraOn = needsCamera(settings) && !info.paused
  const voiceOn = needsMicrophone(settings) && !info.paused
  const cameraNames = names(cameraControls)
  const openSettings = mac ? 'Open System Settings…' : null
  const bars = []

  if (info.paused) {
    const until = info.pausedUntil
      ? `until ${new Date(info.pausedUntil).toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' })}`
      : 'until you resume'
    bars.push(
      <InfoBar key="paused" action={<Button onClick={() => window.rector.resume()}>Resume</Button>}>
        <strong>Rector is paused {until}</strong>
        <span className="infobar-detail">The camera and microphone are closed and no controls are working.</span>
      </InfoBar>
    )
  }

  if (cameraControls.length && !settings.general.cameraOn) {
    bars.push(
      <InfoBar
        key="cameraOff"
        action={<Button onClick={() => save(withDevice(settings, 'camera', true))}>Turn camera on</Button>}
      >
        <strong>The camera is off</strong>
        <span className="infobar-detail">
          {cameraNames} can’t work until it’s back on.
        </span>
      </InfoBar>
    )
  }

  if (micControls.length && !settings.general.microphoneOn) {
    bars.push(
      <InfoBar
        key="micOff"
        action={<Button onClick={() => save(withDevice(settings, 'microphone', true))}>Turn microphone on</Button>}
      >
        <strong>The microphone is off</strong>
        <span className="infobar-detail">
          {names(micControls)} can’t work until it’s back on.
        </span>
      </InfoBar>
    )
  }

  if (mac && info.accessibilityGranted === false && !info.dryRun) {
    bars.push(
      <InfoBar key="accessibility" kind="warning" action={<Button onClick={() => window.rector.requestAccessibility()}>{openSettings}</Button>}>
        <strong>Allow Accessibility access</strong>
        <span className="infobar-detail">Rector needs it to move the pointer, click, and type.</span>
      </InfoBar>
    )
  }

  if (mac && cameraOn && info.cameraGranted === false) {
    bars.push(
      <InfoBar key="camera" kind="warning" action={<Button onClick={() => window.rector.openSystemSettings('camera')}>{openSettings}</Button>}>
        <strong>Allow camera access</strong>
        <span className="infobar-detail">{cameraNames} needs the camera.</span>
      </InfoBar>
    )
  }

  if (mac && voiceOn && info.microphoneGranted === false) {
    bars.push(
      <InfoBar
        key="microphone"
        kind="warning"
        action={<Button onClick={() => window.rector.openSystemSettings('microphone')}>{openSettings}</Button>}
      >
        <strong>Allow microphone access</strong>
        <span className="infobar-detail">Voice control needs the microphone.</span>
      </InfoBar>
    )
  }

  if (mac && voiceOn && settings.controls.numbersGrid && info.automation === 'denied') {
    bars.push(
      <InfoBar key="automation" kind="warning" action={<Button onClick={() => window.rector.requestAutomation()}>{openSettings}</Button>}>
        <strong>Allow Rector to use System Events</strong>
        <span className="infobar-detail">“Show numbers” needs it to find buttons and links. “Show grid” works without it.</span>
      </InfoBar>
    )
  }

  if (mac && voiceOn && settings.controls.voiceCommands && settings.voice.aiHelper !== 'none' && info.screenGranted === false) {
    bars.push(
      <InfoBar key="screen" kind="warning" action={<Button onClick={() => window.rector.openSystemSettings('screen')}>{openSettings}</Button>}>
        <strong>Allow screen recording for the AI helper</strong>
        <span className="infobar-detail">It needs to see the screen to click the right things. Built-in commands work without it.</span>
      </InfoBar>
    )
  }

  if (info.driverError && !info.dryRun) {
    bars.push(
      <InfoBar key="driver" kind="error">
        <strong>Rector can’t control the {words.cursor} or keyboard on this {words.computer}</strong>
        <span className="infobar-detail">Reinstalling Rector usually fixes this.</span>
      </InfoBar>
    )
  }

  if (cameraOn && status.state === 'error' && status.error && !(mac && info.cameraGranted === false)) {
    const canFix = status.errorKind === 'cameraBlocked'
    bars.push(
      <InfoBar
        key="tracker"
        kind="error"
        action={
          canFix && (
            <Button onClick={() => window.rector.openSystemSettings('camera')}>{openSettings ?? 'Open camera settings'}</Button>
          )
        }
      >
        <strong>{cameraNames} isn’t working</strong>
        <span className="infobar-detail">{status.error}</span>
      </InfoBar>
    )
  }

  if (voiceOn && voice.state === 'error' && !(mac && info.microphoneGranted === false)) {
    const blocked = /blocked/i.test(voice.error ?? '')
    bars.push(
      <InfoBar
        key="voice"
        kind="error"
        action={
          blocked && <Button onClick={() => window.rector.openSystemSettings('microphone')}>{openSettings ?? 'Open microphone settings'}</Button>
        }
      >
        <strong>Voice isn’t working</strong>
        <span className="infobar-detail">{voice.error}</span>
      </InfoBar>
    )
  }

  if (info.dryRun) {
    bars.push(
      <InfoBar key="dry">
        <strong>Test mode</strong>
        <span className="infobar-detail">
          Everything runs, but the {words.cursor} and keyboard aren’t touched. Actions are written to the log instead.
        </span>
      </InfoBar>
    )
  }

  return bars.length ? <div className="alerts">{bars}</div> : null
}
