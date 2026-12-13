// Settings for the camera view, the small window in a corner of the screen that shows what Rector sees.
import { CAMERA_VIEW_WIDTH, type CameraViewSettings, type Settings, needsCamera } from '@shared/settings'
import type { Words } from './copy'
import { Icon } from './icons'
import { Button, Row, Slider, Toggle } from './ui'

interface Props {
  settings: Settings
  save: (next: Settings) => void
  words: Words
  /** Only the on/off switch (for the welcome). */
  compact?: boolean
}

export function CameraViewRows({ settings, save, words, compact = false }: Props) {
  const v = settings.cameraView
  const set = (patch: Partial<CameraViewSettings>): void => save({ ...settings, cameraView: { ...v, ...patch } })
  const idle = v.show && !needsCamera(settings)

  return (
    <>
      <Row
        anchor="cameraView"
        icon={<Icon.CameraView />}
        title="Show camera view"
        description={
          idle
            ? 'Appears while the camera is in use for Hand mouse, Head mouse, or Face clicks.'
            : 'A small window in the corner of the screen shows what Rector sees. Drag it to move it. Its buttons make it bigger or smaller, or hide it.'
        }
        control={<Toggle label="Show camera view" checked={v.show} onChange={(show) => set({ show })} />}
      />
      {!compact && v.show && (
        <>
          <Row
            anchor="cameraViewPicture"
            title="Show the camera picture"
            description={
              v.picture
                ? `The picture stays on this ${words.computer}. It is never saved or sent anywhere.`
                : 'Only the outline of your hand or face is shown.'
            }
            control={<Toggle label="Show the camera picture" checked={v.picture} onChange={(picture) => set({ picture })} />}
          />
          <Row
            anchor="cameraViewSize"
            title="Size"
            control={
              <Slider
                label="Camera view size"
                min={CAMERA_VIEW_WIDTH.min}
                max={CAMERA_VIEW_WIDTH.max}
                step={10}
                value={v.width}
                onChange={(width) => set({ width })}
              />
            }
          />
          <Row
            title="Position"
            description={v.position ? 'Where you moved it.' : 'Bottom-right corner of the main screen.'}
            control={
              <Button disabled={!v.position} onClick={() => set({ position: null })}>
                Move to the corner
              </Button>
            }
          />
        </>
      )}
    </>
  )
}
