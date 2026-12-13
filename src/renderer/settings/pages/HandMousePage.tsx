import { AREA_RANGE, type HandMouseSettings, toggleControl } from '@shared/settings'
import { CameraPreview } from '../CameraPreview'
import { CameraViewRows } from '../CameraViewRows'
import { Icon } from '../icons'
import type { PageProps } from '../nav'
import { Button, Group, PageHeader, Row, Select, Slider, Toggle } from '../ui'
import { useDevices } from '../use-devices'
import { Alerts } from './Alerts'

type Gestures = HandMouseSettings['gestures']

const MOVEMENT_OPTIONS = [
  { value: 'relative', label: 'Trackpad' },
  { value: 'absolute', label: 'Point' }
] as const

const HAND_OPTIONS = [
  { value: 'right', label: 'Right' },
  { value: 'left', label: 'Left' },
  { value: 'either', label: 'Either' }
] as const

const GESTURES: {
  [K in keyof Gestures]: { title: string; options: ReadonlyArray<{ value: Gestures[K]; label: string }> }
} = {
  pinchIndex: {
    title: 'Pinch thumb and index finger',
    options: [
      { value: 'click', label: 'Click' },
      { value: 'doubleClick', label: 'Double-click' },
      { value: 'none', label: 'Nothing' }
    ]
  },
  pinchMiddle: {
    title: 'Pinch thumb and middle finger',
    options: [
      { value: 'rightClick', label: 'Right-click' },
      { value: 'click', label: 'Click' },
      { value: 'none', label: 'Nothing' }
    ]
  },
  pinchHold: {
    title: 'Pinch and hold',
    options: [
      { value: 'drag', label: 'Drag' },
      { value: 'none', label: 'Nothing' }
    ]
  },
  twoFingers: {
    title: 'Raise two fingers and move',
    options: [
      { value: 'scroll', label: 'Scroll' },
      { value: 'none', label: 'Nothing' }
    ]
  },
  fist: {
    title: 'Make a fist',
    options: [
      { value: 'pause', label: 'Pause' },
      { value: 'none', label: 'Nothing' }
    ]
  }
}

const GESTURE_KEYS = Object.keys(GESTURES) as Array<keyof Gestures>

export function HandMousePage(props: PageProps) {
  const { settings, save, status, words, mac, go } = props
  const hm = settings.handMouse
  const on = settings.controls.handMouse
  const cameras = useDevices('videoinput')

  const set = (patch: Partial<HandMouseSettings>): void => save({ ...settings, handMouse: { ...hm, ...patch } })
  const setGesture = <K extends keyof Gestures>(key: K, value: Gestures[K]): void =>
    set({ gestures: { ...hm.gestures, [key]: value } })

  const setOn = (value: boolean): void => {
    const result = toggleControl(settings, 'handMouse', value)
    if (result.kind === 'ok') save(result.settings)
    // Making room for it (or a conflict) is decided on the Controls page.
    else go('controls', 'handMouse')
  }

  const cameraId = settings.general.cameraId
  const setCamera = (id: string): void => save({ ...settings, general: { ...settings.general, cameraId: id || null } })
  const cameraOptions = [{ value: '', label: 'Default camera' }, ...cameras.map((c) => ({ value: c.id, label: c.label }))]
  if (cameraId && !cameras.some((c) => c.id === cameraId)) {
    cameraOptions.push({ value: cameraId, label: 'Camera not connected' })
  }
  const trackpad = hm.movement === 'relative'

  const handVisible = on && status.handVisible && (status.state === 'running' || status.state === 'paused')

  return (
    <>
      {!mac && <PageHeader title="Hand mouse" parent={{ title: 'Controls', onOpen: () => go('controls') }} />}
      <Alerts {...props} />

      <Group>
        <Row
          icon={<Icon.Hand />}
          title="Hand mouse"
          description={
            hm.gestures.fist === 'pause'
              ? 'Make a fist to pause. Open your hand to continue.'
              : `Move your hand to move the ${words.cursor}. Pinch to click.`
          }
          control={<Toggle label="Hand mouse" checked={on} onChange={setOn} />}
        />
      </Group>

      <Group>
        <div className="camera-card" id="s-camera">
          <CameraPreview subject="hand" enabled={on} offText="Hand mouse is off" status={status} cameraOn={settings.general.cameraOn} />
          <div className="camera-side">
            <div className="row-title">Camera</div>
            <p className="row-desc">
              {trackpad
                ? `The blue dot is the point Rector follows, at the base of your fingers. Only the outline is shown, and video never leaves this ${words.computer}.`
                : `Keep your hand inside the box. The blue dot is your ${words.cursor}. Only the outline is shown, and video never leaves this ${words.computer}.`}
            </p>
            <div className="camera-actions">
              <Select
                label="Camera"
                value={cameraId ?? ''}
                options={cameraOptions}
                onChange={setCamera}
              />
              {/* Moves the box to where the hand is now, so it needs a hand in view. */}
              {!trackpad && (
                <Button onClick={() => window.rector.recenterHand()} disabled={!handVisible}>
                  Reset position
                </Button>
              )}
            </div>
          </div>
        </div>
      </Group>

      <Group title="Camera view">
        <CameraViewRows settings={settings} save={save} words={words} />
      </Group>

      <Group title="Movement">
        <Row
          anchor="movement"
          title="Movement style"
          description={
            trackpad
              ? 'Like a trackpad: small, slow moves are precise, quick flicks go far. Your arm can rest.'
              : 'Your hand points at the screen: each spot in the box is a spot on the screen.'
          }
          control={
            <Select label="Movement style" value={hm.movement} options={MOVEMENT_OPTIONS} onChange={(movement) => set({ movement })} />
          }
        />
        {trackpad && (
          <Row
            anchor="speed"
            title="Speed"
            description={`How far the ${words.cursor} goes for the same hand movement.`}
            control={<Slider label="Speed" min={0} max={1} value={hm.speed} onChange={(speed) => set({ speed })} />}
          />
        )}
        <Row
          anchor="hand"
          title="Hand"
          description="When both hands are in view, Rector follows this one."
          control={<Select label="Hand" value={hm.hand} options={HAND_OPTIONS} onChange={(hand) => set({ hand })} />}
        />
        <Row
          anchor="smoothing"
          title="Smoothing"
          description="More smoothing hides shaky movement but adds a slight delay."
          control={
            <Slider label="Smoothing" min={0} max={1} value={hm.smoothing} onChange={(smoothing) => set({ smoothing })} />
          }
        />
        {!trackpad && (
        <Row
          anchor="area"
          title="Hand area"
          description="A smaller area means less hand movement to cross the screen."
          control={
            <Slider
              label="Hand area"
              min={AREA_RANGE.min}
              max={AREA_RANGE.max}
              value={hm.area}
              onChange={(area) => set({ area })}
            />
          }
        />
        )}
      </Group>

      <Group title="Gestures">
        {GESTURE_KEYS.map((key) => (
          <Row
            key={key}
            anchor={key}
            title={GESTURES[key].title}
            control={
              <Select
                label={GESTURES[key].title}
                value={hm.gestures[key]}
                options={GESTURES[key].options}
                onChange={(v) => setGesture(key, v)}
              />
            }
          />
        ))}
      </Group>
    </>
  )
}
