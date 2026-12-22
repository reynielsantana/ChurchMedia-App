import https from 'node:https'
import { app } from 'electron'
import { autoUpdater } from 'electron-updater'
import type { UpdateInfo } from '../shared/types'
import { getControlWindow } from './runtime'
import { logError } from './log'

// La página publica la última versión en este archivo; se actualiza en cada
// lanzamiento junto con la página y el correo de aviso.
const VERSION_URL = 'https://churchmediard.vercel.app/version.json'
const HOME_URL = 'https://churchmediard.vercel.app'
const TIMEOUT_MS = 5000
const MAX_BYTES = 64 * 1024

let pendingUpdate: UpdateInfo | null = null
let autoUpdaterReady = false

/** Último estado de actualización, por si la cabina monta después del aviso. */
export function getPendingUpdate(): UpdateInfo | null {
  return pendingUpdate
}

function emit(info: UpdateInfo): void {
  pendingUpdate = info
  const control = getControlWindow()
  if (control && !control.isDestroyed() && !control.webContents.isDestroyed()) {
    control.webContents.send('update:available', info)
  }
}

function parseVersion(value: unknown): [number, number, number] | null {
  if (typeof value !== 'string') return null
  const match = /^(\d+)\.(\d+)\.(\d+)$/.exec(value.trim())
  if (!match) return null
  return [Number(match[1]), Number(match[2]), Number(match[3])]
}

function isNewer(remote: [number, number, number], current: [number, number, number]): boolean {
  for (let i = 0; i < 3; i++) {
    if (remote[i] !== current[i]) return remote[i] > current[i]
  }
  return false
}

function fetchVersionJson(): Promise<unknown> {
  return new Promise((resolve, reject) => {
    const request = https.get(VERSION_URL, { timeout: TIMEOUT_MS }, (response) => {
      if (response.statusCode !== 200) {
        response.resume()
        reject(new Error(`HTTP ${response.statusCode}`))
        return
      }
      const chunks: Buffer[] = []
      let size = 0
      response.on('data', (chunk: Buffer) => {
        size += chunk.length
        if (size > MAX_BYTES) {
          request.destroy(new Error('Respuesta demasiado grande'))
          return
        }
        chunks.push(chunk)
      })
      response.on('end', () => {
        try {
          resolve(JSON.parse(Buffer.concat(chunks).toString('utf8')))
        } catch (error) {
          reject(error)
        }
      })
    })
    request.on('timeout', () => request.destroy(new Error('Tiempo de espera agotado')))
    request.on('error', reject)
  })
}

/** Datos de la página (notas y URL) si están disponibles; si no, valores seguros. */
async function pageData(): Promise<{ url: string; notas?: string }> {
  try {
    const data = (await fetchVersionJson()) as Partial<UpdateInfo> | null
    if (!data || typeof data !== 'object') return { url: HOME_URL }
    // La URL de descarga solo puede ser https; si no viene o no es válida,
    // se usa la página principal.
    let url = HOME_URL
    if (typeof data.url === 'string') {
      try {
        const parsed = new URL(data.url)
        if (parsed.protocol === 'https:') url = parsed.toString()
      } catch {
        // URL inválida: se conserva la página principal.
      }
    }
    return {
      url,
      notas: typeof data.notas === 'string' && data.notas.trim() ? data.notas.trim().slice(0, 300) : undefined,
    }
  } catch {
    return { url: HOME_URL }
  }
}

/**
 * Aviso manual desde version.json: es la vía en Mac/Linux (la actualización
 * automática en Mac exige firma de Apple) y el respaldo en Windows si la
 * comprobación automática falla.
 */
async function checkManual(): Promise<void> {
  try {
    const data = (await fetchVersionJson()) as Partial<UpdateInfo> | null
    if (!data || typeof data !== 'object') return

    const remote = parseVersion(data.version)
    const current = parseVersion(app.getVersion())
    if (!remote || !current || !isNewer(remote, current)) return

    const { url, notas } = await pageData()
    emit({ version: (data.version as string).trim(), url, notas, phase: 'available', auto: false })
  } catch {
    // Sin conexión o respuesta inválida: silencio total.
  }
}

/**
 * Actualización automática (solo Windows empaquetado): electron-updater lee
 * latest.yml de la última release pública en GitHub. Nada se descarga sin que
 * el operador pulse «Actualizar ahora» en el aviso.
 */
function setupAutoUpdater(): void {
  if (autoUpdaterReady) return
  autoUpdaterReady = true
  autoUpdater.autoDownload = false
  autoUpdater.autoInstallOnAppQuit = false
  autoUpdater.logger = null

  autoUpdater.on('update-available', (info) => {
    void pageData().then(({ url, notas }) => {
      emit({ version: info.version, url, notas, phase: 'available', auto: true })
    })
  })
  autoUpdater.on('download-progress', (progress) => {
    if (!pendingUpdate) return
    emit({ ...pendingUpdate, phase: 'downloading', percent: Math.round(progress.percent) })
  })
  autoUpdater.on('update-downloaded', (info) => {
    if (!pendingUpdate) return
    emit({ ...pendingUpdate, version: info.version, phase: 'ready', percent: 100 })
  })
  autoUpdater.on('error', (error) => {
    logError('updates:autoUpdater', error)
    if (pendingUpdate && (pendingUpdate.phase === 'downloading' || pendingUpdate.phase === 'ready')) {
      // Falló la descarga/instalación: mensaje claro y vuelta a lo manual.
      emit({
        ...pendingUpdate,
        phase: 'error',
        auto: false,
        error: 'No se pudo descargar la actualización desde el programa. Puedes descargarla desde la página.',
      })
    } else if (!pendingUpdate) {
      // Falló la comprobación automática: que al menos avise la página.
      void checkManual()
    }
  })
}

/**
 * Consulta una sola vez si hay una versión más nueva publicada y, si la hay,
 * avisa a la ventana de control. Sin internet o ante cualquier error guarda
 * silencio: el programa es offline primero y nunca debe interrumpir el culto.
 */
export async function checkForUpdate(): Promise<void> {
  if (process.platform === 'win32' && app.isPackaged) {
    setupAutoUpdater()
    try {
      await autoUpdater.checkForUpdates()
    } catch (error) {
      logError('updates:checkForUpdates', error)
      await checkManual()
    }
    return
  }
  await checkManual()
}

/** Descarga la actualización dentro del programa (solo Windows). */
export async function downloadUpdate(): Promise<boolean> {
  if (process.platform !== 'win32' || !app.isPackaged || !pendingUpdate?.auto) return false
  setupAutoUpdater()
  emit({ ...pendingUpdate, phase: 'downloading', percent: 0 })
  try {
    await autoUpdater.downloadUpdate()
    return true
  } catch (error) {
    // El evento 'error' ya avisó a la cabina con la vuelta a lo manual.
    logError('updates:downloadUpdate', error)
    return false
  }
}

/** Reinicia ChurchMedia e instala la actualización ya descargada. */
export function installUpdate(): boolean {
  if (process.platform !== 'win32' || pendingUpdate?.phase !== 'ready') return false
  // isSilent=false: el instalador se ve; isForceRunAfter=true: reabre la app.
  autoUpdater.quitAndInstall(false, true)
  return true
}
