import { useCallback, useEffect, useRef, useState } from 'react'
import { type AppInfo, TRACKER_OFF, type TrackerStatus } from '@shared/ipc'
import type { Settings } from '@shared/settings'

const SAVE_DELAY_MS = 150

export interface RectorState {
  settings: Settings | null
  info: AppInfo | null
  status: TrackerStatus
  /** Updates the screen immediately and saves shortly after (sliders fire many changes). */
  save: (next: Settings) => void
}

export function useRector(): RectorState {
  const [settings, setSettings] = useState<Settings | null>(null)
  const [info, setInfo] = useState<AppInfo | null>(null)
  const [status, setStatus] = useState<TrackerStatus>(TRACKER_OFF)
  const pending = useRef<{ timer: number; next: Settings } | null>(null)

  useEffect(() => {
    const api = window.rector
    void api.getSettings().then(setSettings)
    void api.getStatus().then((s) => s && setStatus(s))
    const refreshInfo = (): void => void api.getAppInfo().then(setInfo)
    refreshInfo()
    // Permissions can change in System Settings while we're in the background.
    window.addEventListener('focus', refreshInfo)
    const offInfo = api.onAppInfoChanged(refreshInfo)
    const offSettings = api.onSettingsChanged((s) => {
      if (!pending.current) setSettings(s)
    })
    const offStatus = api.onTrackerStatus(setStatus)
    return () => {
      window.removeEventListener('focus', refreshInfo)
      offInfo()
      offSettings()
      offStatus()
    }
  }, [])

  const save = useCallback((next: Settings) => {
    setSettings(next)
    if (pending.current) window.clearTimeout(pending.current.timer)
    const timer = window.setTimeout(() => {
      const toSave = pending.current?.next ?? next
      pending.current = null
      void window.rector.saveSettings(toSave).then((saved) => {
        if (!pending.current) setSettings(saved)
      })
    }, SAVE_DELAY_MS)
    pending.current = { timer, next }
  }, [])

  return { settings, info, status, save }
}
