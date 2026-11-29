import { Icon } from '../icons'
import type { PageProps } from '../nav'
import { Button, Group, PageHeader, Row, Toggle } from '../ui'

export function GeneralPage({ settings, save, info, mac }: PageProps) {
  const loginTitle = mac ? 'Open Rector when you log in' : 'Start Rector when you sign in'

  return (
    <>
      {!mac && <PageHeader title="General" />}

      <Group>
        <Row
          anchor="startAtLogin"
          icon={<Icon.Power />}
          title={loginTitle}
          description="It starts in the background, ready to use."
          control={
            <Toggle
              label={loginTitle}
              checked={settings.general.startAtLogin}
              onChange={(startAtLogin) => save({ ...settings, general: { ...settings.general, startAtLogin } })}
            />
          }
        />
      </Group>

      <Group title="About">
        <Row
          anchor="version"
          icon={<Icon.About />}
          title="Version"
          control={<span className="value-text">{info ? info.version : ''}</span>}
        />
        <Row
          anchor="quit"
          icon={<Icon.Power />}
          title="Quit Rector"
          description="Turns off every control until you open Rector again."
          control={<Button onClick={() => window.rector.quit()}>Quit</Button>}
        />
      </Group>
    </>
  )
}
