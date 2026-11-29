// Serves MediaPipe's WebAssembly runtime and model files to the tracker page
// through a private `rector-asset://` scheme (fetch() can't read file:// URLs).
import { readFile } from 'node:fs/promises'
import { extname, join, normalize, sep } from 'node:path'
import { app, protocol } from 'electron'

export const ASSET_SCHEME = 'rector-asset'

const CONTENT_TYPES: Record<string, string> = {
  '.wasm': 'application/wasm',
  '.js': 'text/javascript',
  '.task': 'application/octet-stream'
}

/** Must run before the app is ready. */
export function registerAssetScheme(): void {
  protocol.registerSchemesAsPrivileged([
    {
      scheme: ASSET_SCHEME,
      privileges: { standard: true, secure: true, supportFetchAPI: true, corsEnabled: true }
    }
  ])
}

function assetRoot(): string {
  return app.isPackaged ? join(process.resourcesPath, 'mediapipe') : join(app.getAppPath(), 'resources', 'mediapipe')
}

/** Must run after the app is ready. */
export function handleAssetScheme(): void {
  const root = assetRoot()
  protocol.handle(ASSET_SCHEME, async (request) => {
    const url = new URL(request.url)
    if (url.hostname !== 'mediapipe') return new Response('Not found', { status: 404 })
    const file = normalize(join(root, decodeURIComponent(url.pathname)))
    // Refuse anything that escapes the asset folder (e.g. "..").
    if (!file.startsWith(root + sep)) return new Response('Forbidden', { status: 403 })
    try {
      const body = await readFile(file)
      return new Response(body, {
        headers: {
          'Content-Type': CONTENT_TYPES[extname(file)] ?? 'application/octet-stream',
          'Access-Control-Allow-Origin': '*'
        }
      })
    } catch {
      return new Response('Not found', { status: 404 })
    }
  })
}
