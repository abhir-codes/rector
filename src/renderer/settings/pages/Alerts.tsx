// Problems that stop Rector from working, with the one action that fixes each.
import { CONTROL_LABELS, CAMERA_CONTROLS, activeControls, usesCamera, usesVoice } from '@shared/settings'
import { Button, InfoBar } from '../ui'
import type { PageProps } from '../nav'

export function Alerts({ settings, info, status, voice, words, mac }: PageProps) {
  if (!info) return null
  const cameraOn = usesCamera(settings)
  const voiceOn = usesVoice(settings)
  const cameraNames = activeControls(settings)
    .filter((id) => CAMERA_CONTROLS.has(id))
    .map((id) => CONTROL_LABELS[id])
    .join(' and ')
  const openSettings = mac ? 'Open System Settings…' : null
  const bars = []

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

  if (mac && settings.controls.voiceCommands && settings.voice.aiHelper !== 'none' && info.screenGranted === false) {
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
