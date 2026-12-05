import { useEffect, useState } from 'react'
import type { HelperAvailability } from '@shared/ipc'
import { type AiHelper, CONTROL_LABELS, type VoiceSettings, usesVoice } from '@shared/settings'
import { Icon } from '../icons'
import type { PageProps } from '../nav'
import { Group, PageHeader, Radio, Row, Select, TextField, Toggle } from '../ui'
import { useDevices } from '../use-devices'
import { Alerts } from './Alerts'

const LISTEN_OPTIONS = [
  { value: 'wakeWord', label: 'Wake word' },
  { value: 'holdKey', label: 'Hold a key' }
] as const

/** Examples people can say, grouped the way they'd look for them. */
const phrases = (mac: boolean): ReadonlyArray<{ title: string; items: ReadonlyArray<readonly [string, string]> }> => [
  {
    title: 'Click and scroll',
    items: [
      ['click · double-click · right-click', 'Click where the pointer is'],
      ['scroll down · scroll up a lot', 'Scroll the page'],
      ['page down · go to the top', 'Jump through the page'],
      ['hold click · release', 'Drag something']
    ]
  },
  {
    title: 'Keys and apps',
    items: [
      ['copy · paste · undo · save', 'Common shortcuts'],
      ['press enter · press control shift T', 'Any key or shortcut'],
      ['go back · new tab · close tab', 'Browser'],
      [mac ? 'open YouTube · open Notes' : 'open YouTube · open Notepad', 'Open a site or an app'],
      ['search for weather tomorrow', 'Search the web'],
      ['type see you soon', 'Type exactly those words']
    ]
  },
  {
    title: 'Numbers, typing, and Rector',
    items: [
      ['show numbers · show grid', 'Then say a number to click it'],
      ['start typing · stop typing', 'Dictation'],
      ['new line · scratch that', 'While dictating'],
      ['stop listening · wake up', 'Pause and resume voice'],
      ['camera off · camera on', 'Close or open the camera'],
      ['cancel', 'Stop whatever is happening']
    ]
  }
]

export function VoicePage(props: PageProps) {
  const { settings, save, words, mac, voice } = props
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

  const holdKeyOptions = [
    { value: 'rightCtrl', label: mac ? 'Right Control' : 'Right Ctrl' },
    { value: 'rightAlt', label: mac ? 'Right Option' : 'Right Alt' }
  ] as const
  const holdKeyName = holdKeyOptions.find((o) => o.value === v.holdKey)!.label

  // Desktop apps bundle their own private copy, so only the command-line tool counts here.
  const helperText = (installed: boolean | undefined, tool: string, plan: string): string =>
    installed === undefined
      ? 'Checking…'
      : installed
        ? `Installed · Uses your ${plan} plan`
        : `Not installed · Install the ${tool} command-line tool to use it`
  const helperDisabled = (id: AiHelper, installed: boolean | undefined): boolean => installed === false && v.aiHelper !== id

  const voiceOn = usesVoice(settings)
  let statusText: string
  if (!voiceOn) statusText = `Off. Turn on ${CONTROL_LABELS.voiceCommands}, ${CONTROL_LABELS.dictation}, or ${CONTROL_LABELS.numbersGrid} to use your voice.`
  else if (!settings.general.microphoneOn) statusText = 'The microphone is off.'
  else if (props.info?.paused) statusText = 'Paused.'
  else if (voice.state === 'loading') statusText = 'Starting…'
  else if (voice.state === 'error') statusText = voice.error ?? 'Voice isn’t working.'
  else if (voice.state === 'listening')
    statusText = voice.lastHeard
      ? `Listening. Last heard: “${voice.lastHeard}”`
      : v.startListening === 'holdKey'
        ? `Listening while you hold ${holdKeyName}.`
        : `Listening for “${v.wakeWord}.”`
  else statusText = 'Off'

  return (
    <>
      {!mac && <PageHeader title="Voice" description="How Rector listens and understands what you say." />}
      <Alerts {...props} />

      <Group>
        <Row
          anchor="voiceStatus"
          icon={<Icon.Mic />}
          title="Status"
          description={
            <span className={`voice-status is-${voiceOn ? voice.state : 'off'}`}>
              <span className="run-dot" aria-hidden="true" />
              <span>{statusText}</span>
            </span>
          }
        />
      </Group>

      <Group title="Listening" note={`Speech is turned into text on this ${words.computer}. Audio is never saved or sent anywhere.`}>
        <Row
          anchor="startListening"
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
        {v.startListening === 'wakeWord' ? (
          <Row
            anchor="wakeWord"
            title="Wake word"
            description="Say it before each command. After a command, you can say another right away without it."
            control={
              <TextField label="Wake word" value={v.wakeWord} maxLength={40} onCommit={(wakeWord) => set({ wakeWord })} />
            }
          />
        ) : (
          <Row
            anchor="holdKey"
            title="Hold key"
            description="Hold it while you speak, then let go."
            control={<Select label="Hold key" value={v.holdKey} options={holdKeyOptions} onChange={(holdKey) => set({ holdKey })} />}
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
          description={`So “click” lands where you were pointing, even if your head moves as you speak.`}
          control={
            <Toggle
              label={`Freeze ${words.cursor} while I talk`}
              checked={v.freezeCursorWhileTalking}
              onChange={(freezeCursorWhileTalking) => set({ freezeCursorWhileTalking })}
            />
          }
        />
      </Group>

      <Group title="AI helper">
        <Row
          anchor="aiHelper"
          icon={<Icon.Chat />}
          title="AI helper"
          description="Handles requests Rector doesn’t know, like “open YouTube and play lo-fi music.”"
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
              description="Only built-in commands. Works offline."
            />
          </div>
        </Row>
        <Row
          anchor="confirm"
          icon={<Icon.ShieldCheck />}
          title="Confirm risky actions"
          description="The AI helper asks you to say “yes” before it sends, buys, or deletes anything."
          control={
            <Toggle
              label="Confirm risky actions"
              checked={v.confirmRiskyActions}
              onChange={(confirmRiskyActions) => set({ confirmRiskyActions })}
            />
          }
        />
      </Group>

      <Group title="What you can say" note={v.startListening === 'wakeWord' ? `Start each one with “${v.wakeWord}.”` : `Hold ${holdKeyName} while you say each one.`}>
        <div className="phrases" id="s-commands">
          {phrases(mac).map((section) => (
            <div className="phrase-section" key={section.title} id={section.title.startsWith('Numbers') ? 's-dictationTips' : undefined}>
              <div className="phrase-title">{section.title}</div>
              {section.items.map(([say, does]) => (
                <div className="phrase" key={say}>
                  <span className="phrase-say">{say}</span>
                  <span className="phrase-does">{does}</span>
                </div>
              ))}
            </div>
          ))}
        </div>
      </Group>
    </>
  )
}
