// Problems that stop Rector from working, with the one action that fixes each.
import { Button, InfoBar } from '../ui'
import type { PageProps } from '../nav'

export function Alerts({ settings, info, status, words, mac }: PageProps) {
  if (!info) return null
  const handOn = settings.controls.handMouse
  const bars = []

  if (mac && info.accessibilityGranted === false && !info.dryRun) {
    bars.push(
      <InfoBar
        key="accessibility"
        kind="warning"
        action={<Button onClick={() => window.rector.requestAccessibility()}>Open System Settings…</Button>}
      >
        <strong>Allow Accessibility access</strong>
        <span className="infobar-detail">Rector needs it to move the pointer and click.</span>
      </InfoBar>
    )
  }

  if (mac && handOn && info.cameraGranted === false) {
    bars.push(
      <InfoBar
        key="camera"
        kind="warning"
        action={<Button onClick={() => window.rector.openSystemSettings('camera')}>Open System Settings…</Button>}
      >
        <strong>Allow camera access</strong>
        <span className="infobar-detail">Hand mouse needs the camera to see your hand.</span>
      </InfoBar>
    )
  }

  if (info.driverError && !info.dryRun) {
    bars.push(
      <InfoBar key="driver" kind="error">
        <strong>Rector can’t move the {words.cursor} on this {words.computer}</strong>
        <span className="infobar-detail">Reinstalling Rector usually fixes this.</span>
      </InfoBar>
    )
  }

  if (handOn && status.state === 'error' && status.error && !(mac && info.cameraGranted === false)) {
    const canFix = status.errorKind === 'cameraBlocked'
    bars.push(
      <InfoBar
        key="tracker"
        kind="error"
        action={
          canFix && (
            <Button onClick={() => window.rector.openSystemSettings('camera')}>
              {mac ? 'Open System Settings…' : 'Open camera settings'}
            </Button>
          )
        }
      >
        <strong>Hand mouse isn’t working</strong>
        <span className="infobar-detail">{status.error}</span>
      </InfoBar>
    )
  }

  if (info.dryRun) {
    bars.push(
      <InfoBar key="dry">
        <strong>Test mode</strong>
        <span className="infobar-detail">
          Hand mouse runs, but the {words.cursor} doesn’t move. Actions are written to the log instead.
        </span>
      </InfoBar>
    )
  }

  return bars.length ? <div className="alerts">{bars}</div> : null
}
