import {
  type ControlId,
  DWELL_RANGE,
  type FaceClickSettings,
  type HeadMouseSettings,
  toggleControl
} from '@shared/settings'
import { CameraPreview } from '../CameraPreview'
import { CameraViewRows } from '../CameraViewRows'
import { Icon } from '../icons'
import type { PageProps } from '../nav'
import { Group, PageHeader, Row, Select, Slider, Toggle } from '../ui'
import { useDevices } from '../use-devices'
import { Alerts } from './Alerts'

const MOUTH_OPTIONS = [
  { value: 'click', label: 'Click' },
  { value: 'doubleClick', label: 'Double-click' },
  { value: 'none', label: 'Nothing' }
] as const

const BROW_OPTIONS = [
  { value: 'rightClick', label: 'Right-click' },
  { value: 'click', label: 'Click' },
  { value: 'none', label: 'Nothing' }
] as const

export function HeadFacePage(props: PageProps) {
  const { settings, save, status, words, mac, go } = props
  const head = settings.headMouse
  const face = settings.faceClicks
  const headOn = settings.controls.headMouse
  const faceOn = settings.controls.faceClicks
  const cameras = useDevices('videoinput')

  const setHead = (patch: Partial<HeadMouseSettings>): void => save({ ...settings, headMouse: { ...head, ...patch } })
  const setFace = (patch: Partial<FaceClickSettings>): void => save({ ...settings, faceClicks: { ...face, ...patch } })
  const setOn = (id: ControlId, value: boolean): void => {
    const result = toggleControl(settings, id, value)
    if (result.kind === 'ok') save(result.settings)
    // Making room for it (or a conflict with Hand mouse) is decided on the Controls page.
    else go('controls', id)
  }

  const cameraId = settings.general.cameraId
  const cameraOptions = [{ value: '', label: 'Default camera' }, ...cameras.map((c) => ({ value: c.id, label: c.label }))]
  if (cameraId && !cameras.some((c) => c.id === cameraId)) {
    cameraOptions.push({ value: cameraId, label: 'Camera not connected' })
  }

  const seconds = (head.dwellMs / 1000).toFixed(1).replace(/\.0$/, '')

  return (
    <>
      {!mac && (
        <PageHeader
          title="Head and face"
          description="Point by turning your head, and click with your face."
          parent={{ title: 'Controls', onOpen: () => go('controls') }}
        />
      )}
      <Alerts {...props} />

      <Group>
        <Row
          anchor="headMouse"
          icon={<Icon.Head />}
          title="Head mouse"
          description={`Turn your head to move the ${words.cursor}.`}
          control={<Toggle label="Head mouse" checked={headOn} onChange={(v) => setOn('headMouse', v)} />}
        />
        <Row
          anchor="faceClicks"
          icon={<Icon.Face />}
          title="Face clicks"
          description="Open your mouth to click. Raise your eyebrows to right-click."
          control={<Toggle label="Face clicks" checked={faceOn} onChange={(v) => setOn('faceClicks', v)} />}
        />
      </Group>

      <Group>
        <div className="camera-card" id="s-faceCamera">
          <CameraPreview
            subject="face"
            enabled={headOn || faceOn}
            meters={faceOn}
            offText="Head mouse and Face clicks are off"
            status={status}
            cameraOn={settings.general.cameraOn}
          />
          <div className="camera-side">
            <div className="row-title">Camera</div>
            <p className="row-desc">
              The blue dot is your nose, the point Rector follows.{faceOn && ' The bars show how close your mouth and eyebrows are to a click; the line marks where it clicks.'} Video never leaves this {words.computer}.
            </p>
            <div className="camera-actions">
              <Select
                label="Camera"
                value={cameraId ?? ''}
                options={cameraOptions}
                onChange={(id) => save({ ...settings, general: { ...settings.general, cameraId: id || null } })}
              />
            </div>
          </div>
        </div>
      </Group>

      <Group title="Camera view">
        <CameraViewRows settings={settings} save={save} words={words} />
      </Group>

      <Group title="Head mouse" note="Sit about an arm’s length from the camera, with light on your face.">
        <Row
          anchor="headSpeed"
          title="Speed"
          description={`Small, slow turns are precise. A quick turn crosses the screen.`}
          control={<Slider label="Head mouse speed" min={0} max={1} value={head.speed} onChange={(speed) => setHead({ speed })} />}
        />
        <Row
          anchor="headSmoothing"
          title="Smoothing"
          description="More smoothing steadies a shaky pointer but adds a slight delay."
          control={
            <Slider label="Head mouse smoothing" min={0} max={1} value={head.smoothing} onChange={(smoothing) => setHead({ smoothing })} />
          }
        />
        <Row
          anchor="dwell"
          title="Dwell click"
          description={`Click by holding the ${words.cursor} still after moving it.`}
          control={<Toggle label="Dwell click" checked={head.dwellClick} onChange={(dwellClick) => setHead({ dwellClick })} />}
        />
        {head.dwellClick && (
          <Row
            anchor="dwellTime"
            title="Hold still for"
            description={`${seconds} ${seconds === '1' ? 'second' : 'seconds'}`}
            control={
              <Slider
                label="Dwell time"
                min={DWELL_RANGE.min}
                max={DWELL_RANGE.max}
                step={100}
                value={head.dwellMs}
                onChange={(dwellMs) => setHead({ dwellMs })}
              />
            }
          />
        )}
      </Group>

      <Group title="Face clicks" note="Mouth clicks pause while you’re talking, so speaking never clicks.">
        <Row
          anchor="mouth"
          title="Open your mouth"
          control={
            <Select label="Open your mouth" value={face.mouthOpen} options={MOUTH_OPTIONS} onChange={(mouthOpen) => setFace({ mouthOpen })} />
          }
        />
        <Row
          anchor="eyebrows"
          title="Raise your eyebrows"
          control={
            <Select
              label="Raise your eyebrows"
              value={face.eyebrowsRaise}
              options={BROW_OPTIONS}
              onChange={(eyebrowsRaise) => setFace({ eyebrowsRaise })}
            />
          }
        />
        <Row
          anchor="sensitivity"
          title="Sensitivity"
          description="Higher means a smaller expression clicks. Lower it if it clicks by accident."
          control={
            <Slider label="Face click sensitivity" min={0} max={1} value={face.sensitivity} onChange={(sensitivity) => setFace({ sensitivity })} />
          }
        />
      </Group>
    </>
  )
}
