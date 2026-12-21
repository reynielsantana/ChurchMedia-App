/**
 * Extracción de letras desde la página que el operador tiene abierta en el
 * navegador integrado. La función se serializa con `toString()` y se ejecuta
 * dentro del <webview>, así que debe ser autónoma (sin referencias externas).
 */
export interface CapturedLyrics {
  text: string
  title: string
  artist: string
  url: string
}

export function extractLyricsFromDocument(doc: Document): CapturedLyrics {
  const clean = (value: string): string =>
    value
      .replace(/\u00a0/g, ' ')
      .replace(/[ \t]+\n/g, '\n')
      .replace(/\n{3,}/g, '\n\n')
      .trim()

  const read = (node: Element | null): string => {
    if (!node) return ''
    const element = node as HTMLElement
    return clean(typeof element.innerText === 'string' ? element.innerText : node.textContent ?? '')
  }

  // Selectores de los sitios de letras más usados, en orden de prioridad.
  const selectors = [
    'div.lyric-original',
    '.lyric-original',
    'div.cnt-letra',
    '.cnt-letra',
    '#lyric',
    '#letra',
    '[data-lyrics-container="true"]',
    '.lyrics__content__ok',
    '.lyrics__content__warning',
    '.lyrics__content',
    '.song-lyrics',
    '.song-text',
    '.letra',
    '.lyrics',
    'article .entry-content',
  ]

  let best = ''
  for (const selector of selectors) {
    let nodes: Element[] = []
    try {
      nodes = Array.from(doc.querySelectorAll(selector))
    } catch {
      continue
    }
    for (const node of nodes) {
      const text = read(node)
      if (text.length > best.length) best = text
    }
    if (best.length >= 80) break
  }

  // Reserva: artículo o bloque principal con más texto y varios saltos de línea.
  if (best.length < 80) {
    const candidates = Array.from(doc.querySelectorAll('article, main, [role="main"], .entry-content, .content'))
    for (const node of candidates) {
      const text = read(node)
      if (text.length > best.length && text.length < 20000 && text.includes('\n')) best = text
    }
  }

  if (best.length < 40) {
    let largest = ''
    for (const node of Array.from(doc.querySelectorAll('div, section'))) {
      const text = read(node)
      if (text.length > largest.length && text.length < 8000 && text.split('\n').length >= 4) largest = text
    }
    if (largest.length > best.length) best = largest
  }

  const meta = (name: string): string => {
    const node = doc.querySelector(`meta[property="${name}"], meta[name="${name}"]`)
    return node?.getAttribute('content')?.trim() ?? ''
  }

  const rawTitle = meta('og:title') || doc.querySelector('h1')?.textContent?.trim() || doc.title || ''
  const title = rawTitle
    .replace(/\s*[|–—]\s*(letras?\.com|letras\.mus\.br|vagalume|genius|musixmatch|lyrics|shazam).*$/i, '')
    .replace(/\s*[-–—]\s*(letra|lyrics)\s*(de|by)?\s*.*$/i, '')
    .replace(/\s*[|]\s*.*$/i, '')
    .replace(/\s+(lyrics?|letra|paroles|songtext)\s*$/i, '')
    .trim()

  const artistSelectors = [
    'a[href^="/artists/"]',
    'a[href*="/artista/"]',
    'a[href*="/artist/"]',
    '.artist-name',
    '.artistName',
    '.artista',
    '[class*="artistName"]',
    '[data-testid="artist"]',
    'h2 a',
    'h2',
  ]
  let artist = meta('music:musician') || meta('og:music:artist') || ''
  if (!artist) {
    for (const selector of artistSelectors) {
      const node = doc.querySelector(selector)
      const text = node?.textContent?.trim() ?? ''
      if (text && text.length <= 60 && !/\bletra\b|\blyrics?\b/i.test(text)) {
        artist = text
        break
      }
    }
  }

  return { text: best, title, artist, url: doc.location?.href ?? '' }
}

/** Código que se ejecuta dentro del <webview>. */
export const LYRIC_EXTRACT_SCRIPT = `(${extractLyricsFromDocument.toString()})(document)`
