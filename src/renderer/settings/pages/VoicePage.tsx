import { useEffect, useState } from 'react'
import type { HelperAvailability } from '@shared/ipc'
import type { AiHelper, VoiceSettings } from '@shared/settings'
import { Icon } from '../icons'
import type { PageProps } from '../nav'
import { Group, InfoBar, PageHeader, Radio, Row, Select, TextField, Toggle } from '../ui'
import { useDevices } from '../use-devices'

const LISTEN_OPTIONS = [
  { value: 'wakeWord', label: 'Wake word' },
  { value: 'holdKey', label: 'Hold a key' }
] as const

export function VoicePage({ settings, save, words, mac }: PageProps) {
  const v = settings.voice
  const set = (patch: Partial<VoiceSettings>): void => save({ ...settings, voice: { ...v, ...patch } })
  const mics = useDevices('audioinput')
  const [helpers, setHelpers] = useState<HelperAvailability | null>(null)

  useEffect(() => {
    let alive = true
    void window.rector.detectHelpers().then((h) => alive && setHelpers(h))
    return () => {
      alive = false
    }
  }, [])

  const micOptions = [{ value: '', label: 'Default microphone' }, ...mics.map((m) => ({ value: m.id, label: m.label }))]
  if (v.microphoneId && !mics.some((m) => m.id === v.microphoneId)) {
    micOptions.push({ value: v.microphoneId, label: 'Microphone not connected' })
  }

  // Desktop apps bundle their own private copy, so only the command-line tool counts here.
  const helperText = (installed: boolean | undefined, tool: string, plan: string): string =>
    installed === undefined
      ? 'Checking…'
      : installed
        ? `Installed · Uses your ${plan} plan`
        : `Not installed · Install the ${tool} command-line tool to use it`
  const helperDisabled = (id: AiHelper, installed: boolean | undefined): boolean => installed === false && v.aiHelper !== id

  return (
    <>
      {!mac && <PageHeader title="Voice" description="How Rector listens and understands what you say." />}
      <InfoBar>Voice control is coming in the next build. Your choices are saved now.</InfoBar>

      <Group title="Listening">
        <Row
          anchor="startListening"
          icon={<Icon.Mic />}
          title="Start listening"
          description="A wake word is hands-free. Holding a key avoids accidental starts."
          control={
            <Select
              label="Start listening"
              value={v.startListening}
              options={LISTEN_OPTIONS}
              onChange={(startListening) => set({ startListening })}
            />
          }
        />
        {v.startListening === 'wakeWord' && (
          <Row
            anchor="wakeWord"
            title="Wake word"
            control={
              <TextField label="Wake word" value={v.wakeWord} maxLength={40} onCommit={(wakeWord) => set({ wakeWord })} />
            }
          />
        )}
        <Row
          anchor="microphone"
          title="Microphone"
          control={
            <Select
              label="Microphone"
              value={v.microphoneId ?? ''}
              options={micOptions}
              onChange={(id) => set({ microphoneId: id || null })}
            />
          }
        />
        <Row
          anchor="freeze"
          title={`Freeze ${words.cursor} while I talk`}
          description="So “click” lands where you were pointing."
          control={
            <Toggle
              label={`Freeze ${words.cursor} while I talk`}
              checked={v.freezeCursorWhileTalking}
              onChange={(freezeCursorWhileTalking) => set({ freezeCursorWhileTalking })}
            />
          }
        />
      </Group>

      <Group title="Commands">
        <Row
          anchor="aiHelper"
          icon={<Icon.Chat />}
          title="AI helper"
          description="Handles commands Rector doesn’t know, like “close the Clock tab.”"
        >
          <div className="radios" role="radiogroup" aria-label="AI helper">
            <Radio
              name="aiHelper"
              value="claudeCode"
              checked={v.aiHelper === 'claudeCode'}
              disabled={helperDisabled('claudeCode', helpers?.claudeCode)}
              onChange={(aiHelper) => set({ aiHelper })}
              title="Claude Code"
              description={helperText(helpers?.claudeCode, 'Claude Code', 'Claude')}
            />
            <Radio
              name="aiHelper"
              value="codex"
              checked={v.aiHelper === 'codex'}
              disabled={helperDisabled('codex', helpers?.codex)}
              onChange={(aiHelper) => set({ aiHelper })}
              title="Codex"
              description={helperText(helpers?.codex, 'Codex', 'ChatGPT')}
            />
            <Radio
              name="aiHelper"
              value="none"
              checked={v.aiHelper === 'none'}
              onChange={(aiHelper) => set({ aiHelper })}
              title="None"
              description="Only built-in commands like “scroll down.” Works offline."
            />
          </div>
        </Row>
        <Row
          anchor="confirm"
          icon={<Icon.ShieldCheck />}
          title="Confirm risky actions"
          description="Rector asks before it deletes, sends, or closes unsaved work."
          control={
            <Toggle
              label="Confirm risky actions"
              checked={v.confirmRiskyActions}
              onChange={(confirmRiskyActions) => set({ confirmRiskyActions })}
            />
          }
        />
      </Group>
    </>
  )
}
