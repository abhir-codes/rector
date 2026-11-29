import { useEffect, useState } from 'react'

export interface Device {
  id: string
  label: string
}

/** Cameras or microphones, kept up to date as devices are plugged in and out. */
export function useDevices(kind: 'videoinput' | 'audioinput'): Device[] {
  const [devices, setDevices] = useState<Device[]>([])
  useEffect(() => {
    let alive = true
    const load = async (): Promise<void> => {
      const all = await navigator.mediaDevices.enumerateDevices()
      const fallback = kind === 'videoinput' ? 'Camera' : 'Microphone'
      const list = all
        .filter((d) => d.kind === kind && d.deviceId && d.deviceId !== 'default' && d.deviceId !== 'communications')
        .map((d, i) => ({ id: d.deviceId, label: cleanLabel(d.label) || `${fallback} ${i + 1}` }))
      if (alive) setDevices(list)
    }
    void load()
    navigator.mediaDevices.addEventListener('devicechange', load)
    return () => {
      alive = false
      navigator.mediaDevices.removeEventListener('devicechange', load)
    }
  }, [kind])
  return devices
}

/** "Integrated Camera (04f2:b6ea)" → "Integrated Camera" */
function cleanLabel(label: string): string {
  return label.replace(/\s*\([0-9a-f]{4}:[0-9a-f]{4}\)\s*$/i, '').trim()
}
