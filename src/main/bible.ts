import fs from 'node:fs'
import path from 'node:path'
import zlib from 'node:zlib'
import { app } from 'electron'
import type { BibleCatalogEntry, BibleModule } from '../shared/types'

interface ManifestEntry extends BibleCatalogEntry {
  file: string
}

let cachedManifest: ManifestEntry[] | undefined
const moduleCache = new Map<string, BibleModule>()

function biblesDir(): string {
  return app.isPackaged
    ? path.join(process.resourcesPath, 'bibles')
    : path.join(app.getAppPath(), 'resources', 'bibles')
}

function readJson<T>(file: string): T | null {
  try {
    return JSON.parse(fs.readFileSync(file, 'utf8').replace(/^\uFEFF/, '')) as T
  } catch {
    return null
  }
}

/**
 * Manifiesto de traducciones incluidas. Si no existe (instalaciones antiguas)
 * se usa únicamente la Reina-Valera 1909.
 */
function manifest(): ManifestEntry[] {
  if (cachedManifest) return cachedManifest
  const dir = biblesDir()

  const index = readJson<ManifestEntry[]>(path.join(dir, 'index.json'))
  if (Array.isArray(index) && index.length) {
    cachedManifest = index.filter(
      (entry) => entry && typeof entry.id === 'string' && typeof entry.file === 'string',
    )
    return cachedManifest
  }

  const legacy = readJson<BibleModule>(path.join(dir, 'rv1909.json'))
  if (legacy?.verses && typeof legacy.verses === 'object') {
    moduleCache.set(legacy.id, legacy)
    cachedManifest = [
      {
        id: legacy.id,
        name: legacy.name,
        abbr: legacy.abbr,
        language: legacy.language,
        copyright: legacy.copyright,
        file: 'rv1909.json',
        verses: Object.keys(legacy.verses).length,
      },
    ]
    return cachedManifest
  }

  cachedManifest = []
  return cachedManifest
}

/** Lista ligera de traducciones disponibles para los selectores. */
export function loadBibleCatalog(): BibleCatalogEntry[] {
  return manifest().map(({ file: _file, ...entry }) => entry)
}

/** Carga una traducción completa por identificador (con caché en memoria). */
export function loadBundledBibleById(id: string): BibleModule | null {
  const cached = moduleCache.get(id)
  if (cached) return cached

  const entry = manifest().find((candidate) => candidate.id === id)
  if (!entry) return null

  let raw: Buffer
  try {
    raw = fs.readFileSync(path.join(biblesDir(), entry.file))
  } catch {
    return null
  }

  try {
    const json = entry.file.endsWith('.gz') ? zlib.gunzipSync(raw) : raw
    const parsed = JSON.parse(json.toString('utf8').replace(/^\uFEFF/, '')) as BibleModule
    if (!parsed?.verses || typeof parsed.verses !== 'object') return null
    moduleCache.set(id, parsed)
    return parsed
  } catch {
    return null
  }
}

/** Traducción principal: la marcada como predeterminada (RV1960) o la primera. */
export function loadBundledBible(): BibleModule | null {
  const entries = manifest()
  const first = entries.find((entry) => entry.default) ?? entries[0]
  return first ? loadBundledBibleById(first.id) : null
}

/** Todas las traducciones empaquetadas. */
export function loadBundledBibles(): BibleModule[] {
  return manifest()
    .map((entry) => loadBundledBibleById(entry.id))
    .filter((module): module is BibleModule => Boolean(module))
}
