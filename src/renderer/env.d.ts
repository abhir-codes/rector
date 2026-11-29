import type { SettingsBridge, TrackerBridge } from '@shared/ipc'

declare global {
  interface Window {
    rector: SettingsBridge
    rectorTracker: TrackerBridge
  }
}

export {}
