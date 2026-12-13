# Rector

Control your computer without a mouse: with your hand, your head, your face or your voice.

Rector runs quietly in the tray (Windows) or menu bar (macOS). The window is only for settings; the controls work in the background, in any app.

| Control | How it works |
| --- | --- |
| Hand mouse | Move one hand in front of the webcam like on a trackpad. Pinch to click, pinch and hold to drag, two fingers to scroll, a fist to pause. |
| Head mouse | Turn your head to move the pointer. Optional dwell click: hold still to click. |
| Face clicks | Open your mouth to click, raise your eyebrows to right-click. Pairs with Head mouse for hands-free use. |
| Voice commands | Say "Hey Rector, scroll down", or hold Right Ctrl (Right Option on a Mac) and speak. Speech is recognised on this computer. |
| Dictation | Say "start typing", then talk: your words are typed into any app. "Stop typing" to finish. |
| Numbers and grid | Say "show numbers" to label everything clickable, or "show grid" to zoom in on any spot, then say a number. |

Up to two controls can be on at once. Camera video and microphone audio never leave the computer.

**Getting started.** The first time Rector opens, a short welcome asks what you'd like to use, asks for each permission on a Mac (explaining it first), and lets you try every gesture, with a check mark as each one works. Settings › How to use lists every gesture and voice command, says what to do when something doesn't work, and can start the welcome again.

**Camera view.** If you like, a small window in the corner of the screen shows what the camera sees and the outline Rector follows, so you can tell at a glance whether it can see you. Drag it anywhere; its **+** and **−** buttons change its size, and **×** hides it. Turn it on in the last step of the welcome, in the Rector menu (**Show camera view**), or in Settings › Hand mouse, where you can also show only the outline instead of the picture. The picture never leaves the computer.

**Camera and microphone switches.** The Rector menu (click the icon in the tray or menu bar) has **Use camera** and **Use microphone**. Turning one off closes that device completely, whatever controls are on, and Rector remembers it until you turn it back on. They're also in Settings › Privacy, and you can say "camera off" and "camera on". **Pause** in the same menu stops everything for 10 minutes, an hour, or until you resume.

**AI helper.** Requests Rector doesn't know ("open YouTube and play lo-fi music") go to your own [Claude Code](https://docs.anthropic.com/en/docs/claude-code) or [Codex](https://github.com/openai/codex) command-line tool, if one is installed and signed in. It looks at the screen, then clicks and types through Rector, and asks you to say "yes" before anything risky. Rector never asks for a password or an API key.

## Run it on a Mac

**Rector hasn't been run on a real Mac yet.** The Mac code was written and checked against Apple's documentation on a Windows PC. Please report what doesn't work, and copy the text from the Terminal window with it.

You need macOS 13 or later and [Node.js](https://nodejs.org) 22 or later (`node -v` to check). In Terminal:

```sh
git clone https://github.com/abhir-codes/rector.git
cd rector
npm install
npm run dev
```

- If macOS offers to install the "command line developer tools" when you run `git`, click **Install**, wait for it to finish, then run the `git clone` line again.
- `npm install` also downloads the hand, face and speech models (about 150 MB) into `resources/`. It only does this once.
- To try it without it ever moving the pointer or typing, use `npm run dev:dry` instead of `npm run dev`.
- To stop Rector, click in the Terminal window and press Control-C, or choose **Quit Rector** from its menu.

Rector appears in the menu bar (a ring icon) and the welcome opens. It walks you through choosing what to use, allowing each permission, and trying it out.

To get a newer version later, stop Rector, then in Terminal:

```sh
cd rector
git pull
npm install
npm run dev
```

### macOS permissions

The welcome asks for the ones your controls need, one at a time, and shows a check mark as each is allowed. Settings › Privacy & Permissions lists all of them, each with a button that opens the right place in System Settings.

- **Accessibility**: to move the pointer, click and type. Turn Rector (or **Electron** while running with `npm run dev`) on in System Settings › Privacy & Security › Accessibility, then quit and start Rector again.
- **Camera**: for Hand mouse, Head mouse and Face clicks.
- **Microphone**: for voice.
- **Automation (System Events)**: for "show numbers", which asks System Events where buttons and links are. "Show grid" works without it.
- **Screen Recording**: only for the AI helper, which takes screenshots. After allowing it, quit and reopen Rector.
- **Input Monitoring**: only if holding the hold-to-talk key does nothing. Turn Rector on in System Settings › Privacy & Security › Input Monitoring.

When Rector is started from Terminal, macOS sometimes asks on Terminal's behalf. That's fine: allow it for Terminal, or turn on both Terminal and Electron in the Accessibility list.

MacBook keyboards have no right Control key, so on a Mac the hold-to-talk key is **Right Option** (Right Command and Right Control are in Settings › Voice).

## Run it on Windows

```powershell
git clone https://github.com/abhir-codes/rector.git
cd rector
npm install
npm run dev
```

Rector appears in the tray, near the clock. Click it to open Settings.

## Install it like a normal app

`npm run dist` builds an installer for the system you run it on:

- **Windows**: `dist/Rector-Setup-<version>.exe`
- **macOS**: `dist/Rector-<version>-arm64.dmg` on an Apple silicon Mac, or `dist/Rector-<version>-x64.dmg` on an Intel Mac. Build on the same kind of Mac you'll install on: the mouse-control and speech parts are made for one kind of chip.

The Mac build isn't notarized by Apple, so the first time you open it macOS refuses. Open **System Settings › Privacy & Security**, scroll down to the message about Rector, and click **Open Anyway**. (On macOS 14 and earlier you can instead right-click Rector in Applications and choose **Open**.) As an installed app, the permission prompts name Rector instead of Terminal or Electron. After installing a new build, macOS may ask for Accessibility again: turn Rector off and on in that list.

## Trying it safely

`npm run dev:dry` starts Rector in dry-run mode: tracking works and the settings preview shows what it sees, but the mouse and keyboard are never touched. Every action is printed in the terminal instead.

## Tips

- **Hand mouse**: rest your elbow on the desk. Small, slow moves are precise; a quick flick crosses the screen. If your arm gets tired, raise **Speed** in Settings › Hand mouse. Prefer pointing at the screen directly? Set **Movement style** to **Point**.
- **Head mouse**: sit about an arm's length from the camera, with your face lit from the front.
- **Voice**: say "Hey Rector, what can I say?" for examples, or see Settings › Voice. After a command, another can follow within a few seconds without the wake word.
- Pause everything from the tray or menu bar icon at any time.

## Development

```sh
npm test          # unit tests
npm run typecheck
npm run build
npm run smoke     # self-test: starts every part with a fake camera, then quits
```

The self-test runs Rector in test mode with Chromium's fake camera and checks that hand tracking, the camera view, speech recognition, the mouse and keyboard code, the settings window and (on Windows) "show numbers" all start. Set `RECTOR_FAKE_MIC` to a recording of "Hey Rector, scroll down" and `RECTOR_SMOKE_EXPECT=scroll down` to check speech end to end. It prints one `RECTOR_SMOKE` line and exits with 0 when everything passed.

Built with Electron, React and TypeScript. Hand and face tracking use MediaPipe; speech recognition uses sherpa-onnx with the Moonshine model, all running locally. Mouse and keyboard control go through the operating system directly (SendInput on Windows, Quartz events on macOS).

## Status

Early and in active development. Tested on Windows 11:

- Hand mouse with a real camera.
- Voice commands, dictation, numbers, grid, the camera and microphone switches, and the AI helper (through Codex) with recorded speech.
- The welcome, How to use, and the camera view (moving it, its buttons, hiding it, the outline-only mode), with Chromium's fake camera. Resizing the camera view by its edges hasn't been tried.
- The self-test, from source and as the built app, and the Windows installer build.

Head mouse and face clicks pass their unit tests but haven't been tried with a real face yet. The Mac code has been checked against Apple's documentation only: it has never been run on a Mac. That includes the welcome's permission step and the camera view, so please report anything that doesn't work.
