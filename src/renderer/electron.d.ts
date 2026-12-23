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

declare global {
  namespace JSX {
    interface IntrinsicElements {
      webview: React.DetailedHTMLProps<React.HTMLAttributes<HTMLElement>, HTMLElement> & {
        src?: string
        allowpopups?: string | boolean
        useragent?: string
        partition?: string
      }
    }
  }

  interface Window {
    electronAPI: {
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
      displayList: () => Promise<
        Array<{ index: number; id: number; label: string; primary: boolean; width: number; height: number }>
      >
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
  }
}

export {}
