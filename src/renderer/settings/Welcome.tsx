// The welcome, shown the first time Rector opens (and again from How to use): choose how to control
// the computer, allow what macOS needs, try each gesture with a check mark as it works, and learn
// where Rector lives. It fills the settings window in place of the settings.
import { type ReactNode, useEffect, useRef, useState } from 'react'
import type { AppInfo } from '@shared/ipc'
import { type PointerChoice, applyWelcomeChoice, holdKeyLabel, pointerChoice } from '@shared/settings'
import { CameraPreview } from './CameraPreview'
import { CameraViewRows } from './CameraViewRows'
import { Icon } from './icons'
import type { PageProps } from './nav'
import { AppMark, Button, Group, InfoBar, Row, Toggle } from './ui'

type Step = 'choose' | 'permissions' | 'practice' | 'done'

interface Props extends Omit<PageProps, 'go' | 'showWelcome'> {
  /** The first time, rather than opened again from How to use. */
  firstRun: boolean
  /** Finished or skipped. */
  onDone: () => void
}

export function Welcome(props: Props) {
  const { settings, save, mac, firstRun, onDone } = props
  const [pointer, setPointer] = useState<PointerChoice>(() => pointerChoice(settings))
  const [voiceOn, setVoiceOn] = useState(settings.controls.voiceCommands)
  const [step, setStep] = useState<Step>('choose')
  const heading = useRef<HTMLHeadingElement>(null)
  const scroller = useRef<HTMLElement>(null)

  const needsAny = pointer !== 'none' || voiceOn
  const steps: Step[] = ['choose']
  if (mac && needsAny) steps.push('permissions')
  if (needsAny) steps.push('practice')
  steps.push('done')
  const index = Math.max(0, steps.indexOf(step))

  // macOS, first run: the camera and microphone stay closed until this has explained them.
  useEffect(() => {
    if (mac && firstRun) window.rector.setWelcomeHold(step === 'choose' || step === 'permissions')
  }, [mac, firstRun, step])
  useEffect(
    () => () => {
      if (mac && firstRun) window.rector.setWelcomeHold(false)
    },
    []
  )

  // Each step starts at the top, and screen readers hear its title.
  useEffect(() => {
    if (scroller.current) scroller.current.scrollTop = 0
    heading.current?.focus()
  }, [step])

  const next = (): void => {
    if (step === 'choose') save(applyWelcomeChoice(settings, pointer, voiceOn))
    const following = steps[index + 1]
    if (following) setStep(following)
    else onDone()
  }
  const back = (): void => {
    const previous = steps[index - 1]
    if (previous) setStep(previous)
  }

  let page: { title: string; description: string; body: ReactNode }
  switch (step) {
    case 'choose':
      page = {
        title: 'Welcome to Rector',
        description: `Rector lets you use your ${props.words.computer} with your hand, your head, or your voice. Choose what you’d like to use. You can change it later in Settings.`,
        body: <Choose {...props} pointer={pointer} setPointer={setPointer} voiceOn={voiceOn} setVoiceOn={setVoiceOn} />
      }
      break
    case 'permissions':
      page = {
        title: 'Allow Rector to help',
        description: 'macOS asks you to allow each of these once. Click Allow, then follow what your Mac shows.',
        body: <Permissions info={props.info} pointer={pointer} voiceOn={voiceOn} />
      }
      break
    case 'practice':
      page = {
        title: 'Try it out',
        description:
          pointer === 'hand'
            ? 'Sit about an arm’s length from the camera, with light in front of you rather than behind you. Hold up your hand with your palm toward the screen. Each step gets a check mark when it works.'
            : pointer === 'head'
              ? 'Sit facing the camera, about an arm’s length away, with light in front of you. Each step gets a check mark when it works.'
              : 'Speak normally from where you sit. The step gets a check mark when Rector hears you.',
        body: <Practice {...props} pointer={pointer} voiceOn={voiceOn} toPermissions={() => setStep('permissions')} />
      }
      break
    case 'done':
      page = {
        title: 'You’re all set',
        description: 'Rector keeps running after you close this window.',
        body: <Done {...props} pointer={pointer} />
      }
      break
  }

  return (
    <div className="welcome">
      {mac ? (
        <div className="welcome-drag" />
      ) : (
        <header className="titlebar">
          <AppMark small />
          <span className="titlebar-text">Rector</span>
        </header>
      )}
      <main className="welcome-content" ref={scroller}>
        <div className="welcome-page">
          <p className="welcome-step">
            Step {index + 1} of {steps.length}
          </p>
          <h1 className="welcome-title" tabIndex={-1} ref={heading}>
            {page.title}
          </h1>
          <p className="welcome-desc">{page.description}</p>
          {page.body}
        </div>
      </main>
      <footer className="welcome-footer">
        {step !== 'done' && (
          <button type="button" className="link-button" onClick={onDone}>
            {firstRun ? 'Skip setup' : 'Close'}
          </button>
        )}
        <span className="welcome-footer-gap" />
        {index > 0 && <Button onClick={back}>Back</Button>}
        <Button accent onClick={next}>
          {step === 'done' ? 'Done' : mac ? 'Continue' : 'Next'}
        </Button>
      </footer>
    </div>
  )
}

// ---------- Step 1: what to use ----------

function Choose({
  settings,
  words,
  pointer,
  setPointer,
  voiceOn,
  setVoiceOn
}: Props & {
  pointer: PointerChoice
  setPointer: (p: PointerChoice) => void
  voiceOn: boolean
  setVoiceOn: (on: boolean) => void
}) {
  const options: ReadonlyArray<{ value: PointerChoice; icon: ReactNode; title: string; description: string }> = [
    {
      value: 'hand',
      icon: <Icon.Hand />,
      title: 'Hand mouse',
      description: 'Move your hand in front of the camera, like on a trackpad. Pinch your thumb and index finger to click.'
    },
    {
      value: 'head',
      icon: <Icon.Head />,
      title: 'Head mouse',
      description: `Turn your head to move the ${words.cursor}. Hold it still on something to click it.`
    },
    {
      value: 'none',
      icon: <Icon.Mouse />,
      title: `My own mouse or ${words.computer === 'Mac' ? 'trackpad' : 'touchpad'}`,
      description: `Rector won’t move the ${words.cursor}.`
    }
  ]
  return (
    <>
      <Group title={`Move the ${words.cursor} with`}>
        <div role="radiogroup" aria-label={`Move the ${words.cursor} with`} className="choices">
          {options.map((o) => (
            <label key={o.value} className="row choice">
              <span className="row-main">
                <input
                  type="radio"
                  name="pointer"
                  value={o.value}
                  checked={pointer === o.value}
                  onChange={() => setPointer(o.value)}
                />
                <span className="radio-dot" aria-hidden="true" />
                <span className="row-icon">{o.icon}</span>
                <span className="row-text">
                  <span className="row-title">{o.title}</span>
                  <span className="row-desc">{o.description}</span>
                </span>
              </span>
            </label>
          ))}
        </div>
      </Group>
      <Group title="Voice">
        <Row
          icon={<Icon.Mic />}
          title="Voice commands"
          description={`Say “${settings.voice.wakeWord},” then what you want, like “scroll down,” “click,” or “open YouTube.”`}
          control={<Toggle label="Voice commands" checked={voiceOn} onChange={setVoiceOn} />}
        />
      </Group>
    </>
  )
}

// ---------- Step 2 (macOS): permissions ----------

/** Permissions change in System Settings, outside Rector, so check every second while this shows. */
function useLiveInfo(initial: AppInfo | null): AppInfo | null {
  const [info, setInfo] = useState(initial)
  useEffect(() => {
    const load = (): void => void window.rector.getAppInfo().then(setInfo)
    load()
    const timer = window.setInterval(load, 1000)
    return () => window.clearInterval(timer)
  }, [])
  return info
}

function Permissions({ info: initial, pointer, voiceOn }: { info: AppInfo | null; pointer: PointerChoice; voiceOn: boolean }) {
  const info = useLiveInfo(initial)
  const rows = [
    {
      key: 'accessibility',
      needed: true,
      granted: info?.accessibilityGranted,
      icon: <Icon.Shield />,
      title: 'Accessibility',
      description: 'Lets Rector move the pointer, click, and type. Click Allow, then turn Rector on in the list that opens.',
      allow: () => window.rector.requestAccessibility()
    },
    {
      key: 'camera',
      needed: pointer !== 'none',
      granted: info?.cameraGranted,
      icon: <Icon.Camera />,
      title: 'Camera',
      description: pointer === 'hand' ? 'Lets Rector see your hand.' : 'Lets Rector see your face.',
      allow: () => window.rector.requestMediaAccess('camera')
    },
    {
      key: 'microphone',
      needed: voiceOn,
      granted: info?.microphoneGranted,
      icon: <Icon.Mic />,
      title: 'Microphone',
      description: 'Lets Rector hear you. What you say is understood on this Mac.',
      allow: () => window.rector.requestMediaAccess('microphone')
    }
  ].filter((r) => r.needed)

  return (
    <>
      {info && !info.packaged && (
        <InfoBar>
          Rector is running from Terminal, so macOS may show <strong>Terminal</strong> or <strong>Electron</strong> instead of
          Rector. Allow whichever one it shows.
        </InfoBar>
      )}
      <Group>
        {rows.map((r) => (
          <Row
            key={r.key}
            icon={r.icon}
            title={r.title}
            description={r.description}
            control={
              r.granted ? (
                <span className="allowed">
                  <Icon.Done /> Allowed
                </span>
              ) : (
                <Button onClick={r.allow}>Allow…</Button>
              )
            }
          />
        ))}
      </Group>
      <p className="welcome-note">You can also allow these later, in Settings › Privacy & Permissions.</p>
    </>
  )
}

// ---------- Step 3: try it ----------

const PRACTICE_LINES = Array.from({ length: 30 }, (_, i) => `Line ${i + 1}`)

function Practice({
  settings,
  status,
  voice,
  info,
  mac,
  words,
  pointer,
  voiceOn,
  toPermissions
}: Props & { pointer: PointerChoice; voiceOn: boolean; toPermissions: () => void }) {
  const [done, setDone] = useState<Record<string, boolean>>({})
  const mark = (key: string): void => setDone((d) => (d[key] ? d : { ...d, [key]: true }))
  const pausedSeen = useRef(false)
  const heardAtStart = useRef(voice.lastHeard)

  // A fist pauses (the tracker says "paused"); opening the hand carries on.
  useEffect(() => {
    if (status.state === 'paused') pausedSeen.current = true
    else if (status.state === 'running' && pausedSeen.current) mark('pause')
  }, [status.state])

  useEffect(() => {
    if (voice.lastHeard && voice.lastHeard !== heardAtStart.current) mark('voice')
  }, [voice.lastHeard])

  const g = settings.handMouse.gestures
  const tasks: Array<{ key: string; text: string; hint?: string }> = []
  if (pointer === 'hand') {
    tasks.push({ key: 'point', text: `Move your hand to put the ${words.cursor} on the Click me button.` })
    if (g.pinchIndex !== 'none') tasks.push({ key: 'click', text: 'Pinch your thumb and index finger together to click it.' })
    if (g.twoFingers === 'scroll') {
      tasks.push({ key: 'scroll', text: 'Raise two fingers and move your hand up or down to scroll the list.' })
    }
    if (g.fist === 'pause') tasks.push({ key: 'pause', text: 'Make a fist to pause. Open your hand to carry on.' })
  } else if (pointer === 'head') {
    tasks.push({ key: 'point', text: `Turn your head to put the ${words.cursor} on the Click me button.` })
    if (settings.headMouse.dwellClick) tasks.push({ key: 'click', text: 'Hold your head still for a moment to click it.' })
    else if (settings.controls.faceClicks && settings.faceClicks.mouthOpen !== 'none') {
      tasks.push({ key: 'click', text: 'Open your mouth to click it.' })
    }
  }
  if (voiceOn) {
    const say =
      settings.voice.startListening === 'holdKey'
        ? `hold ${holdKeyLabel(settings.voice.holdKey, window.rector.platform)} and say “scroll down.”`
        : `say “${settings.voice.wakeWord}, scroll down.”`
    const hint =
      voice.state === 'loading'
        ? 'Voice is starting. The first time can take a minute.'
        : voice.state === 'error'
          ? voice.error
          : done['voice'] && voice.lastHeard
            ? `Rector heard “${voice.lastHeard}.”`
            : voice.state === 'listening'
              ? 'Listening.'
              : undefined
    tasks.push({ key: 'voice', text: `With the ${words.cursor} on the list, ${say}`, hint })
  }

  const blocked = mac && info?.accessibilityGranted === false
  const finished = tasks.length > 0 && tasks.every((t) => done[t.key])

  return (
    <>
      {blocked && (
        <InfoBar kind="warning" action={<Button onClick={toPermissions}>Allow…</Button>}>
          Rector can’t move the pointer or click until Accessibility is allowed.
        </InfoBar>
      )}
      <div className="practice">
        {pointer !== 'none' && (
          <div className="practice-camera">
            <CameraPreview
              subject={pointer === 'hand' ? 'hand' : 'face'}
              enabled
              offText=""
              status={status}
              cameraOn={settings.general.cameraOn}
            />
            <span className="practice-caption">What Rector sees</span>
          </div>
        )}
        <ul className="tasks" aria-label="Things to try">
          {tasks.map((t) => (
            <li key={t.key} className={done[t.key] ? 'is-done' : undefined}>
              <span className="task-mark">{done[t.key] ? <Icon.Done /> : <Icon.Todo />}</span>
              <span className="task-text">
                <span>{t.text}</span>
                {t.hint && <span className="task-hint">{t.hint}</span>}
              </span>
            </li>
          ))}
          {finished && <li className="tasks-finished">That’s everything. Click {mac ? 'Continue' : 'Next'} when you’re ready.</li>}
        </ul>
      </div>
      <div className="practice-area">
        {pointer !== 'none' && (
          <button
            type="button"
            className={`practice-target${done['click'] ? ' is-done' : ''}`}
            onMouseEnter={() => mark('point')}
            onClick={() => {
              mark('point')
              mark('click')
            }}
          >
            {done['click'] ? 'Clicked' : 'Click me'}
          </button>
        )}
        <div
          className="practice-list"
          tabIndex={0}
          aria-label="Practice list"
          onScroll={(e) => {
            if (e.currentTarget.scrollTop > 24) mark('scroll')
          }}
        >
          {PRACTICE_LINES.map((line) => (
            <div key={line} className="practice-line">
              {line}
            </div>
          ))}
        </div>
      </div>
      {mac && pointer !== 'none' && (
        <p className="welcome-note">
          {`${words.cursor === 'pointer' ? 'Pointer' : 'Cursor'} not moving? After Accessibility is allowed, macOS sometimes needs Rector to start again. `}
          {info?.packaged ? (
            <button type="button" className="link-button" onClick={() => window.rector.restart()}>
              Restart Rector
            </button>
          ) : (
            'Click in the Terminal window, press Control-C, then run npm run dev again.'
          )}
        </p>
      )}
    </>
  )
}

// ---------- Step 4: where Rector lives ----------

function Done({ settings, save, info, mac, words, pointer }: Props & { pointer: PointerChoice }) {
  return (
    <Group>
      <Row
        icon={<AppMark tiny />}
        title={mac ? 'Rector is in the menu bar' : 'Rector is in the tray'}
        description={
          mac
            ? 'Click the ring icon at the top of the screen to pause Rector, turn the camera or microphone off, or open Settings.'
            : 'Click the ring icon by the clock to open Settings. Right-click it to pause Rector or turn the camera or microphone off. If you can’t see it, click the ^ arrow by the clock.'
        }
      />
      {pointer !== 'none' && <CameraViewRows settings={settings} save={save} words={words} compact />}
      {info?.packaged && (
        <Row
          icon={<Icon.Power />}
          title={mac ? 'Open Rector at login' : 'Start Rector when I sign in'}
          control={
            <Toggle
              label={mac ? 'Open Rector at login' : 'Start Rector when I sign in'}
              checked={settings.general.startAtLogin}
              onChange={(startAtLogin) => save({ ...settings, general: { ...settings.general, startAtLogin } })}
            />
          }
        />
      )}
      <Row
        icon={<Icon.Help />}
        title="Help is in Settings"
        description="How to use lists every gesture and voice command, and what to do when something doesn’t work."
      />
    </Group>
  )
}
