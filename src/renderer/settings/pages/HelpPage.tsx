// How to use: where Rector lives, every gesture and face action as they're set now, how to talk to
// it, and what to do when something doesn't work. Plus the welcome, to go through again.
import { holdKeyLabel } from '@shared/settings'
import { Icon } from '../icons'
import type { PageProps } from '../nav'
import { AppMark, Button, Group, PageHeader, Row } from '../ui'

const ACTION: Record<string, string> = {
  click: 'Click',
  doubleClick: 'Double-click',
  rightClick: 'Right-click',
  drag: 'Drag',
  scroll: 'Scroll',
  pause: 'Pause the hand mouse'
}

/** [what you do, what it does], leaving out the ones set to do nothing. */
function named(pairs: ReadonlyArray<readonly [string, string]>): Array<[string, string]> {
  return pairs.filter(([, action]) => action !== 'none').map(([what, action]) => [what, ACTION[action] ?? action])
}

export function HelpPage({ settings, info, words, mac, go, showWelcome }: PageProps) {
  const g = settings.handMouse.gestures
  const trackpad = settings.handMouse.movement === 'relative'
  const v = settings.voice
  const start =
    v.startListening === 'holdKey'
      ? `Hold ${holdKeyLabel(v.holdKey, window.rector.platform)} while you speak.`
      : `Start with “${v.wakeWord},” then say what you want.`

  const gestures = named([
    ['Pinch thumb and index finger', g.pinchIndex],
    ['Pinch thumb and middle finger', g.pinchMiddle],
    ['Pinch and hold, then move', g.pinchHold],
    ['Raise two fingers and move', g.twoFingers],
    ['Make a fist', g.fist]
  ])

  const face = settings.faceClicks
  const faceRows = named([
    ['Open your mouth', face.mouthOpen],
    ['Raise your eyebrows', face.eyebrowsRaise]
  ])

  return (
    <>
      {!mac && <PageHeader title="How to use" description="Everything Rector understands, and what to do when something doesn’t work." />}

      <Group>
        <Row
          anchor="welcome"
          icon={<Icon.Help />}
          title="Welcome tour"
          description="Choose your controls again and practise each one, with a check mark as it works."
          control={<Button onClick={showWelcome}>Start</Button>}
        />
      </Group>

      <Group title={mac ? 'Rector in the menu bar' : 'Rector in the tray'}>
        <Row
          icon={<AppMark tiny />}
          title="The ring icon"
          description={
            mac
              ? 'Rector runs in the menu bar at the top of the screen. Click its ring icon for the menu.'
              : 'Rector runs in the tray by the clock. Click its ring icon to open Settings, or right-click it for the menu. If you can’t see it, click the ^ arrow by the clock.'
          }
        />
        <Row indent title="Use camera, Use microphone" description="Turn off to close the camera or microphone completely, until you turn it back on." />
        <Row indent title="Show camera view" description="A small window in the corner of the screen shows what Rector sees." />
        <Row indent title="Pause" description="Stops everything for 10 minutes, for an hour, or until you choose Resume." />
      </Group>

      <Group title="Hand mouse">
        <Row
          icon={<Icon.Hand />}
          title="Move your hand"
          description={
            trackpad
              ? `Moves the ${words.cursor}, like a finger on a trackpad. Small, slow moves are precise; quick moves go far.`
              : `Your hand points at the screen. Keep it inside the box shown in the camera picture.`
          }
          onOpen={() => go('handMouse')}
        />
        {gestures.map(([gesture, action]) => (
          <Row key={gesture} indent title={gesture} control={<span className="value-text">{action}</span>} />
        ))}
        <Row
          indent
          title="To be seen well"
          description="Sit about an arm’s length from the camera, with light in front of you rather than behind you. Keep your palm toward the screen."
        />
      </Group>

      <Group title={mac ? 'Head mouse & face clicks' : 'Head mouse and face clicks'}>
        <Row
          icon={<Icon.Head />}
          title="Turn your head"
          description={`Head mouse moves the ${words.cursor} with your nose.${settings.headMouse.dwellClick ? ' Hold still for a moment to click.' : ''}`}
          onOpen={() => go('headFace')}
        />
        {faceRows.map(([what, action]) => (
          <Row key={what} indent title={what} description="With Face clicks on." control={<span className="value-text">{action}</span>} />
        ))}
      </Group>

      <Group title="Voice">
        <Row icon={<Icon.Mic />} title="Talking to Rector" description={`${start} For example: “scroll down,” “click,” “open YouTube,” “show numbers.”`} />
        <Row
          indent
          title="Everything you can say"
          description="The full list is on the Voice page."
          onOpen={() => go('voice', 'commands')}
        />
      </Group>

      <Group title="If something doesn’t work">
        <Row
          icon={<Icon.Mouse />}
          title={`The ${words.cursor} doesn’t move`}
          description={
            mac
              ? `Check that Accessibility is allowed in Privacy & Permissions${info?.accessibilityGranted === false ? ' (it isn’t yet)' : ''}, then quit Rector and open it again. Check that Hand mouse or Head mouse is on in Controls.`
              : 'Check that Hand mouse or Head mouse is on in Controls, and that Rector isn’t paused.'
          }
          onOpen={() => go(mac ? 'privacy' : 'controls')}
        />
        <Row
          icon={<Icon.Camera />}
          title="Rector doesn’t see my hand or face"
          description="Turn on the camera view to see what Rector sees. Add light in front of you, and close other apps that use the camera."
          onOpen={() => go('handMouse', 'cameraView')}
        />
        <Row
          icon={<Icon.Mic />}
          title="Rector doesn’t hear me"
          description={`Check that Use microphone is on in the Rector menu, and that the right microphone is chosen on the Voice page. The Voice page also shows the last thing Rector heard.`}
          onOpen={() => go('voice', 'microphone')}
        />
      </Group>
    </>
  )
}
