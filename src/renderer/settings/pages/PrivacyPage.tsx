import { Icon } from '../icons'
import type { PageProps } from '../nav'
import { Button, Group, PageHeader, Row } from '../ui'

export function PrivacyPage({ info, words, mac }: PageProps) {
  const allowed = <span className="value-text">Allowed</span>

  return (
    <>
      {!mac && <PageHeader title="Privacy" description={`What Rector sees, and what stays on this ${words.computer}.`} />}

      {mac && (
        <Group title="Permissions">
          <Row
            anchor="accessibility"
            icon={<Icon.Shield />}
            title="Accessibility"
            description="Lets Rector move the pointer and click."
            control={
              info?.accessibilityGranted ? (
                allowed
              ) : (
                <Button onClick={() => window.rector.requestAccessibility()}>Open System Settings…</Button>
              )
            }
          />
          <Row
            icon={<Icon.Camera />}
            title="Camera"
            description="Lets Hand mouse see your hand."
            control={
              info?.cameraGranted ? (
                allowed
              ) : (
                <Button onClick={() => window.rector.openSystemSettings('camera')}>Open System Settings…</Button>
              )
            }
          />
        </Group>
      )}

      <Group title="What stays private">
        <Row
          anchor="cameraPrivacy"
          icon={<Icon.Camera />}
          title={`Video stays on this ${words.computer}`}
          description="Rector finds your hand on this computer. Video is never saved or sent anywhere."
          control={
            !mac && <Button onClick={() => window.rector.openSystemSettings('camera')}>Camera settings</Button>
          }
        />
        <Row
          anchor="voicePrivacy"
          icon={<Icon.Chat />}
          title={`What leaves this ${words.computer}`}
          description="Only commands Rector can’t handle itself, and only with an AI helper on. They go to Claude or ChatGPT through your own account, with what’s on screen. Audio never leaves."
        />
        <Row
          icon={<Icon.ShieldCheck />}
          title="No account, no tracking"
          description={`Rector doesn’t collect usage data. Your settings are saved only on this ${words.computer}.`}
        />
      </Group>
    </>
  )
}
