import { BrowserWindow, app } from 'electron'
import fs from 'node:fs'
import path from 'node:path'
import { Store } from './store'
import { DEFAULT_APP_DATA } from '../shared/seed'
import { DEFAULT_TIMER } from '../shared/timer'
import { DEFAULT_TEXT_TEMPLATE, formatSlideText } from '../shared/utils'
import { resolveThemes, themeBackgroundId } from '../shared/themes'
import type { AppData, Background, DataRecoveryInfo, LiveState, ScreenConfig, Slide, StageMessage, TimerEndAction } from '../shared/types'

let appStore: Store<AppData> | null = null
let screensStore: Store<ScreenConfig[]> | null = null
let controlWindow: BrowserWindow | null = null
let outputWindow: BrowserWindow | null = null
let devMode = false

/** Relaciona cada ventana con la pantalla auxiliar que proyecta. */
const windowScreenIds = new Map<number, string>()

/** Suscriptores del estado en vivo (usados por el servidor web para el control remoto). */
const liveListeners = new Set<(state: LiveState) => void>()

export function onLiveChange(callback: (state: LiveState) => void): () => void {
  liveListeners.add(callback)
  return () => {
    liveListeners.delete(callback)
  }
}

/** Estado en vivo: ÚNICA fuente de verdad. Se emite a ambas ventanas por IPC. */
let live: LiveState = {
  slide: null,
  background: null,
  textVisible: true,
  blackout: false,
  logoVisible: false,
  logoUrl: null,
  idleLogoEnabled: true,
  dualVersion: false,
  overlayStyle: 'shadow',
  fontSize: 4.6,
  fontFamily: 'Inter, system-ui, sans-serif',
  themes: {
    bible: { ...DEFAULT_APP_DATA.settings.themes.bible },
    lyrics: { ...DEFAULT_APP_DATA.settings.themes.lyrics },
    background: { ...DEFAULT_APP_DATA.settings.themes.background },
  },
  lyricsTransition: 'fade',
  lyricsLineEffect: 'rise',
  lyricsMotion: 'none',
  lyricsTransitionMs: 600,
  lyricsStaggerMs: 90,
  timer: { ...DEFAULT_TIMER },
  updatedAt: Date.now(),
  revision: 0,
}

export function initRuntime(isDev: boolean): void {
  devMode = isDev
  appStore = new Store<AppData>(path.join(app.getPath('userData'), 'cps-data.json'))
  if (!appStore.get()) appStore.set(structuredClone(DEFAULT_APP_DATA))
  // Las pantallas son configuración del equipo, no del paquete del servicio.
  screensStore = new Store<ScreenConfig[]>(path.join(app.getPath('userData'), 'cps-screens.json'))
  if (!Array.isArray(screensStore.get())) screensStore.set([])
}

export function getStore(): Store<AppData> {
  if (!appStore) throw new Error('Store no inicializado')
  return appStore
}

/** Si al arrancar hubo que restaurar datos o preservar un archivo dañado. */
export function getDataRecovery(): DataRecoveryInfo | null {
  return appStore?.recovery ?? null
}

export function getScreens(): ScreenConfig[] {
  return screensStore?.get() ?? []
}

export function setScreens(screens: ScreenConfig[]): ScreenConfig[] {
  const clean: ScreenConfig[] = (Array.isArray(screens) ? screens : []).map((screen): ScreenConfig => ({
    ...screen,
    id: String(screen.id),
    name: String(screen.name || 'Pantalla'),
    displayId: typeof screen.displayId === 'number' ? screen.displayId : null,
    mode:
      screen.mode === 'pinned' || screen.mode === 'black' || screen.mode === 'logo'
        ? screen.mode
        : 'live',
    pin: screen.pin ?? null,
    enabled: Boolean(screen.enabled),
    showText: screen.showText !== false,
    showTimer: screen.showTimer !== false,
    showLogo: screen.showLogo !== false,
  }))
  screensStore?.set(clean)
  return clean
}

export function getScreen(screenId: string): ScreenConfig | null {
  return getScreens().find((screen) => screen.id === screenId) ?? null
}

/**
 * Estado que debe proyectar una ventana. Las pantallas en vivo reciben el
 * programa global; las fijadas reciben su contenido con el mismo estilo,
 * logo y temporizador que la salida principal.
 */
export function getScreenLive(screenId?: string | null): LiveState {
  if (!screenId) return live
  const screen = getScreen(screenId)
  if (!screen) return live

  let state: LiveState = live
  if (screen.mode === 'black') {
    state = { ...live, blackout: true }
  } else if (screen.mode === 'logo') {
    state = { ...live, slide: null, background: null, blackout: false }
  } else if (screen.mode === 'pinned') {
    // En modo fijo sin contenido se muestra la pantalla de espera, no el programa.
    state = screen.pin
      ? { ...live, slide: screen.pin.slide, background: screen.pin.background }
      : { ...live, slide: null, background: null }
  }

  // Opciones de visualización independientes por pantalla.
  if (screen.showText === false) state = { ...state, textVisible: false }
  if (screen.showTimer === false) state = { ...state, timer: { ...state.timer, visible: false } }
  if (screen.showLogo === false) state = { ...state, logoVisible: false, idleLogoEnabled: false }
  return state
}

/** Asocia una ventana con su pantalla para enviarle el estado correcto. */
export function setWindowScreen(win: BrowserWindow, screenId: string | null): void {
  if (win.isDestroyed()) return
  const id = win.webContents.id
  if (screenId) windowScreenIds.set(id, screenId)
  else windowScreenIds.delete(id)
  win.once('closed', () => windowScreenIds.delete(id))
}

export function getWindowScreen(win: BrowserWindow): string | null {
  if (win.isDestroyed()) return null
  return windowScreenIds.get(win.webContents.id) ?? null
}

export function isDevMode(): boolean {
  return devMode
}

export function getLive(): LiveState {
  return live
}

/** Archivo de texto que se mantiene sincronizado para OBS Text (GDI+). */
let textOutputFile: string | null = null

export function getTextOutputFile(): string | null {
  return textOutputFile
}

export function writeTextOutput(): void {
  if (!textOutputFile) return
  try {
    const template = appStore?.get()?.settings.textTemplate || DEFAULT_TEXT_TEMPLATE
    fs.writeFileSync(textOutputFile, formatSlideText(live.slide, template), 'utf8')
  } catch {
    // Si el archivo está bloqueado o se movió, se ignora hasta el siguiente cambio.
  }
}

export function setTextOutputFile(file: string | null): void {
  textOutputFile = file
  writeTextOutput()
}

/* ------------------------------------------------------------------------- */
/* Acción automática al terminar la cuenta regresiva                         */
/* ------------------------------------------------------------------------- */

let timerTimeout: ReturnType<typeof setTimeout> | null = null
let timerToken = 0

function clearTimerCompletion(): void {
  timerToken += 1
  if (timerTimeout) {
    clearTimeout(timerTimeout)
    timerTimeout = null
  }
}

function findServiceSlide(data: AppData | null, slideId?: string): { slide: Slide; background: Background | null } | null {
  if (!data || !slideId) return null
  for (const item of data.service) {
    const slide = item.slides.find((candidate) => candidate.id === slideId)
    if (!slide) continue
    const themes = resolveThemes(data.settings?.themes)
    const backgroundId =
      item.backgroundId ??
      slide.backgroundId ??
      themeBackgroundId(themes, slide) ??
      data.activeBackgroundId ??
      null
    return { slide, background: data.backgrounds.find((bg) => bg.id === backgroundId) ?? null }
  }
  return null
}

/** Construye el estado que se proyectará al terminar la cuenta. */
function timerEndState(action: TimerEndAction): { patch: Partial<LiveState>; applied: boolean } {
  const data = appStore?.get() ?? null
  const base: Partial<LiveState> = { blackout: false, textVisible: true }

  if (action.type === 'image') {
    if (!action.mediaUrl) return { patch: {}, applied: false }
    return {
      applied: true,
      patch: {
        ...base,
        slide: {
          id: `timer-${Date.now()}`,
          kind: 'image',
          title: action.mediaName || 'Imagen',
          caption: '',
          lines: [],
          mediaUrl: action.mediaUrl,
          mediaKind: 'image',
          mediaName: action.mediaName,
        },
      },
    }
  }

  if (action.type === 'text') {
    const lines = (action.text ?? '')
      .split(/\r?\n/)
      .map((line) => line.trim())
      .filter(Boolean)
    if (!lines.length) return { patch: {}, applied: false }
    return {
      applied: true,
      patch: {
        ...base,
        slide: {
          id: `timer-${Date.now()}`,
          kind: 'text',
          title: action.caption || 'Aviso',
          caption: action.caption || '',
          lines,
        },
      },
    }
  }

  if (action.type === 'slide') {
    const found = findServiceSlide(data, action.slideId)
    if (!found) return { patch: {}, applied: false }
    return { applied: true, patch: { ...base, slide: found.slide, background: found.background } }
  }

  if (action.type === 'background') {
    const background = data?.backgrounds.find((bg) => bg.id === action.backgroundId) ?? null
    if (!background) return { patch: {}, applied: false }
    // Diapositiva vacía para que se vea el fondo sin el logo de espera.
    return {
      applied: true,
      patch: {
        ...base,
        background,
        slide: { id: `timer-${Date.now()}`, kind: 'text', title: '', caption: '', lines: [] },
      },
    }
  }

  if (action.type === 'title') {
    const design = data?.titleDesigns?.find((candidate) => candidate.id === action.titleDesignId)
    if (!design) return { patch: {}, applied: false }
    const background = design.backgroundId
      ? data?.backgrounds.find((bg) => bg.id === design.backgroundId) ?? null
      : null
    const slide: Slide = {
      id: `timer-${Date.now()}`,
      kind: 'title',
      title: design.name,
      caption: design.name,
      lines: design.lines.map((line) => line.text).filter((text) => text.trim().length > 0),
      backgroundId: design.backgroundId ?? undefined,
      titleDesign: {
        ...design,
        lines: design.lines.map((line) => ({ ...line })),
      },
    }
    return {
      applied: true,
      patch: {
        ...base,
        ...(design.backgroundId ? { background } : {}),
        slide,
      },
    }
  }

  return { patch: {}, applied: false }
}

function finishTimer(token: number): void {
  if (token !== timerToken) return
  const timer = live.timer
  if (timer.startedAt === null || timer.mode !== 'countdown') return

  const action = appStore?.get()?.settings.timerEnd ?? { type: 'none' }
  const result = timerEndState(action)
  const elapsedMs = timer.durationSec * 1000

  setLive({
    ...result.patch,
    timer: {
      ...timer,
      startedAt: null,
      elapsedMs,
      finished: true,
      // Con una acción configurada el reloj desaparece para dejar ver el contenido.
      visible: result.applied ? false : timer.visible,
    },
  })
}

function scheduleTimerCompletion(): void {
  clearTimerCompletion()
  const timer = live.timer
  if (timer.mode !== 'countdown' || timer.startedAt === null) return
  const elapsed = timer.elapsedMs + Math.max(0, Date.now() - timer.startedAt)
  const remaining = Math.max(0, timer.durationSec * 1000 - elapsed)
  const token = timerToken
  timerTimeout = setTimeout(() => {
    timerTimeout = null
    finishTimer(token)
  }, remaining)
}

export function setLive(patch: Partial<LiveState>): LiveState {
  live = {
    ...live,
    ...patch,
    updatedAt: Date.now(),
    revision: live.revision + 1,
  }
  scheduleTimerCompletion()
  writeTextOutput()
  broadcastLive()
  for (const listener of liveListeners) listener(live)
  return live
}

/* ------------------------------------------------------------------------- */
/* Mensaje privado a la tarima (canal separado: nunca llega a la salida)     */
/* ------------------------------------------------------------------------- */

let stageMessage: StageMessage = { text: '', visible: false, updatedAt: 0 }
const stageMessageListeners = new Set<(message: StageMessage) => void>()

export function onStageMessageChange(callback: (message: StageMessage) => void): () => void {
  stageMessageListeners.add(callback)
  return () => {
    stageMessageListeners.delete(callback)
  }
}

export function getStageMessage(): StageMessage {
  return stageMessage
}

/** Texto saneado: una o dos líneas cortas, sin control. Vacío = ocultar. */
export function setStageMessage(input: Partial<StageMessage>): StageMessage {
  const text = typeof input.text === 'string'
    ? input.text.replace(/[\u0000-\u001f\u007f]/g, ' ').replace(/\s+/g, ' ').trim().slice(0, 280)
    : stageMessage.text
  stageMessage = {
    text,
    visible: Boolean(input.visible) && text.length > 0,
    updatedAt: Date.now(),
  }
  broadcastStageMessage()
  for (const listener of stageMessageListeners) listener(stageMessage)
  return stageMessage
}

/**
 * Solo cabina y escenario reciben el mensaje por IPC. Las ventanas de
 * salida/superposición ni siquiera lo reciben, así no puede filtrarse a
 * la congregación ni a la transmisión.
 */
export function broadcastStageMessage(): void {
  for (const win of BrowserWindow.getAllWindows()) {
    if (win.isDestroyed() || win.webContents.isDestroyed()) continue
    const url = win.webContents.getURL()
    if (url.includes('window=output') || url.includes('window=overlay')) continue
    win.webContents.send('stageMessage:changed', stageMessage)
  }
}

export function broadcastLive(): void {
  for (const win of BrowserWindow.getAllWindows()) {
    if (!win.isDestroyed() && !win.webContents.isDestroyed()) {
      const screenId = windowScreenIds.get(win.webContents.id) ?? null
      win.webContents.send('live:changed', getScreenLive(screenId))
    }
  }
}

export function setControlWindow(win: BrowserWindow | null): void {
  controlWindow = win
}

export function getControlWindow(): BrowserWindow | null {
  return controlWindow
}

export function setOutputWindow(win: BrowserWindow | null): void {
  outputWindow = win
}

export function getOutputWindow(): BrowserWindow | null {
  return outputWindow && !outputWindow.isDestroyed() ? outputWindow : null
}
