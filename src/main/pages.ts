// Where each renderer page and preload script lives, in development and in a packaged build.
import { join } from 'node:path'
import type { BrowserWindow } from 'electron'

export type Page = 'settings' | 'tracker' | 'listener' | 'overlay' | 'camera'

export function preloadPath(page: Page): string {
  return join(__dirname, '../preload', `${page}.js`)
}

export function loadPage(win: BrowserWindow, page: Page, hash?: string): Promise<void> {
  const devUrl = process.env['ELECTRON_RENDERER_URL']
  if (devUrl) return win.loadURL(`${devUrl}/${page}.html${hash ? `#${hash}` : ''}`)
  return win.loadFile(join(__dirname, '../renderer', `${page}.html`), hash ? { hash } : undefined)
}

/** True if a web contents is showing one of our own pages. */
export function isOwnPage(url: string): boolean {
  const devUrl = process.env['ELECTRON_RENDERER_URL']
  if (devUrl && url.startsWith(devUrl)) return true
  return url.startsWith('file://') && url.includes('/renderer/')
}
