# Rector

Control your computer without a mouse: with your hand, your head, your face or your voice.

Rector runs quietly in the tray (Windows) or menu bar (macOS). The window is only for settings; the controls work in the background, in any app.

| Control | How it works |
| --- | --- |
| Hand mouse | Move one hand in front of the webcam like on a trackpad. Pinch to click, pinch and hold to drag, two fingers to scroll, a fist to pause. |
| Head mouse | Turn your head to move the pointer. Optional dwell click: hold still to click. |
| Face clicks | Open your mouth to click, raise your eyebrows to right-click. Pairs with Head mouse for hands-free use. |
| Voice commands | Say "Hey Rector, scroll down", or hold Right Ctrl and speak. Speech is recognised on this computer. |
| Dictation | Say "start typing", then talk: your words are typed into any app. "Stop typing" to finish. |
| Numbers and grid | Say "show numbers" to label everything clickable, or "show grid" to zoom in on any spot, then say a number. |

Up to two controls can be on at once. Camera video and microphone audio never leave the computer.

**AI helper.** Requests Rector doesn't know ("open YouTube and play lo-fi music") go to your own [Claude Code](https://docs.anthropic.com/en/docs/claude-code) or [Codex](https://github.com/openai/codex) command-line tool, if one is installed and signed in. It looks at the screen, then clicks and types through Rector, and asks you to say "yes" before anything risky. Rector never asks for a password or an API key.

## Run it on a Mac

You need macOS 13 or later and [Node.js](https://nodejs.org) 22 or later (`node -v` to check).

```sh
git clone https://github.com/abhir-codes/rector.git
cd rector
npm install
npm run dev
```

`npm install` also downloads the hand, face and speech models (about 150 MB) into `resources/`. It only does this once.

Rector appears in the menu bar. Click it and choose **Settings…**.

### macOS permissions

macOS asks for these the first time they're needed:

- **Camera**: for Hand mouse, Head mouse and Face clicks.
- **Accessibility**: to move the pointer, click and type. Turn Rector (or **Electron** while running with `npm run dev`) on in System Settings › Privacy & Security › Accessibility, then quit and start Rector again.
- **Microphone**: for voice.

When Rector is started from Terminal, macOS sometimes asks on Terminal's behalf. That's fine: allow it for Terminal, or turn on both Terminal and Electron in the Accessibility list.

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
- **macOS**: `dist/Rector-<version>-arm64.dmg` (Apple silicon) and `dist/Rector-<version>-x64.dmg` (Intel). The build isn't signed, so the first time, right-click Rector in Applications and choose **Open**. As an installed app, the permission prompts name Rector instead of Terminal or Electron.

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
```

Built with Electron, React and TypeScript. Hand and face tracking use MediaPipe; speech recognition uses sherpa-onnx with the Moonshine model, all running locally. Mouse and keyboard control go through the operating system directly (SendInput on Windows, Quartz events on macOS).

## Status

Early and in active development. Tested on Windows 11:

- Hand mouse with a real camera.
- Voice commands, dictation, numbers, grid and the AI helper (through Codex) with recorded speech.
- The Windows installer build.

Head mouse and face clicks pass their unit tests but haven't been tried with a real face yet. The macOS build is untested, so please report anything that doesn't work.
