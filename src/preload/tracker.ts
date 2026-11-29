import { contextBridge, ipcRenderer } from 'electron'
import { IPC, type TrackerBridge } from '@shared/ipc'

function subscribe<T>(channel: string, cb: (value: T) => void): () => void {
  const listener = (_e: Electron.IpcRendererEvent, value: T): void => cb(value)
  ipcRenderer.on(channel, listener)
  return () => ipcRenderer.removeListener(channel, listener)
}

const api: TrackerBridge = {
  onConfig: (cb) => subscribe(IPC.trackerConfig, cb),
  onRecenter: (cb) => subscribe<void>(IPC.recenter, () => cb()),
  onSpeaking: (cb) => subscribe(IPC.speaking, cb),
  ready: () => ipcRenderer.send(IPC.trackerReady),
  pointer: (cmds) => ipcRenderer.send(IPC.pointer, cmds),
  status: (s) => ipcRenderer.send(IPC.trackerStatus, s),
  preview: (f) => ipcRenderer.send(IPC.preview, f),
  recentered: (c) => ipcRenderer.send(IPC.recentered, c)
}

contextBridge.exposeInMainWorld('rectorTracker', api)
