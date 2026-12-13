import { contextBridge, ipcRenderer } from 'electron'
import { IPC, type PreviewFrame, type SettingsBridge, type TrackerStatus, type VoiceStatus } from '@shared/ipc'
import type { Settings } from '@shared/settings'

function subscribe<T>(channel: string, cb: (value: T) => void): () => void {
  const listener = (_e: Electron.IpcRendererEvent, value: T): void => cb(value)
  ipcRenderer.on(channel, listener)
  return () => ipcRenderer.removeListener(channel, listener)
}

const api: SettingsBridge = {
  // Known before the first paint, so the page never flashes the other platform's styling.
  platform: process.platform,
  getAppInfo: () => ipcRenderer.invoke(IPC.appInfo),
  getSettings: () => ipcRenderer.invoke(IPC.settingsGet),
  getStatus: () => ipcRenderer.invoke(IPC.trackerStatusGet),
  getVoiceStatus: () => ipcRenderer.invoke(IPC.voiceStatusGet),
  saveSettings: (s) => ipcRenderer.invoke(IPC.settingsSave, s),
  detectHelpers: () => ipcRenderer.invoke(IPC.helpersDetect),
  requestAccessibility: () => ipcRenderer.send(IPC.requestAccessibility),
  requestAutomation: () => ipcRenderer.send(IPC.requestAutomation),
  openSystemSettings: (pane) => ipcRenderer.send(IPC.openSystemSettings, pane),
  requestMediaAccess: (kind) => ipcRenderer.send(IPC.requestMediaAccess, kind),
  setWelcomeHold: (hold) => ipcRenderer.send(IPC.welcomeHold, hold),
  restart: () => ipcRenderer.send(IPC.restart),
  quit: () => ipcRenderer.send(IPC.quit),
  resume: () => ipcRenderer.send(IPC.resume),
  recenterHand: () => ipcRenderer.send(IPC.recenter),
  setPreviewWanted: (wanted) => ipcRenderer.send(IPC.previewWanted, wanted),
  onSettingsChanged: (cb) => subscribe<Settings>(IPC.settingsChanged, cb),
  onAppInfoChanged: (cb) => subscribe<void>(IPC.appInfoChanged, cb),
  onTrackerStatus: (cb) => subscribe<TrackerStatus>(IPC.trackerStatus, cb),
  onVoiceStatus: (cb) => subscribe<VoiceStatus>(IPC.voiceStatus, cb),
  onPreview: (cb) => subscribe<PreviewFrame>(IPC.preview, cb)
}

contextBridge.exposeInMainWorld('rector', api)
