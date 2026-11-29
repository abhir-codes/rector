import type { Drivers } from './types'

export { Pointer } from './pointer'
export { Keyboard } from './keyboard'
export type { Drivers } from './types'

/** Load mouse and keyboard control for this OS. Returns null (with a reason) where none exists. */
export async function loadDrivers(): Promise<{ drivers: Drivers | null; error?: string }> {
  try {
    if (process.platform === 'win32') {
      const { createWindowsDrivers } = await import('./windows')
      return { drivers: createWindowsDrivers() }
    }
    if (process.platform === 'darwin') {
      const { createMacDrivers } = await import('./macos')
      return { drivers: createMacDrivers() }
    }
    return { drivers: null, error: `Mouse control isn't supported on ${process.platform} yet.` }
  } catch (err) {
    return { drivers: null, error: `Couldn't load mouse control: ${(err as Error).message}` }
  }
}
