import https from 'node:https'
import { app } from 'electron'
import type { UpdateInfo } from '../shared/types'
import { getControlWindow } from './runtime'

// La página publica la última versión en este archivo; se actualiza en cada
// lanzamiento junto con la página y el correo de aviso.
const VERSION_URL = 'https://churchmediard.vercel.app/version.json'
const TIMEOUT_MS = 5000
const MAX_BYTES = 64 * 1024

let pendingUpdate: UpdateInfo | null = null

/** Última actualización detectada, por si la cabina monta después del aviso. */
export function getPendingUpdate(): UpdateInfo | null {
  return pendingUpdate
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

/**
 * Consulta una sola vez si hay una versión más nueva publicada y, si la hay,
 * avisa a la ventana de control. Sin internet o ante cualquier error guarda
 * silencio: el programa es offline primero y nunca debe interrumpir el culto.
 */
export async function checkForUpdate(): Promise<void> {
  try {
    const data = (await fetchVersionJson()) as Partial<UpdateInfo> | null
    if (!data || typeof data !== 'object') return

    const remote = parseVersion(data.version)
    const current = parseVersion(app.getVersion())
    if (!remote || !current || !isNewer(remote, current)) return

    // La URL de descarga solo puede ser https; si no viene o no es válida,
    // se usa la página principal.
    let url = 'https://churchmediard.vercel.app'
    if (typeof data.url === 'string') {
      try {
        const parsed = new URL(data.url)
        if (parsed.protocol === 'https:') url = parsed.toString()
      } catch {
        // URL inválida: se conserva la página principal.
      }
    }

    pendingUpdate = {
      version: (data.version as string).trim(),
      url,
      notas: typeof data.notas === 'string' && data.notas.trim() ? data.notas.trim().slice(0, 300) : undefined,
    }

    const control = getControlWindow()
    if (control && !control.isDestroyed() && !control.webContents.isDestroyed()) {
      control.webContents.send('update:available', pendingUpdate)
    }
  } catch {
    // Sin conexión o respuesta inválida: silencio total.
  }
}
