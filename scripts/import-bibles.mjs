/**
 * Importa todas las traducciones en español del repositorio
 * https://github.com/mrk214/bible-data-es-spa y las convierte al formato
 * compacto que usa ChurchMedia (BibleModule).
 *
 * Uso:
 *   node scripts/import-bibles.mjs            (reutiliza descargas en caché)
 *   node scripts/import-bibles.mjs --force    (vuelve a descargar todo)
 *
 * Genera en resources/bibles:
 *   - index.json           manifiesto con metadatos de cada traducción
 *   - <id>.json.gz         texto compacto comprimido
 */
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import https from 'node:https'
import zlib from 'node:zlib'
import { fileURLToPath } from 'node:url'

const __dirname = path.dirname(fileURLToPath(import.meta.url))
const root = path.resolve(__dirname, '..')
const outDir = path.join(root, 'resources', 'bibles')
const cacheDir = path.join(os.tmpdir(), 'churchmedia-bibles-cache')
const force = process.argv.includes('--force')

const REPO = 'https://raw.githubusercontent.com/mrk214/bible-data-es-spa/main/data'

/** Códigos USFM → identificadores usados por ChurchMedia. */
const USFM = {
  GEN: 'genesis', EXO: 'exodus', LEV: 'leviticus', NUM: 'numbers', DEU: 'deuteronomy',
  JOS: 'joshua', JDG: 'judges', RUT: 'ruth', '1SA': '1samuel', '2SA': '2samuel',
  '1KI': '1kings', '2KI': '2kings', '1CH': '1chronicles', '2CH': '2chronicles',
  EZR: 'ezra', NEH: 'nehemiah', EST: 'esther', JOB: 'job', PSA: 'psalms',
  PRO: 'proverbs', ECC: 'ecclesiastes', SNG: 'song', ISA: 'isaiah', JER: 'jeremiah',
  LAM: 'lamentations', EZK: 'ezekiel', DAN: 'daniel', HOS: 'hosea', JOL: 'joel',
  AMO: 'amos', OBA: 'obadiah', JON: 'jonah', MIC: 'micah', NAM: 'nahum',
  HAB: 'habakkuk', ZEP: 'zephaniah', HAG: 'haggai', ZEC: 'zechariah', MAL: 'malachi',
  MAT: 'matthew', MRK: 'mark', LUK: 'luke', JHN: 'john', ACT: 'acts', ROM: 'romans',
  '1CO': '1corinthians', '2CO': '2corinthians', GAL: 'galatians', EPH: 'ephesians',
  PHP: 'philippians', COL: 'colossians', '1TH': '1thessalonians', '2TH': '2thessalonians',
  '1TI': '1timothy', '2TI': '2timothy', TIT: 'titus', PHM: 'philemon', HEB: 'hebrews',
  JAS: 'james', '1PE': '1peter', '2PE': '2peter', '1JN': '1john', '2JN': '2john',
  '3JN': '3john', JUD: 'jude', REV: 'revelation',
}

/** Orden preferido en el selector de traducciones. */
const SOURCES = [
  { id: 'rvr1960', folder: 'es___spa___spa', file: 'RVR1960_vid_149.json' },
  { id: 'nvi', folder: 'es___spa___spa', file: 'NVI_vid_128.json' },
  { id: 'ntv', folder: 'es___spa___spa', file: 'NTV_vid_127.json' },
  { id: 'lbla', folder: 'es___spa___spa', file: 'LBLA_vid_89.json' },
  { id: 'nbla', folder: 'es___spa___spa', file: 'NBLA_vid_103.json' },
  { id: 'rvc', folder: 'es___spa___spa', file: 'RVC_vid_146.json' },
  { id: 'rva2015', folder: 'es___spa___spa', file: 'RVA2015_vid_1782.json' },
  { id: 'dhh94i', folder: 'es___spa___spa', file: 'DHH94I_vid_52.json' },
  { id: 'dhhs94', folder: 'es___spa___spa', file: 'DHHS94_vid_1846.json' },
  { id: 'tla', folder: 'es___spa___spa', file: 'TLA_vid_176.json' },
  { id: 'tlai', folder: 'es___spa___spa', file: 'TLAI_vid_178.json' },
  {
    id: 'nvi-1637',
    folder: 'es___spa___spa_es',
    file: 'NVI_vid_1637.json',
    // Segunda edición de la NVI: se distingue en el selector.
    abbr: 'NVI-C',
    name: 'Nueva Versión Internacional (Castellano)',
  },
]

function log(...args) {
  console.log('[bibles]', ...args)
}

function download(url, destination) {
  return new Promise((resolve, reject) => {
    const request = (target, redirects = 0) => {
      if (redirects > 5) return reject(new Error('Demasiadas redirecciones'))
      https
        .get(target, { headers: { 'Accept-Encoding': 'identity', 'User-Agent': 'ChurchMedia' } }, (res) => {
          if (res.statusCode && res.statusCode >= 300 && res.statusCode < 400 && res.headers.location) {
            res.resume()
            request(new URL(res.headers.location, target).toString(), redirects + 1)
            return
          }
          if (res.statusCode !== 200) {
            res.resume()
            reject(new Error(`HTTP ${res.statusCode} en ${target}`))
            return
          }
          const chunks = []
          res.on('data', (chunk) => chunks.push(chunk))
          res.on('end', () => {
            try {
              let buffer = Buffer.concat(chunks)
              if (res.headers['content-encoding'] === 'gzip') buffer = zlib.gunzipSync(buffer)
              fs.writeFileSync(destination, buffer)
              resolve(buffer.length)
            } catch (error) {
              reject(error)
            }
          })
          res.on('error', reject)
        })
        .on('error', reject)
    }
    request(url)
  })
}

function convert(source, id, overrides = {}) {
  const verses = {}
  const missingBooks = new Set()
  let skippedChapters = 0

  for (const book of source.books ?? []) {
    const bookId = USFM[book.usfm]
    if (!bookId) {
      missingBooks.add(book.usfm)
      continue
    }
    for (const chapter of book.chapters ?? []) {
      const rawChapter = String(chapter.usfm ?? '').split('.')[1]
      const chapterNumber = Number(rawChapter)
      if (!Number.isFinite(chapterNumber) || chapterNumber < 1) {
        skippedChapters += 1
        continue
      }
      for (const item of chapter.items ?? []) {
        if (item.type !== 'verse') continue
        const lines = (item.lines ?? [])
          .map((line) => String(line).trim())
          .filter(Boolean)
        // Algunas versiones (DHH, TLA…) incluyen el número de versículo y la
        // referencia de versificación al inicio del texto: "1 (1b) El Señor…".
        if (lines.length) {
          lines[0] = lines[0].replace(/^\d+[a-z]?\s*\([^)]*\)\s*/, '').trim()
          if (!lines[0]) lines.shift()
        }
        const text = lines.join('\n')
        if (!text) continue
        for (const verse of item.verse_numbers ?? []) {
          const verseNumber = Number(verse)
          if (!Number.isFinite(verseNumber) || verseNumber < 1) continue
          verses[`${bookId}:${chapterNumber}:${verseNumber}`] = text
        }
      }
    }
  }

  const title = String(overrides.name ?? source.local_title ?? id).trim()
  const abbr = String(overrides.abbr ?? source.local_abbreviation ?? '').trim()
  const copyright = String(source.copyright?.text ?? '').replace(/\s+/g, ' ').trim()

  return {
    module: {
      id,
      name: title,
      abbr: abbr || undefined,
      language: 'Español',
      copyright: copyright || undefined,
      verses,
    },
    missingBooks: [...missingBooks],
    skippedChapters,
    count: Object.keys(verses).length,
  }
}

async function main() {
  fs.mkdirSync(outDir, { recursive: true })
  fs.mkdirSync(cacheDir, { recursive: true })

  const manifest = []

  // 1) La Reina-Valera 1909 ya viene incluida y es la traducción principal.
  const rv1909Path = path.join(outDir, 'rv1909.json')
  if (fs.existsSync(rv1909Path)) {
    const rv1909 = JSON.parse(fs.readFileSync(rv1909Path, 'utf8').replace(/^\uFEFF/, ''))
    const gz = zlib.gzipSync(Buffer.from(JSON.stringify(rv1909)), { level: 9 })
    fs.writeFileSync(path.join(outDir, 'rv1909.json.gz'), gz)
    manifest.push({
      id: rv1909.id,
      name: rv1909.name,
      abbr: 'RV1909',
      language: rv1909.language ?? 'Español',
      copyright: 'Reina-Valera 1909 · dominio público',
      file: 'rv1909.json.gz',
      verses: Object.keys(rv1909.verses ?? {}).length,
    })
    log(`RV1909: ${Object.keys(rv1909.verses ?? {}).length} versículos → ${(gz.length / 1024 / 1024).toFixed(2)} MB`)
  } else {
    log('AVISO: no se encontró resources/bibles/rv1909.json; se omite la RV1909.')
  }

  // 2) Descargar y convertir cada traducción del repositorio.
  for (const source of SOURCES) {
    const cached = path.join(cacheDir, source.file)
    if (force || !fs.existsSync(cached) || fs.statSync(cached).size < 1_000_000) {
      const url = `${REPO}/${source.folder}/${source.file}`
      log(`Descargando ${source.file}…`)
      const bytes = await download(url, cached)
      log(`  ${(bytes / 1024 / 1024).toFixed(1)} MB`)
    } else {
      log(`Usando caché ${source.file}`)
    }

    const raw = fs.readFileSync(cached, 'utf8').replace(/^\uFEFF/, '')
    const parsed = JSON.parse(raw)
    const { module, missingBooks, skippedChapters, count } = convert(parsed, source.id, source)

    if (!count) {
      log(`  AVISO: ${source.id} no produjo versículos; se omite.`)
      continue
    }
    if (missingBooks.length) log(`  Libros sin mapear: ${missingBooks.join(', ')}`)
    if (skippedChapters) log(`  Capítulos omitidos: ${skippedChapters}`)

    const gz = zlib.gzipSync(Buffer.from(JSON.stringify(module)), { level: 9 })
    fs.writeFileSync(path.join(outDir, `${source.id}.json.gz`), gz)
    manifest.push({
      id: module.id,
      name: module.name,
      abbr: module.abbr,
      language: module.language,
      copyright: module.copyright,
      file: `${source.id}.json.gz`,
      verses: count,
    })
    log(`  ${module.abbr ?? module.id} · ${module.name}: ${count} versículos → ${(gz.length / 1024 / 1024).toFixed(2)} MB`)
  }

  fs.writeFileSync(path.join(outDir, 'index.json'), JSON.stringify(manifest, null, 2), 'utf8')
  const total = manifest.reduce((sum, entry) => sum + (fs.existsSync(path.join(outDir, entry.file)) ? fs.statSync(path.join(outDir, entry.file)).size : 0), 0)
  log(`Listo: ${manifest.length} traducciones, ${(total / 1024 / 1024).toFixed(1)} MB comprimidos.`)
}

main().catch((error) => {
  console.error('[bibles] Error:', error)
  process.exitCode = 1
})
