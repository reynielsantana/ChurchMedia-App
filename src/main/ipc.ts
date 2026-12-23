import fs from 'node:fs'
import path from 'node:path'
import { app, BrowserWindow, dialog, ipcMain, screen, shell } from 'electron'
import type { IpcMainInvokeEvent, OpenDialogOptions, SaveDialogOptions } from 'electron'
import type { AppData, AsioInfo, Background, BibleModule, LiveState, MultitrackCue, PickedMedia, PresentationImport, ScreenConfig, StageMessage } from '../shared/types'
import {
  broadcastLive,
  getControlWindow,
  getDataRecovery,
  getLive,
  getOutputWindow,
  getScreenLive,
  getScreens,
  getStageMessage,
  getStore,
  getTextOutputFile,
  setLive,
  setScreens,
  setStageMessage,
  setTextOutputFile,
  writeTextOutput,
} from './runtime'
import { copyToMedia, dataUrlToMedia, fileToDataUrl, mediaPathFromUrl, writeMediaData } from './media'
import { parsePptxBuffer } from '../shared/pptx'
import { applyScreens, closeAlphaWindow, createAlphaWindow, createStageWindow, isAlphaWindowOpen, moveOutputToSecondary, notifyScreensChanged, recreateOutputWindow, refreshScreens, screensInfo } from './windows'
import { loadBibleCatalog, loadBundledBible, loadBundledBibleById } from './bible'
import { remoteInfo, startServer, stopServer } from './server'
import { downloadUpdate, getPendingUpdate, installUpdate } from './updates'
import { verifyLicenseCode } from './license'
import { ensureWhisper, transcribeWav, whisperStatus } from './whisper'
import { logError } from './log'

type MediaKind = 'image' | 'video' | 'audio' | 'any'

const FILTERS = {
  image: [{ name: 'Imágenes', extensions: ['jpg', 'jpeg', 'jfif', 'png', 'webp', 'gif', 'svg', 'bmp', 'avif', 'ico'] }],
  video: [{ name: 'Vídeos', extensions: ['mp4', 'webm', 'mov'] }],
  audio: [{ name: 'Audios', extensions: ['mp3', 'wav', 'm4a', 'aac', 'ogg'] }],
  any: [
    { name: 'Imágenes, vídeos y audios', extensions: ['jpg', 'jpeg', 'jfif', 'png', 'webp', 'gif', 'svg', 'bmp', 'avif', 'ico', 'mp4', 'webm', 'mov', 'mp3', 'wav', 'm4a', 'aac', 'ogg'] },
  ],
}

/**
 * Ventana a la que se anclan los diálogos nativos. Sin ventana dueña, Windows
 * puede abrir el selector detrás de la salida en vivo o en otro monitor y la
 * interfaz parece quedarse cargando.
 */
function dialogOwner(event?: IpcMainInvokeEvent): BrowserWindow | undefined {
  const sender = event ? BrowserWindow.fromWebContents(event.sender) : null
  if (sender && !sender.isDestroyed()) return sender
  const focused = BrowserWindow.getFocusedWindow()
  if (focused && !focused.isDestroyed()) return focused
  const control = getControlWindow()
  return control && !control.isDestroyed() ? control : undefined
}

function showOpenDialog(event: IpcMainInvokeEvent, options: OpenDialogOptions) {
  const owner = dialogOwner(event)
  return owner ? dialog.showOpenDialog(owner, options) : dialog.showOpenDialog(options)
}

function showSaveDialog(event: IpcMainInvokeEvent, options: SaveDialogOptions) {
  const owner = dialogOwner(event)
  return owner ? dialog.showSaveDialog(owner, options) : dialog.showSaveDialog(options)
}

/** Convierte URLs media:/// a data URLs para que el paquete sea portátil. */
function toPortable(value: string | null | undefined): string | null | undefined {
  if (!value) return value
  if (!value.startsWith('media:///')) return value
  return fileToDataUrl(mediaPathFromUrl(value)) ?? value
}

function fromPortable(value: string | null | undefined): string | null | undefined {
  if (!value) return value
  if (!value.startsWith('data:')) return value
  return dataUrlToMedia(value) ?? null
}

async function pickMedia(kind: MediaKind, event: IpcMainInvokeEvent) {
  const result = await showOpenDialog(event, {
    title: kind === 'video' ? 'Seleccionar vídeo' : kind === 'audio' ? 'Seleccionar audio' : 'Seleccionar imagen',
    properties: ['openFile'],
    filters: FILTERS[kind] ?? FILTERS.any,
  })
  if (result.canceled || !result.filePaths.length) return null
  const source = result.filePaths[0]
  return copyToMedia(source, source.split(/[\\/]/).pop() ?? 'media')
}

async function pickMediaMany(kind: MediaKind, event: IpcMainInvokeEvent): Promise<PickedMedia[] | null> {
  const result = await showOpenDialog(event, {
    title: 'Seleccionar archivos para la lista de reproducción',
    properties: ['openFile', 'multiSelections'],
    filters: FILTERS[kind] ?? FILTERS.any,
  })
  if (result.canceled || !result.filePaths.length) return null
  return result.filePaths.map((source) => copyToMedia(source, source.split(/[\\\\/]/).pop() ?? 'media'))
}

async function pickPresentation(event: IpcMainInvokeEvent): Promise<PresentationImport | null> {
  const result = await showOpenDialog(event, {
    title: 'Seleccionar presentación de PowerPoint',
    properties: ['openFile'],
    filters: [{ name: 'PowerPoint', extensions: ['pptx'] }],
  })
  if (result.canceled || !result.filePaths.length) return null
  const file = result.filePaths[0]
  const name = file.split(/[\\/]/).pop() ?? 'presentacion.pptx'
  const buffer = fs.readFileSync(file)
  const arrayBuffer = buffer.buffer.slice(buffer.byteOffset, buffer.byteOffset + buffer.byteLength) as ArrayBuffer
  const parsed = await parsePptxBuffer(arrayBuffer, name)
  return {
    name: name.replace(/\.[^.]+$/, ''),
    slides: parsed.slides.map((slide) => ({
      title: slide.title,
      lines: slide.lines,
      images: slide.images.map((image) => writeMediaData(image.name, image.data)),
      layout: slide.layout,
    })),
  }
}

async function exportPackage(event: IpcMainInvokeEvent): Promise<void> {
  const data = structuredClone(getStore().get()) as AppData
  const portable: AppData = {
    ...data,
    logoPath: toPortable(data.logoPath) ?? null,
    backgrounds: data.backgrounds.map((bg: Background) => ({
      ...bg,
      value: toPortable(bg.value) ?? bg.value,
      thumb: toPortable(bg.thumb) ?? undefined,
    })),
    service: data.service.map((item) => ({
      ...item,
      slides: item.slides.map((slide) => ({
        ...slide,
        mediaUrl: toPortable(slide.mediaUrl) ?? slide.mediaUrl,
        mediaUrls: slide.mediaUrls?.map((url) => toPortable(url) ?? url),
      })),
    })),
    settings: {
      ...data.settings,
      timerEnd: {
        ...(data.settings.timerEnd ?? { type: 'none' }),
        mediaUrl: toPortable(data.settings.timerEnd?.mediaUrl) ?? undefined,
      },
    },
  }
  const result = await showSaveDialog(event, {
    title: 'Exportar paquete de servicio',
    defaultPath: 'cps-paquete.json',
    filters: [{ name: 'Paquete ChurchMedia', extensions: ['json'] }],
  })
  if (result.canceled || !result.filePath) return
  fs.writeFileSync(result.filePath, JSON.stringify(portable, null, 2), 'utf8')
}

async function importPackage(event: IpcMainInvokeEvent): Promise<AppData | null> {
  const result = await showOpenDialog(event, {
    title: 'Importar paquete de servicio',
    properties: ['openFile'],
    filters: [{ name: 'Paquete ChurchMedia', extensions: ['json'] }],
  })
  if (result.canceled || !result.filePaths.length) return null

  const parsed = JSON.parse(fs.readFileSync(result.filePaths[0], 'utf8')) as AppData
  if (!parsed || !Array.isArray(parsed.backgrounds) || !Array.isArray(parsed.service)) {
    throw new Error('El archivo no es un paquete válido de Church Projection Studio')
  }

  const restored: AppData = {
    ...parsed,
    logoPath: fromPortable(parsed.logoPath) ?? null,
    backgrounds: parsed.backgrounds.map((bg) => ({
      ...bg,
      value: fromPortable(bg.value) ?? bg.value,
      thumb: fromPortable(bg.thumb) ?? undefined,
    })),
    service: parsed.service.map((item) => ({
      ...item,
      slides: item.slides.map((slide) => ({
        ...slide,
        mediaUrl: fromPortable(slide.mediaUrl) ?? slide.mediaUrl,
        mediaUrls: slide.mediaUrls?.map((url) => fromPortable(url) ?? url),
      })),
    })),
    titleDesigns: parsed.titleDesigns ?? [],
    settings: {
      ...parsed.settings,
      timerEnd: {
        ...(parsed.settings?.timerEnd ?? { type: 'none' }),
        mediaUrl: fromPortable(parsed.settings?.timerEnd?.mediaUrl) ?? undefined,
      },
    },
  }
  getStore().set(restored)
  setLive({ slide: null, background: null, blackout: false, textVisible: true })
  return restored
}

/** Busca ASIO4ALL en las rutas habituales de instalación. */
function detectAsio(): AsioInfo {
  const roots = [process.env.ProgramFiles, process.env['ProgramFiles(x86)']].filter(
    (value): value is string => Boolean(value),
  )
  for (const root of roots) {
    const dir = path.join(root, 'ASIO4ALL v2')
    const dllPath = path.join(dir, 'asio4all64.dll')
    if (!fs.existsSync(dllPath)) continue
    const panelPath = path.join(dir, 'a4apanel.exe')
    return {
      installed: true,
      description: 'ASIO4ALL v2',
      dllPath,
      panelPath: fs.existsSync(panelPath) ? panelPath : undefined,
    }
  }
  return { installed: false }
}

export function registerIpc(): void {
  ipcMain.handle('live:get', (_event, screenId?: string) => getScreenLive(screenId))
  ipcMain.handle('live:set', (_event, patch: Partial<LiveState>) => {
    setLive(patch)
    return getLive()
  })

  ipcMain.handle('store:get', () => getStore().get())
  ipcMain.handle('store:set', (_event, data: AppData) => {
    getStore().set(data)
    writeTextOutput()
  })

  ipcMain.handle('text:currentFile', () => getTextOutputFile())
  ipcMain.handle('text:pickFile', async (event) => {
    const result = await showSaveDialog(event, {
      title: 'Archivo de texto para OBS (Text GDI+)',
      defaultPath: getTextOutputFile() ?? 'churchmedia-texto.txt',
      filters: [{ name: 'Texto', extensions: ['txt'] }],
    })
    if (result.canceled || !result.filePath) return getTextOutputFile()
    setTextOutputFile(result.filePath)
    return result.filePath
  })
  ipcMain.handle('text:clearFile', () => {
    setTextOutputFile(null)
    return null
  })

  ipcMain.handle('media:pick', (event, kind: MediaKind) => pickMedia(kind, event))
  ipcMain.handle('media:pickMany', (event, kind: MediaKind) => pickMediaMany(kind, event))
  ipcMain.handle('presentation:import', (event) => pickPresentation(event))
  // Importación por arrastre: el renderer manda los bytes del archivo soltado.
  ipcMain.handle('media:importBuffer', (_event, name: string, data: ArrayBuffer) => {
    const safe = String(name || 'media.bin').split(/[\\/]/).pop() ?? 'media.bin'
    return { name: safe, url: writeMediaData(safe, data), size: data.byteLength }
  })

  ipcMain.handle('bible:catalog', () => loadBibleCatalog())
  ipcMain.handle('bible:bundled', () => loadBundledBible())
  ipcMain.handle('bible:bundledById', (_event, id: string) => loadBundledBibleById(id))

  ipcMain.handle('bible:pick', async (event) => {
    const result = await showOpenDialog(event, {
      properties: ['openFile'],
      filters: [{ name: 'Módulo bíblico completo', extensions: ['json'] }],
    })
    if (result.canceled || !result.filePaths.length) return null
    const raw = JSON.parse(fs.readFileSync(result.filePaths[0], 'utf8')) as BibleModule
    if (!raw || typeof raw.id !== 'string' || !raw.verses || typeof raw.verses !== 'object') return null
    return raw
  })

  ipcMain.handle('display:list', () => {
    const primaryId = screen.getPrimaryDisplay().id
    return screen.getAllDisplays().map((d, index) => ({
      index,
      id: d.id,
      label: d.label || `Pantalla ${index + 1}`,
      primary: d.id === primaryId,
      width: d.workArea.width,
      height: d.workArea.height,
    }))
  })

  const moveToDisplay = (win: BrowserWindow | null, index: number) => {
    const displays = screen.getAllDisplays()
    const target = displays[index] ?? displays[0]
    if (!win || !target) return false
    win.setFullScreen(false)
    win.setBounds(target.workArea)
    win.setFullScreen(true)
    win.show()
    win.focus()
    return true
  }

  ipcMain.handle('display:moveOutput', (_event, index: number) => {
    const moved = moveToDisplay(getOutputWindow(), Number(index))
    notifyScreensChanged()
    return moved
  })
  ipcMain.handle('display:moveStage', (_event, index: number) => moveToDisplay(BrowserWindow.getAllWindows().find((w) => w.getTitle().includes('Escenario')) ?? null, Number(index)))

  ipcMain.handle('screens:list', () => screensInfo())
  ipcMain.handle('screens:save', (_event, screens: ScreenConfig[]) => {
    setScreens(screens)
    applyScreens()
    broadcastLive()
    return screensInfo()
  })
  ipcMain.handle('screens:open', (_event, id: string) => {
    setScreens(getScreens().map((screen) => (screen.id === id ? { ...screen, enabled: true } : screen)))
    applyScreens()
    broadcastLive()
    return screensInfo()
  })
  ipcMain.handle('screens:close', (_event, id: string) => {
    setScreens(getScreens().map((screen) => (screen.id === id ? { ...screen, enabled: false } : screen)))
    applyScreens()
    return screensInfo()
  })
  ipcMain.handle('screens:move', (_event, id: string, displayId: number | null) => {
    setScreens(getScreens().map((screen) => (screen.id === id ? { ...screen, displayId } : screen)))
    applyScreens()
    return screensInfo()
  })
  ipcMain.handle('screens:refresh', () => {
    refreshScreens()
    return screensInfo()
  })

  ipcMain.handle('output:fullscreen', (_event, value: boolean) => {
    getOutputWindow()?.setFullScreen(Boolean(value))
  })
  ipcMain.handle('output:toSecondary', () => {
    const moved = moveOutputToSecondary()
    notifyScreensChanged()
    return moved
  })
  ipcMain.handle('output:show', () => {
    const win = getOutputWindow()
    if (win) {
      win.show()
      win.focus()
    }
  })
  ipcMain.handle('output:hide', () => getOutputWindow()?.hide())
  ipcMain.handle('stage:show', () => {
    const win = createStageWindow()
    win.show()
    win.focus()
    return true
  })
  // Mensaje privado a la tarima (canal separado de la salida).
  ipcMain.handle('stageMessage:get', () => getStageMessage())
  ipcMain.handle('stageMessage:set', (_event, input: Partial<StageMessage>) => setStageMessage(input ?? {}))

  // Ventana transparente (alpha) para OBS/vMix.
  ipcMain.handle('alpha:show', (_event, style?: string) => {
    createAlphaWindow(style === 'full' ? 'full' : 'lower')
    return true
  })
  ipcMain.handle('alpha:close', () => closeAlphaWindow())
  ipcMain.handle('alpha:open', () => isAlphaWindowOpen())

  ipcMain.handle('output:transparent', (_event, value: boolean) => {
    const data = getStore().get()
    if (!data) return
    data.settings.transparentOutput = Boolean(value)
    getStore().set(data)
    recreateOutputWindow()
    setTimeout(broadcastLive, 150)
  })

  ipcMain.handle('app:export', (event) => exportPackage(event))
  ipcMain.handle('app:import', (event) => importPackage(event))

  ipcMain.handle('remote:info', () => remoteInfo(getStore().get()?.settings.remoteEnabled !== false))
  ipcMain.handle('remote:setEnabled', async (_event, value: boolean) => {
    const enabled = Boolean(value)
    const data = getStore().get()
    if (data) {
      data.settings.remoteEnabled = enabled
      getStore().set(data)
    }
    if (enabled) {
      try {
        await startServer()
      } catch (error) {
        console.error('[CPS] No se pudo iniciar el servidor web:', String(error))
      }
    } else {
      await stopServer()
    }
    return remoteInfo(enabled)
  })

  ipcMain.handle('app:version', () => app.getVersion())
  ipcMain.handle('update:get', async () => getPendingUpdate())
  ipcMain.handle('update:download', async () => downloadUpdate())
  ipcMain.handle('update:install', async () => installUpdate())

  // Activación de «Detectar letras»: verificación offline del código firmado.
  ipcMain.handle('license:verify', async (_event, code: string) =>
    verifyLicenseCode(typeof code === 'string' ? code.slice(0, 4000) : ''),
  )

  ipcMain.handle('license:status', async () => {
    const code = getStore().get()?.settings.licenseDetectarLetras || ''
    if (!code) return { ok: false }
    return verifyLicenseCode(code)
  })

  // Motor de voz local (funciones inteligentes): descarga única + transcripción.
  ipcMain.handle('whisper:status', async () => whisperStatus())
  ipcMain.handle('whisper:ensure', async (event) =>
    ensureWhisper((progress) => {
      if (!event.sender.isDestroyed()) event.sender.send('whisper:progress', progress)
    }),
  )
  ipcMain.handle(
    'whisper:transcribe',
    async (_event, input: { wav?: ArrayBuffer; prompt?: string; wordTimes?: boolean }) => {
      try {
        if (!input?.wav || input.wav.byteLength === 0) {
          return { ok: false, words: [], error: 'No llegó audio para analizar.' }
        }
        if (input.wav.byteLength > 200 * 1024 * 1024) {
          return { ok: false, words: [], error: 'El audio es demasiado largo para analizarlo de una vez.' }
        }
        const words = await transcribeWav(Buffer.from(input.wav), { prompt: input.prompt, wordTimes: input.wordTimes })
        return { ok: true, words }
      } catch (error) {
        return { ok: false, words: [], error: error instanceof Error ? error.message : 'No se pudo analizar el audio.' }
      }
    },
  )

  ipcMain.handle('store:recovery', async () => getDataRecovery())

  ipcMain.handle('log:error', async (_event, input: { source?: string; message?: string; stack?: string }) => {
    const source = typeof input?.source === 'string' ? input.source.slice(0, 80) : 'renderer'
    const message = typeof input?.message === 'string' ? input.message.slice(0, 2000) : 'error sin mensaje'
    const stack = typeof input?.stack === 'string' ? input.stack.slice(0, 8000) : ''
    logError(source, stack ? `${message}\n${stack}` : message)
    return true
  })

  ipcMain.handle('shell:openExternal', async (_event, url: string) => {
    // Solo enlaces web: nada de file:// ni protocolos de otras aplicaciones.
    try {
      const parsed = new URL(url)
      if (parsed.protocol !== 'https:' && parsed.protocol !== 'http:') return false
    } catch {
      return false
    }
    await shell.openExternal(url)
    return true
  })

  const normalizeRemoteBase = (url: string): string => {
    const trimmed = url.trim().replace(/\/+$/, '')
    const withProtocol = /^https?:\/\//i.test(trimmed) ? trimmed : `http://${trimmed}`
    return withProtocol
  }

  ipcMain.handle('multitrack:syncTest', async (_event, input: { url?: string; token?: string }) => {
    const url = normalizeRemoteBase(input?.url ?? '')
    if (!url) return { ok: false, error: 'URL no válida', receive: true, tokenRequired: false }
    const token = input?.token ?? ''
    try {
      const response = await fetch(`${url}/multitrack/status`, {
        method: 'GET',
        headers: token ? { 'X-Multitrack-Token': token, Accept: 'application/json' } : { Accept: 'application/json' },
        signal: AbortSignal.timeout(4000),
      })
      const body = (await response.json().catch(() => null)) as { ok?: boolean; receive?: boolean; tokenRequired?: boolean } | null
      if (!response.ok || !body?.ok) {
        return { ok: false, error: `HTTP ${response.status}`, receive: body?.receive ?? true, tokenRequired: Boolean(body?.tokenRequired) }
      }
      return { ok: true, receive: Boolean(body?.receive), tokenRequired: Boolean(body?.tokenRequired) }
    } catch (error) {
      return { ok: false, error: String(error), receive: true, tokenRequired: Boolean(getStore().get()?.settings.multitrackToken) }
    }
  })

  ipcMain.handle('multitrack:sendCue', async (_event, input: { url?: string; token?: string; cue?: MultitrackCue }) => {
    const url = normalizeRemoteBase(input?.url ?? '')
    const cue = input?.cue
    if (!url || !cue?.text) return { ok: false, error: 'URL o cue inválidos' }
    const token = input?.token ?? ''
    try {
      const response = await fetch(`${url}/multitrack/cue`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Accept: 'application/json',
          ...(token ? { 'X-Multitrack-Token': token } : {}),
        },
        body: JSON.stringify(cue),
        signal: AbortSignal.timeout(4000),
      })
      const body = (await response.json().catch(() => null)) as { ok?: boolean; revision?: number; error?: string } | null
      if (!response.ok || !body?.ok) return { ok: false, error: `HTTP ${response.status}`, revision: 0 }
      return { ok: true, revision: Number(body?.revision ?? 0) }
    } catch (error) {
      return { ok: false, error: String(error) }
    }
  })

  // ASIO4ALL no es un endpoint de Windows (Chromium no puede reproducir por
  // ASIO). Solo se detecta para orientar al operador en el selector de salida.
  ipcMain.handle('asio:info', () => detectAsio())
  ipcMain.handle('asio:openPanel', async () => {
    const info = detectAsio()
    if (!info.panelPath) return false
    const error = await shell.openPath(info.panelPath)
    return error === ''
  })
}
