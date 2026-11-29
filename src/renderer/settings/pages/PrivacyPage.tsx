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
            description="Lets Rector move the pointer, click, and type."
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
            description="Lets Hand mouse, Head mouse, and Face clicks see you."
            control={
              info?.cameraGranted ? (
                allowed
              ) : (
                <Button onClick={() => window.rector.openSystemSettings('camera')}>Open System Settings…</Button>
              )
            }
          />
          <Row
            icon={<Icon.Mic />}
            title="Microphone"
            description="Lets voice control hear you."
            control={
              info?.microphoneGranted ? (
                allowed
              ) : (
                <Button onClick={() => window.rector.openSystemSettings('microphone')}>Open System Settings…</Button>
              )
            }
          />
          <Row
            icon={<Icon.Search />}
            title="Screen Recording"
            description="Lets the AI helper see the screen. Not needed for anything else."
            control={
              info?.screenGranted ? (
                allowed
              ) : (
                <Button onClick={() => window.rector.openSystemSettings('screen')}>Open System Settings…</Button>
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
          description={`Rector finds your hand and face on this ${words.computer}. Video is never saved or sent anywhere.`}
          control={
            !mac && <Button onClick={() => window.rector.openSystemSettings('camera')}>Camera settings</Button>
          }
        />
        <Row
          icon={<Icon.Mic />}
          title={`Speech is understood on this ${words.computer}`}
          description="Audio is turned into text right here and then thrown away. It is never saved or sent anywhere."
          control={!mac && <Button onClick={() => window.rector.openSystemSettings('microphone')}>Microphone settings</Button>}
        />
        <Row
          anchor="voicePrivacy"
          icon={<Icon.Chat />}
          title={`What leaves this ${words.computer}`}
          description="Only requests Rector can’t handle itself, and only with an AI helper on. The words of the request and screenshots of the screen go to Claude or ChatGPT through your own account. Audio never leaves."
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
