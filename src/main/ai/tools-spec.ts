// The tools the AI helper gets: just enough to use a computer like a person would.
// Shared by the tool server (which lists them) and the main process (which carries them out).

export type ToolContent = { type: 'text'; text: string } | { type: 'image'; data: string; mimeType: string }

export interface ToolResult {
  content: ToolContent[]
  isError?: boolean
}

/** One line of JSON each way between the tool server and Rector. */
export interface BridgeRequest {
  token: string
  id: number
  name: string
  args: Record<string, unknown>
}
export interface BridgeResponse {
  id: number
  result: ToolResult
}

interface ToolSpec {
  name: string
  description: string
  inputSchema: { type: 'object'; properties: Record<string, unknown>; required?: string[] }
}

const xy = {
  x: { type: 'number', description: 'Pixels from the left of the latest screenshot.' },
  y: { type: 'number', description: 'Pixels from the top of the latest screenshot.' }
}

export const TOOLS: readonly ToolSpec[] = [
  {
    name: 'screenshot',
    description:
      'Take a screenshot of the screen the person is using. Every x/y in the other tools is a pixel position in the most recent screenshot.',
    inputSchema: { type: 'object', properties: {} }
  },
  {
    name: 'click',
    description: 'Click at a point. Use button "right" for a right-click and double: true for a double-click.',
    inputSchema: {
      type: 'object',
      properties: {
        ...xy,
        button: { type: 'string', enum: ['left', 'right'] },
        double: { type: 'boolean' }
      },
      required: ['x', 'y']
    }
  },
  {
    name: 'move',
    description: 'Move the pointer to a point without clicking (to hover).',
    inputSchema: { type: 'object', properties: xy, required: ['x', 'y'] }
  },
  {
    name: 'drag',
    description: 'Press at one point, move to another, and release.',
    inputSchema: {
      type: 'object',
      properties: {
        fromX: { type: 'number' },
        fromY: { type: 'number' },
        toX: { type: 'number' },
        toY: { type: 'number' }
      },
      required: ['fromX', 'fromY', 'toX', 'toY']
    }
  },
  {
    name: 'type',
    description: 'Type text where the keyboard focus is. Click the text field first.',
    inputSchema: { type: 'object', properties: { text: { type: 'string' } }, required: ['text'] }
  },
  {
    name: 'key',
    description:
      'Press a key or shortcut, e.g. "enter", "escape", "tab", "ctrl+l", "alt+left", "pagedown". "mod" means Ctrl on Windows and Cmd on Mac, e.g. "mod+c".',
    inputSchema: {
      type: 'object',
      properties: { keys: { type: 'string' }, times: { type: 'number', minimum: 1, maximum: 20 } },
      required: ['keys']
    }
  },
  {
    name: 'scroll',
    description: 'Scroll the mouse wheel, optionally at a point. amount is in wheel notches (default 5).',
    inputSchema: {
      type: 'object',
      properties: {
        direction: { type: 'string', enum: ['up', 'down', 'left', 'right'] },
        amount: { type: 'number', minimum: 1, maximum: 30 },
        ...xy
      },
      required: ['direction']
    }
  },
  {
    name: 'open',
    description: 'Open an app by name (e.g. "Notepad", "Spotify") or a web address (e.g. "https://www.youtube.com").',
    inputSchema: { type: 'object', properties: { target: { type: 'string' } }, required: ['target'] }
  },
  {
    name: 'wait',
    description: 'Wait for something to load, 0.5 to 5 seconds.',
    inputSchema: { type: 'object', properties: { seconds: { type: 'number' } }, required: ['seconds'] }
  },
  {
    name: 'ask',
    description:
      'Ask the person a yes/no question, shown on screen and answered by voice. Use it before anything that sends, posts, buys, deletes, or cannot be undone. Returns their answer.',
    inputSchema: { type: 'object', properties: { question: { type: 'string', description: 'Short, under 60 characters.' } }, required: ['question'] }
  }
]
