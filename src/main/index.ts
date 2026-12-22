import fs from 'node:fs'
import path from 'node:path'
import { pathToFileURL } from 'node:url'
import { app, BrowserWindow, Menu, net, protocol, screen } from 'electron'
import { ensureMediaDir, mediaDir } from './media'
import { registerIpc } from './ipc'
import { checkForUpdate } from './updates'
import { startServer, stopServer } from './server'
import { getControlWindow, getStore, initRuntime } from './runtime'
import { initLog, installProcessErrorHandlers, logError } from './log'
import { createSplashWindow, destroyOutputWindow, destroyScreenWindows, initWindows, notifyScreensChanged, refreshScreens } from './windows'

const isDev = process.env.CPS_DEV === '1'

// Instancia única: abrir ChurchMedia dos veces crearía dos salidas y dos
// procesos escribiendo los mismos datos. La segunda instancia enfoca la
// cabina existente y se cierra.
const gotSingleInstanceLock = app.requestSingleInstanceLock()
if (!gotSingleInstanceLock) {
  app.quit()
} else {
  app.on('second-instance', () => {
    const control = getControlWindow()
    if (control && !control.isDestroyed()) {
      if (control.isMinimized()) control.restore()
      control.show()
      control.focus()
    }
  })
}

// Los vídeos y audios añadidos al servicio deben reproducirse al proyectarlos.
app.commandLine.appendSwitch('autoplay-policy', 'no-user-gesture-required')

// Esquema propio para servir imágenes/vídeos locales sin relajar webSecurity.
protocol.registerSchemesAsPrivileged([
  {
    scheme: 'media',
    privileges: {
      standard: true,
      secure: true,
      supportFetchAPI: true,
      stream: true,
      bypassCSP: true,
      corsEnabled: true,
    },
  },
])

app.whenReady().then(() => {
  if (!gotSingleInstanceLock) return
  initLog(app.getPath('userData'))
  installProcessErrorHandlers()
  ensureMediaDir()

  // La barra nativa de menús (File/Edit/View…) se sustituye por el menú con
  // iconos de la barra superior. En macOS se conserva el menú de la app.
  if (process.platform !== 'darwin') Menu.setApplicationMenu(null)

  const splash = createSplashWindow()

  protocol.handle('media', async (request) => {
    const parsed = new URL(request.url)
    // Chromium normaliza media:///archivo a media://archivo/ en algunas rutas.
    const name = parsed.host || path.basename(parsed.pathname)
    const file = path.join(mediaDir, name)
    if (!name || !fs.existsSync(file)) return new Response('Not found', { status: 404 })
    return net.fetch(pathToFileURL(file).toString())
  })

  initRuntime(isDev)
  registerIpc()
  initWindows()

  // Aviso de actualización: una sola consulta unos segundos después de
  // arrancar, en silencio si no hay internet. Nunca bloquea el inicio.
  setTimeout(() => void checkForUpdate(), 4000)

  // Si se conecta o desconecta un monitor, recolocar las pantallas auxiliares.
  const onDisplaysChanged = () => {
    refreshScreens()
    notifyScreensChanged()
  }
  screen.on('display-added', onDisplaysChanged)
  screen.on('display-removed', onDisplaysChanged)
  screen.on('display-metrics-changed', onDisplaysChanged)
  const controlWindow = (global as any).__cpsControlWindow ?? null
  const finishSplash = () => {
    setTimeout(() => {
      if (!splash.isDestroyed()) splash.close()
    }, 900)
  }
  const control = BrowserWindow.getAllWindows().find((win) => win.getTitle().includes('Control'))
  if (control) control.webContents.once('did-finish-load', finishSplash)
  else finishSplash()
  if (getStore().get()?.settings.remoteEnabled !== false) {
    startServer().catch((error) => {
      // El servidor web es opcional para el funcionamiento local de la app.
      logError('server:inicio', error)
    })
  }

  app.on('activate', () => {
    if (BrowserWindow.getAllWindows().length === 0) initWindows()
  })
})

// Al salir, cerrar siempre la ventana de salida para no dejar la proyección colgada.
app.on('before-quit', () => {
  destroyOutputWindow()
  destroyScreenWindows()
  void stopServer()
})

app.on('window-all-closed', () => {
  if (process.platform !== 'darwin') app.quit()
})
