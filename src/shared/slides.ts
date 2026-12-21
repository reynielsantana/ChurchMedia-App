import type { BibleModule, Settings, Slide, Song } from './types'
import { uid } from './utils'

/** Divide las secciones de una canción en diapositivas legibles para pantalla grande. */
export function packSong(
  song: Song,
  settings: Settings,
  /** Recibe cada línea con el índice de la diapositiva que la contendrá. */
  onLine?: (line: string, slideIndex: number) => void,
): Slide[] {
  const slides: Slide[] = []
  for (const section of song.sections) {
    let bucket: string[] = []
    const flush = () => {
      if (!bucket.length) return
      slides.push({
        id: uid('s-'),
        kind: 'lyrics',
        title: song.title,
        caption: section.label,
        section: section.label,
        lines: [...bucket],
        backgroundId: song.backgroundId,
        fontSize: song.fontSize,
        overlayStyle: song.overlayStyle,
        fontFamily: song.fontFamily,
      })
      bucket = []
    }

    for (const raw of section.lines) {
      const line = raw.trim()
      if (!line) {
        flush()
        continue
      }
      const tooLong = line.length > settings.maxCharsPerLine
      if (bucket.length >= settings.maxLinesPerSlide || tooLong) flush()
      bucket.push(line)
      onLine?.(line, slides.length)
      if (tooLong) flush()
    }
    flush()
  }
  return slides
}

export function verseKey(book: string, chapter: number, verse: number): string {
  return `${book}:${chapter}:${verse}`
}

/** Crea una diapositiva por versículo, con la segunda versión opcional. */
export function buildPassageSlides(
  bookId: string,
  bookName: string,
  chapter: number,
  from: number,
  to: number,
  primary: BibleModule,
  secondary?: BibleModule | null,
): Slide[] {
  const slides: Slide[] = []
  for (let v = from; v <= to; v++) {
    const key = verseKey(bookId, chapter, v)
    const text = primary.verses[key] || '(versículo no disponible en esta versión)'
    const other = secondary?.verses[key]
    slides.push({
      id: uid('b-'),
      kind: 'bible',
      title: `${bookName} ${chapter}`,
      caption: `${bookName} ${chapter}:${v}`,
      lines: text.split('\n').filter(Boolean),
      secondaryLines: other ? other.split('\n').filter(Boolean) : undefined,
      fontSize: primary.fontSize,
      overlayStyle: primary.overlayStyle,
      fontFamily: primary.fontFamily,
    })
  }
  return slides
}

export function searchVerses(module: BibleModule, query: string, limit = 40): Array<{ key: string; text: string }> {
  const q = query.trim().toLowerCase()
  if (q.length < 2) return []
  const found: Array<{ key: string; text: string }> = []
  for (const [key, text] of Object.entries(module.verses)) {
    if (text.toLowerCase().includes(q)) found.push({ key, text })
    if (found.length >= limit) break
  }
  return found
}
