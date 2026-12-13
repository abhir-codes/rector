import { contextBridge, ipcRenderer } from 'electron'
import { type CameraViewBridge, type CameraViewState, IPC, type PreviewFrame } from '@shared/ipc'

function subscribe<T>(channel: string, cb: (value: T) => void): () => void {
  const listener = (_e: Electron.IpcRendererEvent, value: T): void => cb(value)
  ipcRenderer.on(channel, listener)
  return () => ipcRenderer.removeListener(channel, listener)
}

const api: CameraViewBridge = {
  platform: process.platform,
  onFrame: (cb) => subscribe<PreviewFrame>(IPC.cameraViewFrame, cb),
  onState: (cb) => subscribe<CameraViewState>(IPC.cameraViewState, cb),
  ready: () => ipcRenderer.send(IPC.cameraViewReady),
  close: () => ipcRenderer.send(IPC.cameraViewClose),
  resize: (step) => ipcRenderer.send(IPC.cameraViewResize, step),
  drag: (phase, x, y) => ipcRenderer.send(IPC.cameraViewDrag, phase, x, y)
}

contextBridge.exposeInMainWorld('rectorCamera', api)
