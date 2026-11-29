import { contextBridge, ipcRenderer } from 'electron'
import { IPC, type OverlayBridge, type OverlayState, type VoiceBarState } from '@shared/ipc'

function subscribe<T>(channel: string, cb: (value: T) => void): () => void {
  const listener = (_e: Electron.IpcRendererEvent, value: T): void => cb(value)
  ipcRenderer.on(channel, listener)
  return () => ipcRenderer.removeListener(channel, listener)
}

const api: OverlayBridge = {
  platform: process.platform,
  onVoiceBar: (cb) => subscribe<VoiceBarState>(IPC.voiceBar, cb),
  onOverlay: (cb) => subscribe<OverlayState>(IPC.overlay, cb),
  ready: () => ipcRenderer.send(IPC.overlayReady)
}

contextBridge.exposeInMainWorld('rectorOverlay', api)
