import { contextBridge, ipcRenderer } from 'electron'
import { IPC, type ListenerBridge, type ListenerConfig } from '@shared/ipc'

const api: ListenerBridge = {
  onConfig: (cb) => {
    const listener = (_e: Electron.IpcRendererEvent, c: ListenerConfig): void => cb(c)
    ipcRenderer.on(IPC.listenerConfig, listener)
    return () => ipcRenderer.removeListener(IPC.listenerConfig, listener)
  },
  ready: () => ipcRenderer.send(IPC.listenerReady),
  audio: (samples) => ipcRenderer.send(IPC.listenerAudio, samples),
  status: (s) => ipcRenderer.send(IPC.listenerStatus, s)
}

contextBridge.exposeInMainWorld('rectorListener', api)
