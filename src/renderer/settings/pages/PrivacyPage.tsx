import { CAMERA_CONTROLS, CONTROL_LABELS, VOICE_CONTROLS, activeControls, withDevice } from '@shared/settings'
import { Icon } from '../icons'
import type { PageProps } from '../nav'
import { Button, Group, PageHeader, Row, Toggle } from '../ui'

export function PrivacyPage({ settings, save, info, words, mac }: PageProps) {
  const allowed = <span className="value-text">Allowed</span>
  const { cameraOn, microphoneOn } = settings.general
  const active = activeControls(settings)
  /** "Hand mouse can’t work until it’s back on." for the controls held back by a closed device. */
  const waiting = (needs: ReadonlySet<string>): string => {
    const ids = active.filter((id) => needs.has(id))
    if (!ids.length) return ''
    return ` ${ids.map((id) => CONTROL_LABELS[id]).join(' and ')} can’t work until it’s back on.`
  }

  return (
    <>
      {!mac && <PageHeader title="Privacy" description={`What Rector sees, and what stays on this ${words.computer}.`} />}

      <Group title="Camera and microphone" note={`Also in the Rector menu in the ${words.tray}`}>
        <Row
          anchor="cameraSwitch"
          icon={<Icon.Camera />}
          title="Use camera"
          description={
            cameraOn
              ? 'Turn off to close the camera. Anything that needs it waits until it’s back on.'
              : `The camera is closed.${waiting(CAMERA_CONTROLS)}`
          }
          control={
            <Toggle label="Use camera" checked={cameraOn} onChange={(on) => save(withDevice(settings, 'camera', on))} />
          }
        />
        <Row
          anchor="microphoneSwitch"
          icon={<Icon.Mic />}
          title="Use microphone"
          description={
            microphoneOn
              ? 'Turn off to close the microphone. Anything that needs it waits until it’s back on.'
              : `The microphone is closed.${waiting(VOICE_CONTROLS)}`
          }
          control={
            <Toggle
              label="Use microphone"
              checked={microphoneOn}
              onChange={(on) => save(withDevice(settings, 'microphone', on))}
            />
          }
        />
      </Group>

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
            anchor="automation"
            icon={<Icon.Shield />}
            title="Automation"
            description="Lets “show numbers” find buttons and links, through System Events."
            control={
              info?.automation === 'granted' ? (
                allowed
              ) : (
                <Button onClick={() => window.rector.requestAutomation()}>
                  {info?.automation === 'denied' ? 'Open System Settings…' : 'Allow…'}
                </Button>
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
