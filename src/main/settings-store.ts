// Loads and saves settings as JSON in the app's user-data folder.
import { EventEmitter } from 'node:events'
import { mkdir, readFile, rename, writeFile } from 'node:fs/promises'
import { dirname, join } from 'node:path'
import { app } from 'electron'
import { DEFAULT_SETTINGS, type Settings, normalizeSettings } from '@shared/settings'

export class SettingsStore extends EventEmitter<{ changed: [Settings] }> {
  private current: Settings = DEFAULT_SETTINGS
  private readonly file = join(app.getPath('userData'), 'settings.json')
  private writing: Promise<void> = Promise.resolve()

  get(): Settings {
    return this.current
  }

  async load(): Promise<Settings> {
    try {
      this.current = normalizeSettings(JSON.parse(await readFile(this.file, 'utf8')), undefined, process.platform)
    } catch (err) {
      if ((err as NodeJS.ErrnoException).code !== 'ENOENT') console.warn('[settings] unreadable, using defaults:', err)
      this.current = normalizeSettings({}, undefined, process.platform)
    }
    return this.current
  }

  /** Validate, store, persist, and announce new settings. Returns what was actually saved. */
  async save(next: unknown): Promise<Settings> {
    this.current = normalizeSettings(next, undefined, process.platform)
    this.emit('changed', this.current)
    const snapshot = JSON.stringify(this.current, null, 2)
    // Serialise writes and replace the file atomically so a crash never leaves half a file.
    this.writing = this.writing.then(async () => {
      await mkdir(dirname(this.file), { recursive: true })
      const tmp = `${this.file}.tmp`
      await writeFile(tmp, snapshot, 'utf8')
      await rename(tmp, this.file)
    })
    await this.writing.catch((err) => console.error('[settings] save failed:', err))
    return this.current
  }

  async update(fn: (s: Settings) => Settings): Promise<Settings> {
    return this.save(fn(this.current))
  }
}
