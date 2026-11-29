// A tiny Model Context Protocol server, started by Claude Code or Codex (over stdin/stdout) while
// the AI helper works. It lists Rector's tools and passes each call to the running Rector app
// through a private local pipe. It can do nothing on its own.
import { connect, type Socket } from 'node:net'
import { createInterface } from 'node:readline'
import { type BridgeRequest, type BridgeResponse, TOOLS, type ToolResult } from './tools-spec'

const PIPE = process.env['RECTOR_PIPE'] ?? ''
const TOKEN = process.env['RECTOR_TOKEN'] ?? ''
const VERSION = '1.0.0'

interface RpcMessage {
  jsonrpc: '2.0'
  id?: number | string | null
  method?: string
  params?: Record<string, unknown>
}

function send(message: unknown): void {
  process.stdout.write(`${JSON.stringify(message)}\n`)
}

// ---------- Link to Rector ----------

let socket: Socket | null = null
let nextId = 1
const waiting = new Map<number, (r: ToolResult) => void>()

function link(): Socket {
  if (socket && !socket.destroyed) return socket
  const s = connect(PIPE)
  s.setEncoding('utf8')
  let buffer = ''
  s.on('data', (chunk: string) => {
    buffer += chunk
    let nl: number
    while ((nl = buffer.indexOf('\n')) >= 0) {
      const line = buffer.slice(0, nl)
      buffer = buffer.slice(nl + 1)
      try {
        const res = JSON.parse(line) as BridgeResponse
        waiting.get(res.id)?.(res.result)
        waiting.delete(res.id)
      } catch {
        // Ignore anything malformed.
      }
    }
  })
  const fail = (): void => {
    for (const [, done] of waiting) done({ content: [{ type: 'text', text: 'Rector is not running.' }], isError: true })
    waiting.clear()
    socket = null
  }
  s.on('error', fail)
  s.on('close', fail)
  socket = s
  return s
}

function callRector(name: string, args: Record<string, unknown>): Promise<ToolResult> {
  return new Promise((resolve) => {
    const id = nextId++
    waiting.set(id, resolve)
    const req: BridgeRequest = { token: TOKEN, id, name, args }
    link().write(`${JSON.stringify(req)}\n`)
  })
}

// ---------- MCP over stdio ----------

async function handle(msg: RpcMessage): Promise<void> {
  const reply = (result: unknown): void => send({ jsonrpc: '2.0', id: msg.id, result })
  const error = (code: number, message: string): void => send({ jsonrpc: '2.0', id: msg.id, error: { code, message } })
  const isRequest = msg.id !== undefined && msg.id !== null

  switch (msg.method) {
    case 'initialize': {
      const asked = typeof msg.params?.['protocolVersion'] === 'string' ? (msg.params['protocolVersion'] as string) : '2025-06-18'
      reply({
        protocolVersion: asked,
        capabilities: { tools: { listChanged: false } },
        serverInfo: { name: 'rector', version: VERSION },
        instructions:
          "These tools control the person's computer: look with screenshot, then click, type, press keys, scroll, or open apps."
      })
      return
    }
    case 'ping':
      reply({})
      return
    case 'tools/list':
      reply({ tools: TOOLS })
      return
    case 'tools/call': {
      const name = String(msg.params?.['name'] ?? '')
      const args = (msg.params?.['arguments'] ?? {}) as Record<string, unknown>
      if (!TOOLS.some((t) => t.name === name)) {
        reply({ content: [{ type: 'text', text: `Unknown tool: ${name}` }], isError: true })
        return
      }
      reply(await callRector(name, args))
      return
    }
    default:
      if (isRequest) error(-32601, `Method not found: ${msg.method}`)
  }
}

const rl = createInterface({ input: process.stdin })
rl.on('line', (line) => {
  if (!line.trim()) return
  let msg: RpcMessage
  try {
    msg = JSON.parse(line) as RpcMessage
  } catch {
    send({ jsonrpc: '2.0', id: null, error: { code: -32700, message: 'Parse error' } })
    return
  }
  void handle(msg).catch((err: unknown) => {
    if (msg.id !== undefined) send({ jsonrpc: '2.0', id: msg.id, error: { code: -32603, message: String(err) } })
  })
})
rl.on('close', () => process.exit(0))
