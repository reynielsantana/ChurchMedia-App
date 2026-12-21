import type { SongSection } from './types'
import { uid } from './utils'

/** Etiquetas de sección que ofrece el editor. */
export const SECTION_LABELS = [
  'Intro',
  'Verso 1',
  'Verso 2',
  'Verso 3',
  'Verso 4',
  'Pre-Coro',
  'Coro',
  'Coro 2',
  'Puente',
  'Outro',
  'Refrán',
  'Instrumental',
  'Interludio',
  'Solo',
  'Vamp',
  'Tag',
  'Final',
]

/**
 * Alias aceptados al pegar una letra. Se comparan sin acentos, sin signos y
 * en minúsculas, de modo que «[PRE-CORO]», «Precoro:» o «pre chorus» coinciden.
 */
const SECTION_ALIASES: Array<[alias: string, label: string]> = [
  ['pre coro', 'Pre-Coro'],
  ['pre chorus', 'Pre-Coro'],
  ['precoro', 'Pre-Coro'],
  ['prechorus', 'Pre-Coro'],
  ['pre coro', 'Pre-Coro'],
  ['verso', 'Verso'],
  ['versos', 'Verso'],
  ['estrofa', 'Verso'],
  ['verse', 'Verso'],
  ['stanza', 'Verso'],
  ['coro', 'Coro'],
  ['chorus', 'Coro'],
  ['estribillo', 'Coro'],
  ['refrain', 'Coro'],
  ['puente', 'Puente'],
  ['bridge', 'Puente'],
  ['intro', 'Intro'],
  ['introduccion', 'Intro'],
  ['introduction', 'Intro'],
  ['outro', 'Outro'],
  ['final', 'Final'],
  ['ending', 'Final'],
  ['coda', 'Outro'],
  ['refran', 'Refrán'],
  ['instrumental', 'Instrumental'],
  ['interludio', 'Interludio'],
  ['interlude', 'Interludio'],
  ['solo', 'Solo'],
  ['vamp', 'Vamp'],
  ['tag', 'Tag'],
]

const escapeRegExp = (value: string): string => value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')

/** Minúsculas, sin acentos y sin signos: clave para comparar etiquetas y bloques. */
const fold = (value: string): string =>
  value
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()

/** Devuelve la etiqueta canónica («Coro», «Verso 2», …) o null si no lo es. */
export function canonicalSectionLabel(value: string): string | null {
  const key = fold(value)
  if (!key) return null
  for (const [alias, label] of SECTION_ALIASES) {
    if (key === alias) return label
    const numbered = key.match(new RegExp(`^${escapeRegExp(alias)}\\s+(\\d{1,2})$`))
    if (numbered) return `${label} ${Number(numbered[1])}`
  }
  return null
}

/** Normaliza una etiqueta escrita a mano; si no se reconoce, la deja en Título. */
export function normalizeSectionLabel(value: string): string {
  return canonicalSectionLabel(value) ?? value.trim().replace(/\b\w/g, (char) => char.toUpperCase())
}

const BRACKET_HEADER = /^\s*[\[({]\s*([^\]})]{1,40})\s*[\])}]\s*:?\s*$/
const COLON_HEADER = /^\s*([^:]{1,40}?)\s*:\s*$/
const CAPS_HEADER = /^\s*([A-ZÁÉÍÓÚÜÑ][A-ZÁÉÍÓÚÜÑ0-9 .-]{1,32})\s*$/

/** Detecta un encabezado de sección en su propia línea. */
export function matchSectionHeader(line: string): string | null {
  // «Pre-Coro», «Bridge» o «Verso 2» escritos en minúsculas o capitalizadas.
  const direct = canonicalSectionLabel(line.replace(/[:：]\s*$/, ''))
  if (direct) return direct
  const bracket = line.match(BRACKET_HEADER)
  if (bracket) return canonicalSectionLabel(bracket[1])
  const colon = line.match(COLON_HEADER)
  if (colon) return canonicalSectionLabel(colon[1])
  const caps = line.match(CAPS_HEADER)
  if (caps) return canonicalSectionLabel(caps[1])
  return null
}

/** «Coro: la la la» → etiqueta + primera línea en la misma fila. */
function matchInlineHeader(line: string): { label: string; firstLine: string } | null {
  const match = line.match(/^\s*([^:]{1,32}?)\s*:\s*(.+)$/)
  if (!match) return null
  const label = canonicalSectionLabel(match[1])
  if (!label) return null
  return { label, firstLine: match[2].trim() }
}

/* -------------------------------------------------------------------------- */
/* Limpieza de texto copiado de páginas web                                   */
/* -------------------------------------------------------------------------- */

const NOISE_PATTERNS: RegExp[] = [
  /^(?:https?:\/\/|www\.)\S+$/i,
  /^(?:letra|letras|lyrics?)\s+(?:de|by)\s+.+$/i,
  /^(?:letra|letras|lyrics?)\s*$/i,
  /^(?:powered by|genius|musixmatch|letras\.com|vagalume|cifra club|shazam)\b/i,
  /^(?:compartir|share|reproducir|play|escuchar|listen|descargar|download|ver video|watch video|añadir a la playlist|add to playlist|guardar|save)\s*$/i,
  /^(?:compartir|share)\s+(?:en|on)\s+/i,
  /^(?:anuncio|publicidad|advertisement|ads?)\s*$/i,
  /^(?:anuncio|publicidad|ad)\s*[·|:]/i,
  /^(?:you might also like|también te puede gustar|te puede interesar|quizás también te guste).*$/i,
  /^(?:inicio|home|menú|menu|buscar|search|iniciar sesión|log in|sign in|registrarse|sign up)\s*$/i,
  /^(?:siguiente|anterior|next|previous)\s*$/i,
  /^(?:acordes?|chords?|tablatura|tabs?)\s*$/i,
  /^(?:acordes?|chords?)\s+(?:de|for)\s+/i,
  /^(?:tono|key|capo|bpm|tempo|afinación|tuning|dificultad|difficulty)\s*:/i,
  /^[©®™]/,
  /^(?:copyright|todos los derechos reservados|all rights reserved)\b/i,
  /^\d{1,2}\s*(?:x|veces)\s*$/i,
  /^\(\s*x\s*\d+\s*\)$/i,
  /^[.…]{2,}$/,
  /^-{3,}$/,
  /^(?:enviar|send)\s+(?:por|by)\s+/i,
]

function isNoiseLine(line: string): boolean {
  const value = line.trim()
  if (!value || value.length > 120) return false
  return NOISE_PATTERNS.some((pattern) => pattern.test(value))
}

const CHORD_TOKEN = /^[A-G](?:#|b)?(?:maj|min|m|sus|add|dim|aug|°|ø)?\d*(?:\/[A-G](?:#|b)?)?$/
const TAB_LINE = /^[-|0-9hpbx~()/\\ ]{10,}$/i

/** Una línea formada solo por acordes («G  D  Em  C»). */
export function isChordLine(line: string): boolean {
  const tokens = line.replace(/[|()[\]{}]/g, ' ').split(/\s+/).filter(Boolean)
  if (!tokens.length || tokens.length > 16) return false
  if (!tokens.every((token) => CHORD_TOKEN.test(token))) return false
  return tokens.length > 1 || /[#b0-9m]/.test(tokens[0])
}

function isTabLine(line: string): boolean {
  return TAB_LINE.test(line) && line.includes('-')
}

/* -------------------------------------------------------------------------- */
/* LRC (letras con tiempos) y metadatos                                       */
/* -------------------------------------------------------------------------- */

const LRC_META = /^\s*\[(ti|ar|al|by|offset|length|re|ve):([^\]]*)\]\s*$/i
const LRC_TIME = /^\s*((?:\[\d{1,3}:\d{2}(?:[.:]\d{1,3})?\])+)\s*/
const META_LINE = /^\s*(t[íi]tulo|titulo|canci[óo]n|song|tema|artista|artist|autor|author|int[ée]rprete|interprete|by)\s*:\s*(.+)$/i

function lrcTimeToMs(tags: string): number | null {
  const match = tags.match(/\[(\d{1,3}):(\d{2})(?:[.:](\d{1,3}))?\]/)
  if (!match) return null
  const fraction = match[3] ? Number(match[3].padEnd(3, '0').slice(0, 3)) : 0
  return Number(match[1]) * 60000 + Number(match[2]) * 1000 + fraction
}

/** Normaliza saltos de línea, BOM, espacios duros y caracteres invisibles. */
export function normalizeLyricsText(text: string): string {
  return text
    .replace(/^\uFEFF/, '')
    .replace(/\r\n?/g, '\n')
    .replace(/\u00a0/g, ' ')
    .replace(/[\u200B-\u200D\uFEFF]/g, '')
    .replace(/[ \t]+$/gm, '')
}

export interface ParsedSongText {
  sections: SongSection[]
  /** Título detectado en el texto (LRC [ti:], «Título:», etc.). */
  title?: string
  /** Artista detectado en el texto. */
  artist?: string
  /** El texto venía en formato LRC con marcas de tiempo. */
  lrc: boolean
  /** Líneas descartadas por ser ruido de la página, acordes o tablatura. */
  removed: number
}

function splitBlocks(lines: string[]): string[][] {
  const blocks: string[][] = []
  let current: string[] = []
  for (const line of lines) {
    if (!line.trim()) {
      if (current.length) {
        blocks.push(current)
        current = []
      }
      continue
    }
    current.push(line)
  }
  if (current.length) blocks.push(current)
  return blocks
}

function blockKey(lines: string[]): string {
  return fold(lines.join(' '))
}

/**
 * Si la letra no trae encabezados, reparte los bloques separados por líneas en
 * blanco. Los bloques que se repiten se marcan como «Coro»; el resto sigue el
 * patrón verso/coro habitual.
 */
function labelBlocks(blocks: string[][]): SongSection[] {
  if (!blocks.length) return []
  const keys = blocks.map(blockKey)
  const counts = new Map<string, number>()
  for (const key of keys) counts.set(key, (counts.get(key) ?? 0) + 1)

  const pattern = ['Verso 1', 'Coro', 'Verso 2', 'Coro', 'Verso 3', 'Puente', 'Coro', 'Verso 4', 'Coro']
  const assigned = new Map<string, string>()

  return blocks.map((lines, index) => {
    const key = keys[index]
    let label = assigned.get(key)
    if (!label) {
      label = (counts.get(key) ?? 1) >= 2 ? 'Coro' : pattern[index] ?? `Verso ${index + 1}`
      assigned.set(key, label)
    }
    return { id: uid('sec-'), label, lines }
  })
}

/**
 * Cuando la letra mezcla secciones con encabezado y bloques sin él, reutiliza
 * la etiqueta de un bloque idéntico ya etiquetado o asigna el siguiente verso.
 */
function labelSections(blocks: Array<{ label: string | null; lines: string[] }>): SongSection[] {
  const known = new Map<string, string>()
  for (const block of blocks) {
    if (!block.label) continue
    const key = blockKey(block.lines)
    if (key && !known.has(key)) known.set(key, block.label)
  }

  const used = new Set(blocks.map((block) => block.label).filter((label): label is string => Boolean(label)))
  let verse = 1
  const nextVerse = (): string => {
    while (used.has(`Verso ${verse}`)) verse += 1
    const label = `Verso ${verse}`
    used.add(label)
    verse += 1
    return label
  }

  const hasIntro = used.has('Intro')
  return blocks.map((block, index) => {
    let label = block.label
    if (!label) {
      const key = blockKey(block.lines)
      label = key ? known.get(key) ?? null : null
      if (!label) {
        label = !hasIntro && index === 0 && block.lines.length <= 4 ? 'Intro' : nextVerse()
        if (label === 'Intro') used.add('Intro')
      }
    }
    return { id: uid('sec-'), label, lines: block.lines }
  })
}

/**
 * Convierte una letra pegada (texto plano, LRC o copiada de una web) en
 * secciones ordenadas. Detecta título, artista, encabezados, acordes y ruido.
 */
export function parseSongText(input: string, fallbackTitle = ''): ParsedSongText {
  const normalized = normalizeLyricsText(input)
  const meta: Record<string, string> = {}
  let lrc = false
  let metaWindow = true
  let previousTime: number | null = null
  const lines: string[] = []

  for (const raw of normalized.split('\n')) {
    const lrcMeta = raw.match(LRC_META)
    if (lrcMeta) {
      meta[lrcMeta[1].toLowerCase()] = lrcMeta[2].trim()
      continue
    }

    let line = raw
    const timeTags = raw.match(LRC_TIME)?.[1]
    if (timeTags) {
      lrc = true
      const time = lrcTimeToMs(timeTags)
      line = raw.replace(LRC_TIME, '')
      if (previousTime !== null && time !== null && time - previousTime >= 5000 && line.trim()) lines.push('')
      if (time !== null) previousTime = time
    }

    if (metaWindow) {
      const metaLine = line.match(META_LINE)
      if (metaLine) {
        const key = fold(metaLine[1])
        const value = metaLine[2].trim()
        if (value) {
          if (['titulo', 'cancion', 'song', 'tema'].includes(key)) meta.ti = meta.ti || value
          else meta.ar = meta.ar || value
          continue
        }
      }
      if (line.trim()) metaWindow = false
    }

    lines.push(line.replace(/\s+$/, ''))
  }

  let removed = 0
  const cleaned: string[] = []
  for (const line of lines) {
    const trimmed = line.trim()
    if (!trimmed) {
      cleaned.push('')
      continue
    }
    if (isNoiseLine(trimmed) || isChordLine(trimmed) || isTabLine(trimmed)) {
      removed += 1
      continue
    }
    cleaned.push(line)
  }

  // Antes del primer encabezado suele venir «Título» y «Artista» (texto copiado
  // de una web). Si son una o dos líneas cortas, se usan como metadatos.
  const isHeaderLine = (value: string): boolean =>
    Boolean(value) && Boolean(matchSectionHeader(value) || matchInlineHeader(value))
  const firstHeaderIndex = cleaned.findIndex((line) => isHeaderLine(line.trim()))
  if (firstHeaderIndex > 0) {
    const preamble = cleaned
      .slice(0, firstHeaderIndex)
      .map((line) => line.trim())
      .filter(Boolean)
    const looksLikeMeta =
      preamble.length > 0 &&
      preamble.length <= 2 &&
      preamble.every((line) => line.length <= 60 && !/[.!?…]$/.test(line))
    if (looksLikeMeta) {
      if (!meta.ti) meta.ti = preamble[0]
      if (!meta.ar && preamble.length > 1) meta.ar = preamble[1]
      for (let index = 0; index < firstHeaderIndex; index += 1) cleaned[index] = ''
    }
  }

  const blocks: Array<{ label: string | null; lines: string[] }> = []
  let current: { label: string | null; lines: string[] } | null = null
  const start = (label: string | null, firstLine?: string) => {
    if (current) blocks.push(current)
    current = { label, lines: firstLine ? [firstLine] : [] }
  }

  for (const line of cleaned) {
    const trimmed = line.trim()
    if (!trimmed) {
      if (current && current.lines.length) current.lines.push('')
      continue
    }
    const inline = matchInlineHeader(trimmed)
    if (inline) {
      start(inline.label, inline.firstLine)
      continue
    }
    const header = matchSectionHeader(trimmed)
    if (header) {
      start(header)
      continue
    }
    if (!current) current = { label: null, lines: [] }
    current.lines.push(line)
  }
  if (current) blocks.push(current)

  const trimmedBlocks = blocks
    .map((block) => {
      const blockLines = [...block.lines]
      while (blockLines.length && !blockLines[0].trim()) blockLines.shift()
      while (blockLines.length && !blockLines[blockLines.length - 1].trim()) blockLines.pop()
      return { ...block, lines: blockLines }
    })
    .filter((block) => block.lines.some((line) => line.trim()))

  const hasHeaders = trimmedBlocks.some((block) => block.label)
  const sections = hasHeaders
    ? labelSections(trimmedBlocks)
    : labelBlocks(splitBlocks(trimmedBlocks.flatMap((block) => [...block.lines, ''])))

  return {
    sections,
    title: meta.ti?.trim() || fallbackTitle.trim() || undefined,
    artist: meta.ar?.trim() || undefined,
    lrc,
    removed,
  }
}

/** Compatibilidad: solo las secciones, sin metadatos. */
export function parseLyrics(text: string): SongSection[] {
  return parseSongText(text).sections
}

/** Serializa las secciones al formato «[Etiqueta]» que entiende el importador. */
export function serializeSections(sections: SongSection[]): string {
  return sections
    .map((section) => {
      const body = section.lines.join('\n').replace(/\n{3,}/g, '\n\n').trim()
      return `[${section.label}]${body ? `\n${body}` : ''}`
    })
    .join('\n\n')
}

/** Formatea una letra copiada y devuelve el texto listo para revisar. */
export function formatPastedLyrics(text: string): string {
  return serializeSections(parseSongText(text).sections)
}

/**
 * Separa «Título - Artista» del título de una página de letras. Solo actúa con
 * dos partes cortas para no romper títulos que contienen guiones.
 */
export function splitTitleArtist(value: string): { title: string; artist?: string } {
  const clean = value.trim()
  const parts = clean.split(/\s+[-–—]\s+/).filter((part) => part.trim())
  if (parts.length === 2 && parts.every((part) => part.trim().length > 0 && part.trim().length <= 60)) {
    return { title: parts[0].trim(), artist: parts[1].trim() }
  }
  return { title: clean }
}

/** Deduce título y artista del nombre de un archivo («Artista - Título.txt»). */
export function metaFromFilename(filename: string): { title: string; artist?: string } {
  const base = filename.replace(/\.[^.]+$/, '').replace(/_+/g, ' ').trim()
  const withoutTrack = base.replace(/^\s*\d{1,3}\s*[-.)]\s*/, '').trim()
  const parts = withoutTrack.split(/\s+[-–—]\s+/)
  if (parts.length >= 2) {
    const [first, ...rest] = parts
    const artist = first.trim()
    const title = rest.join(' - ').trim()
    if (artist && title) return { artist, title }
  }
  return { title: withoutTrack || base }
}
