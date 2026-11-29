import { type ReactNode, useState } from 'react'
import {
  AVAILABLE_CONTROLS,
  CONTROL_LABELS,
  type ControlId,
  activeControls,
  blockingConflict,
  replaceControl,
  toggleControl
} from '@shared/settings'
import { Icon } from '../icons'
import type { PageId, PageProps } from '../nav'
import { Button, Dialog, Group, InfoBar, PageHeader, Row, Toggle } from '../ui'
import { Alerts } from './Alerts'

const GROUPS: ReadonlyArray<{ title: string; ids: readonly ControlId[] }> = [
  { title: 'Move and click', ids: ['handMouse', 'headMouse', 'numbersGrid'] },
  { title: 'Voice and face', ids: ['voiceCommands', 'dictation', 'faceClicks'] }
]

const ICONS: Record<ControlId, () => ReactNode> = {
  handMouse: () => <Icon.Hand />,
  headMouse: () => <Icon.Head />,
  numbersGrid: () => <Icon.Grid />,
  voiceCommands: () => <Icon.Mic />,
  dictation: () => <Icon.Keyboard />,
  faceClicks: () => <Icon.Face />
}

/** Controls with a page of their own settings. */
const PAGES: Partial<Record<ControlId, PageId>> = {
  handMouse: 'handMouse',
  headMouse: 'headFace',
  faceClicks: 'headFace',
  voiceCommands: 'voice',
  dictation: 'voice',
  numbersGrid: 'voice'
}

export function ControlsPage(props: PageProps) {
  const { settings, save, words, mac, go } = props
  const [replacing, setReplacing] = useState<{ id: ControlId; candidates: ControlId[] } | null>(null)

  const describe = (id: ControlId): string => {
    switch (id) {
      case 'handMouse':
        return blockingConflict(settings, id)
          ? `Turn off ${CONTROL_LABELS[blockingConflict(settings, id)!]} first. Both move the ${words.cursor}.`
          : 'Move your hand like on a trackpad. Pinch to click.'
      case 'headMouse':
        return blockingConflict(settings, id)
          ? `Turn off ${CONTROL_LABELS[blockingConflict(settings, id)!]} first. Both move the ${words.cursor}.`
          : `Turn your head to move the ${words.cursor}.`
      case 'numbersGrid':
        return 'Say “show numbers” or “show grid,” then a number to click.'
      case 'voiceCommands':
        return settings.voice.startListening === 'holdKey'
          ? 'Hold the talk key and say a command, like “scroll down.”'
          : `Say “${settings.voice.wakeWord},” then a command, like “scroll down.”`
      case 'dictation':
        return 'Say “start typing,” then talk. Your words are typed into any app.'
      case 'faceClicks':
        return 'Open your mouth to click. Raise your eyebrows to right-click.'
    }
  }

  const setControl = (id: ControlId, on: boolean): void => {
    const result = toggleControl(settings, id, on)
    if (result.kind === 'ok') save(result.settings)
    else if (result.kind === 'needsReplace') setReplacing({ id, candidates: result.candidates })
  }

  const replace = (off: ControlId): void => {
    if (!replacing) return
    const result = replaceControl(settings, replacing.id, off)
    if (result.kind === 'ok') save(result.settings)
    setReplacing(null)
  }

  const active = activeControls(settings)

  return (
    <>
      {!mac && <PageHeader title="Controls" description="Use up to two at once. They work together." />}
      <Alerts {...props} />
      {!mac && (
        <InfoBar>
          <strong>In use:</strong>{' '}
          {active.length === 0 ? 'Nothing yet. Turn on a control below.' : active.map((id) => CONTROL_LABELS[id]).join(' and ')}
        </InfoBar>
      )}

      {GROUPS.map((group, i) => (
        <Group key={group.title} title={group.title} note={mac && i === 0 ? 'Use up to two at once.' : undefined}>
          {group.ids.map((id) => {
            const available = AVAILABLE_CONTROLS.has(id)
            const blocked = blockingConflict(settings, id) !== null
            const page = PAGES[id]
            return (
              <Row
                key={id}
                anchor={id}
                icon={ICONS[id]()}
                title={CONTROL_LABELS[id]}
                description={describe(id)}
                disabled={blocked}
                linkSlot
                onOpen={page ? () => go(page) : undefined}
                control={
                  available ? (
                    <Toggle
                      label={CONTROL_LABELS[id]}
                      checked={settings.controls[id]}
                      disabled={blocked}
                      onChange={(on) => setControl(id, on)}
                    />
                  ) : (
                    <span className="badge">Coming soon</span>
                  )
                }
              />
            )
          })}
        </Group>
      ))}

      {replacing && (
        <Dialog
          title="Turn one off first?"
          onCancel={() => setReplacing(null)}
          actions={
            <>
              {replacing.candidates.map((c, i) => (
                <Button key={c} accent={i === 0} onClick={() => replace(c)}>
                  Turn off {CONTROL_LABELS[c]}
                </Button>
              ))}
              <Button onClick={() => setReplacing(null)}>Cancel</Button>
            </>
          }
        >
          You can use two controls at once. Choose one to turn off, and {CONTROL_LABELS[replacing.id]} turns on in its
          place.
        </Dialog>
      )}
    </>
  )
}
