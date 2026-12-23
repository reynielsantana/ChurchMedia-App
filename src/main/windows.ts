import fs from 'node:fs'
import path from 'node:path'
import { pathToFileURL } from 'node:url'
import { app, BrowserWindow, screen } from 'electron'
import type { ScreenConfig, ScreensInfo, WindowKind } from '../shared/types'
import {
  broadcastLive,
  broadcastStageMessage,
  getControlWindow,
  getOutputWindow,
  getScreens,
  getStore,
  isDevMode,
  setControlWindow,
  setOutputWindow,
  setScreens,
  setWindowScreen,
} from './runtime'

function pageUrl(kind: WindowKind): string {
  if (isDevMode()) return `http://127.0.0.1:5173/?window=${kind}`
  const file = pathToFileURL(path.join(__dirname, '../../dist/index.html')).toString()
  return `${file}?window=${kind}`
}

const webPreferences = {
  preload: path.join(__dirname, '../preload/index.js'),
  contextIsolation: true,
  nodeIntegration: false,
  sandbox: false,
}

/** La ventana de control permite el panel de búsqueda web integrado (<webview>). */
const controlWebPreferences = { ...webPreferences, webviewTag: true }

/** Ventanas de las pantallas auxiliares, indexadas por id de pantalla. */
const screenWindows = new Map<string, BrowserWindow>()
/** Último monitor aplicado a cada ventana (para no recolocar en cada guardado). */
const screenDisplays = new Map<string, number | null>()

export function createControlWindow(): BrowserWindow {
  const existing = getControlWindow()
  if (existing && !existing.isDestroyed()) {
    existing.focus()
    return existing
  }

  const area = screen.getPrimaryDisplay().workAreaSize
  const width = Math.min(1520, area.width)
  const height = Math.min(940, area.height)
  const win = new BrowserWindow({
    width,
    height,
    minWidth: Math.min(1024, area.width),
    minHeight: Math.min(700, area.height),
    title: 'ChurchMedia — Control',
    backgroundColor: '#0b0f14',
    show: true,
    webPreferences: controlWebPreferences,
  })

  win.loadURL(pageUrl('control'))
  win.webContents.on('did-finish-load', broadcastLive)
  win.on('closed', () => {
    setControlWindow(null)
    // La salida no debe quedar proyectando cuando se cierra el control.
    destroyOutputWindow()
    destroyScreenWindows()
    closeAlphaWindow()
    if (process.platform !== 'darwin') app.quit()
  })
  setControlWindow(win)
  return win
}

export function destroyOutputWindow(): void {
  const win = getOutputWindow()
  if (win) {
    win.removeAllListeners('closed')
    win.destroy()
  }
  setOutputWindow(null)
}

/** Monitor asignado a una pantalla; null si no existe (desconectado). */
function displayForScreen(config: ScreenConfig) {
  if (config.displayId === null) return null
  return screen.getAllDisplays().find((display) => display.id === config.displayId) ?? null
}

function positionScreenWindow(win: BrowserWindow, config: ScreenConfig): void {
  const display = displayForScreen(config)
  if (!display) {
    win.setFullScreen(false)
    win.setSize(960, 540)
    win.center()
    return
  }
  win.setFullScreen(false)
  win.setBounds(display.workArea)
  win.setFullScreen(true)
  win.show()
}

/** Crea (o reutiliza) la ventana de una pantalla auxiliar. */
export function createScreenWindow(config: ScreenConfig): BrowserWindow {
  const existing = screenWindows.get(config.id)
  if (existing && !existing.isDestroyed()) return existing

  const transparent = getStore().get()?.settings.transparentOutput ?? false
  const display = displayForScreen(config)

  const win = new BrowserWindow({
    width: display ? display.workArea.width : 960,
    height: display ? display.workArea.height : 540,
    x: display ? display.workArea.x : undefined,
    y: display ? display.workArea.y : undefined,
    frame: false,
    resizable: true,
    transparent,
    backgroundColor: transparent ? '#00000000' : '#000000',
    title: `ChurchMedia — ${config.name}`,
    skipTaskbar: true,
    webPreferences,
  })

  if (display) win.setFullScreen(true)

  win.loadURL(`${pageUrl('output')}&screen=${encodeURIComponent(config.id)}`)
  setWindowScreen(win, config.id)
  win.webContents.on('did-finish-load', broadcastLive)
  win.on('closed', () => {
    screenWindows.delete(config.id)
    screenDisplays.delete(config.id)
    // Si el operador cierra la ventana (Alt+F4), la UI debe reflejarlo.
    const current = getScreens()
    const target = current.find((candidate) => candidate.id === config.id)
    if (target?.enabled) {
      setScreens(current.map((candidate) => (candidate.id === config.id ? { ...candidate, enabled: false } : candidate)))
      notifyScreensChanged()
    }
  })
  screenWindows.set(config.id, win)
  screenDisplays.set(config.id, config.displayId)
  return win
}

export function destroyScreenWindows(): void {
  for (const win of screenWindows.values()) {
    if (win.isDestroyed()) continue
    setWindowScreen(win, null)
    win.removeAllListeners('closed')
    win.destroy()
  }
  screenWindows.clear()
  screenDisplays.clear()
}

/**
 * Abre/cierra y coloca las ventanas auxiliares según la configuración actual.
 * Es idempotente: se puede llamar tras cada cambio de la UI.
 */
export function applyScreens(): void {
  const screens = getScreens()
  const enabled = new Set(screens.filter((config) => config.enabled).map((config) => config.id))

  for (const [id, win] of screenWindows) {
    if (win.isDestroyed() || !enabled.has(id)) {
      screenWindows.delete(id)
      screenDisplays.delete(id)
      if (!win.isDestroyed()) {
        setWindowScreen(win, null)
        win.removeAllListeners('closed')
        win.destroy()
      }
    }
  }

  for (const config of screens) {
    if (!config.enabled) continue
    const existing = screenWindows.get(config.id)
    if (!existing || existing.isDestroyed()) {
      createScreenWindow(config)
      continue
    }
    existing.setTitle(`ChurchMedia — ${config.name}`)
    if (screenDisplays.get(config.id) !== config.displayId) {
      positionScreenWindow(existing, config)
      screenDisplays.set(config.id, config.displayId)
    }
  }
}

/** Vuelve a colocar todas las ventanas (monitor añadido/retirado, cambios de resolución). */
export function refreshScreens(): void {
  screenDisplays.clear()
  applyScreens()
}

export function screensInfo(): ScreensInfo {
  const primaryId = screen.getPrimaryDisplay().id
  const output = getOutputWindow()
  const mainDisplayId = output ? screen.getDisplayMatching(output.getBounds()).id : null
  return {
    screens: getScreens(),
    displays: screen.getAllDisplays().map((display, index) => ({
      index,
      id: display.id,
      label: display.label || `Pantalla ${index + 1}`,
      primary: display.id === primaryId,
      width: display.workArea.width,
      height: display.workArea.height,
    })),
    open: [...screenWindows.entries()]
      .filter(([, win]) => !win.isDestroyed())
      .map(([id]) => id),
    mainDisplayId,
  }
}

/** Avisa a la ventana de control de cambios hechos desde el proceso principal. */
export function notifyScreensChanged(): void {
  const control = getControlWindow()
  if (control && !control.isDestroyed() && !control.webContents.isDestroyed()) {
    control.webContents.send('screens:changed', screensInfo())
  }
}

export function createOutputWindow(): BrowserWindow {
  const displays = screen.getAllDisplays()
  const secondary = displays.length > 1 ? displays[1] : null
  const transparent = getStore().get()?.settings.transparentOutput ?? false

  const win = new BrowserWindow({
    width: secondary ? secondary.workArea.width : 1280,
    height: secondary ? secondary.workArea.height : 720,
    x: secondary ? secondary.workArea.x : undefined,
    y: secondary ? secondary.workArea.y : undefined,
    frame: false,
    resizable: true,
    transparent,
    backgroundColor: transparent ? '#00000000' : '#000000',
    title: 'ChurchMedia — Salida en vivo',
    skipTaskbar: true,
    webPreferences,
  })

  if (secondary) {
    win.setFullScreen(true)
  } else if (!transparent) {
    win.center()
  }

  win.loadURL(pageUrl('output'))
  win.webContents.on('did-finish-load', broadcastLive)
  win.on('closed', () => setOutputWindow(null))
  setOutputWindow(win)
  return win
}

export function recreateOutputWindow(): void {
  const old = getOutputWindow()
  if (old) old.destroy()
  createOutputWindow()
  // Las pantallas auxiliares también deben recrearse (transparencia, etc.).
  for (const config of getScreens()) {
    if (!config.enabled) continue
    const win = screenWindows.get(config.id)
    if (win && !win.isDestroyed()) {
      setWindowScreen(win, null)
      win.removeAllListeners('closed')
      win.destroy()
    }
    screenWindows.delete(config.id)
    screenDisplays.delete(config.id)
    createScreenWindow(config)
  }
}

export function createSplashWindow(): BrowserWindow {
  const splashPath = path.join(__dirname, '../../dist/splash.html')
  const win = new BrowserWindow({
    width: 420,
    height: 320,
    frame: false,
    transparent: true,
    alwaysOnTop: true,
    resizable: false,
    skipTaskbar: true,
    show: true,
    webPreferences: { contextIsolation: true, nodeIntegration: false, sandbox: true },
  })
  if (fs.existsSync(splashPath)) {
    win.loadFile(splashPath, { query: { version: app.getVersion() } })
  } else {
    win.loadURL('data:text/html;charset=utf-8,' + encodeURIComponent('<h1 style="color:white;font-family:sans-serif;text-align:center;margin-top:40vh">ChurchMedia</h1>'))
  }
  return win
}

export function createStageWindow(): BrowserWindow {
  const existing = BrowserWindow.getAllWindows().find((win) => win.getTitle().includes('Escenario'))
  if (existing && !existing.isDestroyed()) {
    existing.focus()
    return existing
  }

  const win = new BrowserWindow({
    width: 1280,
    height: 800,
    minWidth: 900,
    minHeight: 600,
    title: 'ChurchMedia — Escenario',
    backgroundColor: '#050816',
    show: true,
    webPreferences,
  })
  win.loadURL(pageUrl('stage'))
  win.webContents.on('did-finish-load', () => {
    broadcastLive()
    broadcastStageMessage()
  })
  win.on('closed', () => {})
  return win
}

/**
 * Ventana de salida transparente (alpha) para OBS/vMix.
 *
 * Muestra SOLO la letra/logo sobre fondo transparente (vista overlay), en una
 * ventana 1920×1080 con título propio para capturarla en OBS con
 * «Captura de ventana» (Windows Graphics Capture + Permitir transparencia)
 * o convertirla a NDI con NDI Scan Converter. La vía recomendada sigue
 * siendo la fuente Navegador con la URL /overlay (alpha real sin ventana).
 *
 * NDI nativo: no se incluye hoy. La librería mantenida
 * (@stagetimerio/grandiose) es un addon C++ que exige recompilar contra
 * Electron, desempaquetar de asar y binarios por arquitectura, lo que rompe
 * el .dmg universal de Mac y añade el SDK de NDI al instalador. Cuando se
 * haga, el emisor se enchufa aquí: capturar fotogramas de esta ventana
 * (webContents 'paint' en offscreen o capturePage) en BGRA y enviarlos con
 * grandiose.send(); la vista alpha ya es exactamente el fotograma a enviar.
 */
let alphaWindow: BrowserWindow | null = null

export function createAlphaWindow(style: 'lower' | 'full' = 'lower'): BrowserWindow {
  if (alphaWindow && !alphaWindow.isDestroyed()) {
    alphaWindow.loadURL(`${pageUrl('overlay')}&style=${style}&box=0`)
    alphaWindow.show()
    alphaWindow.focus()
    return alphaWindow
  }
  const win = new BrowserWindow({
    width: 1920,
    height: 1080,
    frame: false,
    resizable: true,
    transparent: true,
    backgroundColor: '#00000000',
    hasShadow: false,
    title: 'ChurchMedia — Salida transparente (OBS/vMix)',
    webPreferences,
  })
  win.loadURL(`${pageUrl('overlay')}&style=${style}&box=0`)
  win.webContents.on('did-finish-load', broadcastLive)
  win.on('closed', () => {
    if (alphaWindow === win) alphaWindow = null
  })
  alphaWindow = win
  return win
}

export function closeAlphaWindow(): boolean {
  if (!alphaWindow || alphaWindow.isDestroyed()) {
    alphaWindow = null
    return false
  }
  alphaWindow.close()
  alphaWindow = null
  return true
}

export function isAlphaWindowOpen(): boolean {
  return Boolean(alphaWindow && !alphaWindow.isDestroyed())
}

export function moveOutputToSecondary(): boolean {
  const displays = screen.getAllDisplays()
  if (displays.length < 2) return false
  const target = displays[1]
  const win = getOutputWindow()
  if (!win) return false
  win.setFullScreen(false)
  win.setBounds(target.workArea)
  win.setFullScreen(true)
  win.show()
  return true
}

export function initWindows(): void {
  createControlWindow()
  createOutputWindow()
  applyScreens()
}
