import fs from 'node:fs'
import path from 'node:path'

/**
 * Registro de errores a archivo en la carpeta de datos, para poder
 * diagnosticar reportes de soporte sin consola. Rotación simple: al pasar
 * de 1 MB, el log actual se renombra a churchmedia.log.old (se conserva uno).
 */
const MAX_LOG_BYTES = 1024 * 1024
let logFile: string | null = null

export function initLog(userDataDir: string): void {
  try {
    fs.mkdirSync(userDataDir, { recursive: true })
    logFile = path.join(userDataDir, 'churchmedia.log')
    rotateIfNeeded()
  } catch {
    logFile = null
  }
}

function rotateIfNeeded(): void {
  if (!logFile) return
  try {
    if (fs.statSync(logFile).size > MAX_LOG_BYTES) {
      fs.renameSync(logFile, `${logFile}.old`)
    }
  } catch {
    // Sin log previo o no se puede rotar: se sigue escribiendo en el actual.
  }
}

export function logError(source: string, error: unknown): void {
  const detail =
    error instanceof Error ? `${error.message}\n${error.stack ?? ''}` : String(error)
  const line = `[${new Date().toISOString()}] [${source}] ${detail}\n`
  // eslint-disable-next-line no-console
  console.error(line.trim())
  if (!logFile) return
  try {
    rotateIfNeeded()
    fs.appendFileSync(logFile, line, 'utf8')
  } catch {
    // El log nunca debe tumbar la app.
  }
}

/**
 * Captura errores no manejados del proceso principal. Se registran y la app
 * sigue viva: en pleno culto es preferible continuar con un fallo aislado
 * registrado que cerrar la proyección.
 */
export function installProcessErrorHandlers(): void {
  process.on('uncaughtException', (error) => logError('main:uncaughtException', error))
  process.on('unhandledRejection', (reason) => logError('main:unhandledRejection', reason))
}
