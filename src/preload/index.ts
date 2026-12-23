import { contextBridge, ipcRenderer } from 'electron'
import type {
  AppData,
  AsioInfo,
  BibleCatalogEntry,
  BibleModule,
  DataRecoveryInfo,
  LicenseCheck,
  LiveState,
  PickedMedia,
  PresentationImport,
  RemoteInfo,
  ScreenConfig,
  ScreensInfo,
  StageMessage,
  TranscribeResult,
  UpdateInfo,
  WhisperProgress,
  WhisperStatus,
  WindowKind,
} from '../shared/types'

export interface ElectronApi {
  getWindowKind: () => WindowKind
  liveGet: (screenId?: string) => Promise<LiveState>
  liveSet: (patch: Partial<LiveState>) => Promise<LiveState>
  onLive: (callback: (state: LiveState) => void) => () => void
  storeGet: () => Promise<AppData | null>
  storeSet: (data: AppData) => Promise<void>
  mediaPick: (kind: 'image' | 'video' | 'audio' | 'any') => Promise<PickedMedia | null>
  mediaPickMany: (kind: 'image' | 'video' | 'audio' | 'any') => Promise<PickedMedia[] | null>
  mediaImportBuffer: (name: string, data: ArrayBuffer) => Promise<{ name: string; url: string; size: number }>
  presentationImport: () => Promise<PresentationImport | null>
  biblePick: () => Promise<BibleModule | null>
  bibleCatalog: () => Promise<BibleCatalogEntry[]>
  bibleBundled: () => Promise<BibleModule | null>
  bibleBundledById: (id: string) => Promise<BibleModule | null>
  displayList: () => Promise<Array<{ index: number; id: number; label: string; primary: boolean; width: number; height: number }>>
  moveOutputToDisplay: (index: number) => Promise<boolean>
  moveStageToDisplay: (index: number) => Promise<boolean>
  fullscreen: (value: boolean) => Promise<void>
  moveOutputToSecondary: () => Promise<boolean>
  showOutput: () => Promise<void>
  hideOutput: () => Promise<void>
  stageShow: () => Promise<boolean>
  stageMessageGet: () => Promise<StageMessage>
  stageMessageSet: (input: Partial<StageMessage>) => Promise<StageMessage>
  onStageMessage: (callback: (message: StageMessage) => void) => () => void
  alphaShow: (style?: 'lower' | 'full') => Promise<boolean>
  alphaClose: () => Promise<boolean>
  alphaOpen: () => Promise<boolean>
  setTransparent: (value: boolean) => Promise<void>
  exportPackage: () => Promise<void>
  importPackage: () => Promise<AppData | null>
  remoteInfo: () => Promise<RemoteInfo>
  remoteSetEnabled: (value: boolean) => Promise<RemoteInfo>
  multitrackSyncTest: (input: { url?: string; token?: string }) => Promise<{ ok: boolean; error?: string; receive?: boolean; tokenRequired?: boolean }>
  multitrackSendCue: (input: { url?: string; token?: string; cue?: unknown }) => Promise<{ ok: boolean; error?: string; revision?: number }>
  asioInfo: () => Promise<AsioInfo>
  asioOpenPanel: () => Promise<boolean>
  screensList: () => Promise<ScreensInfo>
  screensSave: (screens: ScreenConfig[]) => Promise<ScreensInfo>
  screensOpen: (id: string) => Promise<ScreensInfo>
  screensClose: (id: string) => Promise<ScreensInfo>
  screensMove: (id: string, displayId: number | null) => Promise<ScreensInfo>
  screensRefresh: () => Promise<ScreensInfo>
  onScreens: (callback: (info: ScreensInfo) => void) => () => void
  openExternal: (url: string) => Promise<boolean>
  licenseVerify: (code: string) => Promise<LicenseCheck>
  licenseStatus: () => Promise<LicenseCheck>
  whisperStatus: () => Promise<WhisperStatus>
  whisperEnsure: () => Promise<WhisperStatus>
  whisperTranscribe: (input: { wav: ArrayBuffer; prompt?: string; wordTimes?: boolean }) => Promise<TranscribeResult>
  onWhisperProgress: (callback: (progress: WhisperProgress) => void) => () => void
  appVersion: () => Promise<string>
  updateGet: () => Promise<UpdateInfo | null>
  updateDownload: () => Promise<boolean>
  updateInstall: () => Promise<boolean>
  storeRecovery: () => Promise<DataRecoveryInfo | null>
  logError: (input: { source: string; message: string; stack?: string }) => Promise<boolean>
  onUpdateAvailable: (callback: (info: UpdateInfo) => void) => () => void
  textCurrentFile: () => Promise<string | null>
  textPickFile: () => Promise<string | null>
  textClearFile: () => Promise<string | null>
}

const api: ElectronApi = {
  getWindowKind: () => {
    const kind = new URLSearchParams(window.location.search).get('window')
    if (kind === 'output' || kind === 'stage') return kind
    return 'control'
  },

  liveGet: (screenId) => ipcRenderer.invoke('live:get', screenId),
  liveSet: (patch) => ipcRenderer.invoke('live:set', patch),
  onLive: (callback) => {
    const listener = (_event: unknown, state: LiveState) => callback(state)
    ipcRenderer.on('live:changed', listener)
    return () => ipcRenderer.removeListener('live:changed', listener)
  },

  storeGet: () => ipcRenderer.invoke('store:get'),
  storeSet: (data) => ipcRenderer.invoke('store:set', data),
  mediaPick: (kind) => ipcRenderer.invoke('media:pick', kind),
  mediaPickMany: (kind) => ipcRenderer.invoke('media:pickMany', kind),
  mediaImportBuffer: (name, data) => ipcRenderer.invoke('media:importBuffer', name, data),
  presentationImport: () => ipcRenderer.invoke('presentation:import'),
  biblePick: () => ipcRenderer.invoke('bible:pick'),
  bibleCatalog: () => ipcRenderer.invoke('bible:catalog'),
  bibleBundled: () => ipcRenderer.invoke('bible:bundled'),
  bibleBundledById: (id) => ipcRenderer.invoke('bible:bundledById', id),
  displayList: () => ipcRenderer.invoke('display:list'),
  moveOutputToDisplay: (index) => ipcRenderer.invoke('display:moveOutput', index),
  moveStageToDisplay: (index) => ipcRenderer.invoke('display:moveStage', index),

  fullscreen: (value) => ipcRenderer.invoke('output:fullscreen', value),
  moveOutputToSecondary: () => ipcRenderer.invoke('output:toSecondary'),
  showOutput: () => ipcRenderer.invoke('output:show'),
  hideOutput: () => ipcRenderer.invoke('output:hide'),
  stageShow: () => ipcRenderer.invoke('stage:show'),
  stageMessageGet: () => ipcRenderer.invoke('stageMessage:get'),
  stageMessageSet: (input) => ipcRenderer.invoke('stageMessage:set', input),
  onStageMessage: (callback) => {
    const listener = (_event: unknown, message: StageMessage) => callback(message)
    ipcRenderer.on('stageMessage:changed', listener)
    return () => ipcRenderer.removeListener('stageMessage:changed', listener)
  },
  alphaShow: (style) => ipcRenderer.invoke('alpha:show', style),
  alphaClose: () => ipcRenderer.invoke('alpha:close'),
  alphaOpen: () => ipcRenderer.invoke('alpha:open'),
  setTransparent: (value) => ipcRenderer.invoke('output:transparent', value),

  exportPackage: () => ipcRenderer.invoke('app:export'),
  importPackage: () => ipcRenderer.invoke('app:import'),
  remoteInfo: () => ipcRenderer.invoke('remote:info'),
  remoteSetEnabled: (value) => ipcRenderer.invoke('remote:setEnabled', value),
  multitrackSyncTest: (input) => ipcRenderer.invoke('multitrack:syncTest', input),
  multitrackSendCue: (input) => ipcRenderer.invoke('multitrack:sendCue', input),
  asioInfo: () => ipcRenderer.invoke('asio:info'),
  asioOpenPanel: () => ipcRenderer.invoke('asio:openPanel'),
  screensList: () => ipcRenderer.invoke('screens:list'),
  screensSave: (screens) => ipcRenderer.invoke('screens:save', screens),
  screensOpen: (id) => ipcRenderer.invoke('screens:open', id),
  screensClose: (id) => ipcRenderer.invoke('screens:close', id),
  screensMove: (id, displayId) => ipcRenderer.invoke('screens:move', id, displayId),
  screensRefresh: () => ipcRenderer.invoke('screens:refresh'),
  onScreens: (callback) => {
    const listener = (_event: unknown, info: ScreensInfo) => callback(info)
    ipcRenderer.on('screens:changed', listener)
    return () => ipcRenderer.removeListener('screens:changed', listener)
  },
  openExternal: (url) => ipcRenderer.invoke('shell:openExternal', url),
  licenseVerify: (code) => ipcRenderer.invoke('license:verify', code),
  licenseStatus: () => ipcRenderer.invoke('license:status'),
  whisperStatus: () => ipcRenderer.invoke('whisper:status'),
  whisperEnsure: () => ipcRenderer.invoke('whisper:ensure'),
  whisperTranscribe: (input) => ipcRenderer.invoke('whisper:transcribe', input),
  onWhisperProgress: (callback) => {
    const listener = (_event: unknown, progress: WhisperProgress) => callback(progress)
    ipcRenderer.on('whisper:progress', listener)
    return () => ipcRenderer.removeListener('whisper:progress', listener)
  },
  appVersion: () => ipcRenderer.invoke('app:version'),
  updateGet: () => ipcRenderer.invoke('update:get'),
  updateDownload: () => ipcRenderer.invoke('update:download'),
  updateInstall: () => ipcRenderer.invoke('update:install'),
  storeRecovery: () => ipcRenderer.invoke('store:recovery'),
  logError: (input) => ipcRenderer.invoke('log:error', input),
  onUpdateAvailable: (callback) => {
    const listener = (_event: unknown, info: UpdateInfo) => callback(info)
    ipcRenderer.on('update:available', listener)
    return () => ipcRenderer.removeListener('update:available', listener)
  },
  textCurrentFile: () => ipcRenderer.invoke('text:currentFile'),
  textPickFile: () => ipcRenderer.invoke('text:pickFile'),
  textClearFile: () => ipcRenderer.invoke('text:clearFile'),
}

contextBridge.exposeInMainWorld('electronAPI', api)
