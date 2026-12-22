import fs from 'node:fs'
import path from 'node:path'
import type { DataRecoveryInfo } from '../shared/types'
import { logError } from './log'

/** Respaldos que se conservan junto al archivo de datos. */
const MAX_BACKUPS = 5
/** No respaldar en cada guardado (llegan cada ~150 ms al escribir): como mucho uno cada 5 min. */
const BACKUP_INTERVAL_MS = 5 * 60 * 1000

function stamp(date = new Date()): string {
  const pad = (n: number) => String(n).padStart(2, '0')
  return (
    `${date.getFullYear()}${pad(date.getMonth() + 1)}${pad(date.getDate())}` +
    `-${pad(date.getHours())}${pad(date.getMinutes())}${pad(date.getSeconds())}`
  )
}

/**
 * Persistencia JSON atómica y sin dependencias: ideal para uso 100% offline.
 *
 * Protección de datos:
 * - Antes de sobrescribir, rota respaldos fechados (últimos 5) junto al
 *   archivo, como mucho uno cada 5 minutos más uno al primer guardado de
 *   la sesión (la foto de cómo estaba todo al abrir).
 * - Si el archivo principal está corrupto al arrancar, restaura el respaldo
 *   válido más reciente. Si no hay ninguno, conserva el archivo dañado
 *   renombrado (nunca lo destruye) y lo reporta en `recovery` para avisar
 *   en la cabina en vez de sembrar datos por defecto en silencio.
 */
export class Store<T> {
  private readonly file: string
  private data: T | null = null
  private lastBackupAt = 0
  readonly recovery: DataRecoveryInfo | null = null

  constructor(file: string) {
    this.file = file
    if (!fs.existsSync(file)) return
    try {
      this.data = JSON.parse(fs.readFileSync(file, 'utf8')) as T
      return
    } catch (error) {
      logError('store:corrupto', error)
    }
    // Archivo presente pero ilegible: intentar restaurar un respaldo.
    for (const backup of this.listBackups()) {
      try {
        const restored = JSON.parse(fs.readFileSync(backup, 'utf8')) as T
        this.data = restored
        this.recovery = { kind: 'restored', backupName: path.basename(backup) }
        // Dejar el archivo principal sano otra vez sin tocar los respaldos.
        this.writeAtomic(restored)
        logError('store:restaurado', `Datos restaurados desde ${path.basename(backup)}`)
        return
      } catch {
        // Respaldo también dañado: probar el siguiente.
      }
    }
    // Sin respaldo válido: conservar el archivo dañado con otro nombre para
    // que soporte pueda rescatarlo; el arranque sembrará datos por defecto.
    const preserved = `${file}.corrupto-${stamp()}`
    try {
      fs.renameSync(file, preserved)
      this.recovery = { kind: 'corrupt', preservedName: path.basename(preserved) }
    } catch (error) {
      logError('store:preservar', error)
      this.recovery = { kind: 'corrupt' }
    }
    this.data = null
  }

  get(): T | null {
    return this.data
  }

  set(data: T): void {
    this.data = data
    fs.mkdirSync(path.dirname(this.file), { recursive: true })
    this.rotateBackup()
    this.writeAtomic(data)
  }

  private writeAtomic(data: T): void {
    const tmp = `${this.file}.tmp`
    fs.writeFileSync(tmp, JSON.stringify(data, null, 2), 'utf8')
    fs.renameSync(tmp, this.file)
  }

  private backupPrefix(): string {
    return `${path.basename(this.file)}.bak-`
  }

  /** Respaldos existentes, del más reciente al más antiguo. */
  private listBackups(): string[] {
    try {
      const dir = path.dirname(this.file)
      return fs
        .readdirSync(dir)
        .filter((name) => name.startsWith(this.backupPrefix()))
        .sort()
        .reverse()
        .map((name) => path.join(dir, name))
    } catch {
      return []
    }
  }

  private rotateBackup(): void {
    const now = Date.now()
    if (now - this.lastBackupAt < BACKUP_INTERVAL_MS) return
    if (!fs.existsSync(this.file)) return
    try {
      // Solo respaldar si lo que hay en disco es JSON válido: un respaldo
      // corrupto no sirve y desplazaría a uno bueno.
      JSON.parse(fs.readFileSync(this.file, 'utf8'))
      const backup = `${this.file}.bak-${stamp()}`
      if (!fs.existsSync(backup)) fs.copyFileSync(this.file, backup)
      this.lastBackupAt = now
      for (const old of this.listBackups().slice(MAX_BACKUPS)) {
        try {
          fs.unlinkSync(old)
        } catch {
          // Si no se puede borrar un respaldo viejo, se deja.
        }
      }
    } catch (error) {
      logError('store:respaldo', error)
    }
  }
}
