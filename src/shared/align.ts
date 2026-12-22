/**
 * Alineación de texto escuchado contra texto conocido.
 *
 * Lo usan las dos funciones inteligentes:
 *  - «Detectar letras»: empareja la transcripción de una secuencia contra la
 *    letra real de la canción y devuelve el tiempo de inicio de cada línea.
 *  - «Seguir lectura»: empareja lo que se va escuchando contra los versículos
 *    del pasaje abierto y decide si hay confianza para avanzar.
 *
 * Todo es puro y sin dependencias para poder probarlo con tests sintéticos.
 */

export interface HeardWord {
  /** Palabra tal como la transcribió Whisper. */
  text: string
  startMs: number
  endMs: number
}

export interface AlignedLine {
  lineIndex: number
  /** Tiempo de inicio detectado; null si no se localizó con confianza. */
  startMs: number | null
  /** 0..1: proporción de palabras de la línea emparejadas. */
  confidence: number
  /** true si el tiempo se estimó entre dos líneas vecinas localizadas. */
  estimated?: boolean
}

/** Minúsculas, sin acentos ni puntuación: "¡Gloria!" -> "gloria". */
export function normalizeWord(raw: string): string {
  return raw
    .toLowerCase()
    .replace(/ñ/g, '\u0001')
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .replace(/[^a-z0-9\u0001]/g, '')
    .replace(/\u0001/g, 'ñ')
}

export function tokenize(text: string): string[] {
  return text
    .split(/\s+/)
    .map(normalizeWord)
    .filter((word) => word.length > 0)
}

/** Similitud 0..1 entre dos palabras normalizadas (1 = idénticas). */
export function wordSimilarity(a: string, b: string): number {
  if (!a || !b) return 0
  if (a === b) return 1
  // Prefijo común largo: "gloria"/"glorioso", errores típicos del canto.
  let prefix = 0
  const maxPrefix = Math.min(a.length, b.length)
  while (prefix < maxPrefix && a[prefix] === b[prefix]) prefix++
  if (prefix >= 4 && prefix >= Math.min(a.length, b.length) - 1) return 0.8
  // Distancia de edición acotada para palabras cortas con un error.
  if (Math.abs(a.length - b.length) <= 1 && a.length >= 4) {
    let diffs = Math.abs(a.length - b.length)
    const len = Math.min(a.length, b.length)
    for (let i = 0; i < len; i++) if (a[i] !== b[i]) diffs++
    if (diffs <= 1) return 0.7
  }
  return 0
}

interface RefWord {
  word: string
  lineIndex: number
  /** Posición dentro de la línea (0 = primera palabra). */
  posInLine: number
}

/**
 * Alinea la transcripción contra la letra completa con Needleman-Wunsch.
 * La letra es la referencia: cada palabra de la letra se empareja (o no) con
 * una palabra escuchada, en orden, tolerando palabras perdidas, inventadas y
 * errores de reconocimiento. Las repeticiones de coro funcionan porque la
 * alineación es secuencial sobre la letra aplanada tal como se canta.
 */
export function alignLyrics(lines: string[], heard: HeardWord[]): AlignedLine[] {
  const ref: RefWord[] = []
  lines.forEach((line, lineIndex) => {
    tokenize(line).forEach((word, posInLine) => ref.push({ word, lineIndex, posInLine }))
  })
  const heardNorm = heard.map((w) => normalizeWord(w.text)).filter(Boolean)
  const heardKept = heard.filter((w) => normalizeWord(w.text))
  if (!ref.length || !heardNorm.length) {
    return lines.map((_, lineIndex) => ({ lineIndex, startMs: null, confidence: 0 }))
  }

  const n = ref.length
  const m = heardNorm.length
  const GAP_REF = -0.6 // palabra de la letra no escuchada
  const GAP_HEARD = -0.35 // palabra escuchada que no está en la letra
  // DP con dos filas de puntaje + matriz de dirección para reconstruir.
  const dir = new Uint8Array((n + 1) * (m + 1)) // 0 diag, 1 arriba (palabra de letra sin escuchar), 2 izquierda (palabra escuchada extra)
  let prev = new Float32Array(m + 1)
  let curr = new Float32Array(m + 1)
  for (let j = 1; j <= m; j++) {
    prev[j] = prev[j - 1] + GAP_HEARD // solo palabras escuchadas
    dir[j] = 2
  }
  for (let i = 1; i <= n; i++) {
    curr[0] = prev[0] + GAP_REF
    dir[i * (m + 1)] = 1
    for (let j = 1; j <= m; j++) {
      const sim = wordSimilarity(ref[i - 1].word, heardNorm[j - 1])
      const diag = prev[j - 1] + (sim > 0 ? 1 + sim : -1)
      const up = prev[j] + GAP_REF
      const left = curr[j - 1] + GAP_HEARD
      let best = diag
      let d = 0
      if (up > best) {
        best = up
        d = 1
      }
      if (left > best) {
        best = left
        d = 2
      }
      curr[j] = best
      dir[i * (m + 1) + j] = d
    }
    const swap = prev
    prev = curr
    curr = swap
  }

  // Reconstrucción: para cada palabra de referencia, su palabra escuchada.
  const matchedHeard = new Int32Array(n).fill(-1)
  const matchedSim = new Float32Array(n)
  let i = n
  let j = m
  while (i > 0 || j > 0) {
    const d = i === 0 ? 2 : j === 0 ? 1 : dir[i * (m + 1) + j]
    if (d === 0) {
      const sim = wordSimilarity(ref[i - 1].word, heardNorm[j - 1])
      if (sim > 0) {
        matchedHeard[i - 1] = j - 1
        matchedSim[i - 1] = sim
      }
      i--
      j--
    } else if (d === 1) {
      i--
    } else {
      j--
    }
  }

  // Por línea: confianza = palabras emparejadas / total; inicio = tiempo de la
  // primera palabra emparejada, retrocediendo por las no emparejadas del
  // principio según el ritmo medio de la línea. Sin confianza, sin tiempo.
  const byLine = new Map<number, { total: number; matched: Array<{ pos: number; startMs: number; sim: number }> }>()
  ref.forEach((rw, idx) => {
    let entry = byLine.get(rw.lineIndex)
    if (!entry) {
      entry = { total: 0, matched: [] }
      byLine.set(rw.lineIndex, entry)
    }
    entry.total++
    if (matchedHeard[idx] >= 0) {
      entry.matched.push({ pos: rw.posInLine, startMs: heardKept[matchedHeard[idx]].startMs, sim: matchedSim[idx] })
    }
  })

  // Sesgo medido con audio real (2026-12-22): los tiempos DTW de whisper.cpp
  // caen ~0,4 s tarde respecto al inicio real de cada línea; se adelanta el
  // cue 350 ms para que la letra entre con la voz, no después.
  const DTW_BIAS_MS = 350
  const placed: AlignedLine[] = lines.map((_, lineIndex) => {
    const entry = byLine.get(lineIndex)
    if (!entry || entry.total === 0) return { lineIndex, startMs: null, confidence: 0 }
    const confidence = entry.matched.length / entry.total
    if (confidence < 0.34 || entry.matched.length === 0) {
      return { lineIndex, startMs: null, confidence }
    }
    const first = entry.matched[0]
    let startMs = first.startMs
    if (first.pos > 0 && entry.matched.length > 1) {
      const last = entry.matched[entry.matched.length - 1]
      const span = Math.max(1, last.pos - first.pos)
      const perWord = Math.max(120, (last.startMs - first.startMs) / span)
      startMs = Math.max(0, Math.round(first.startMs - first.pos * perWord))
    }
    return { lineIndex, startMs: Math.max(0, startMs - DTW_BIAS_MS), confidence }
  })

  // Monotonía estricta: ningún cue puede quedar antes que el anterior
  // localizado (una repetición mal asignada no debe desordenar la secuencia).
  let floor = -1
  for (const line of placed) {
    if (line.startMs === null) continue
    if (line.startMs <= floor) {
      line.startMs = null
      line.confidence = Math.min(line.confidence, 0.3)
    } else {
      floor = line.startMs
    }
  }

  // Línea no escuchada entre dos localizadas: se estima su inicio repartiendo
  // el hueco según las palabras de cada línea (whisper a veces se salta una
  // línea entera en la mezcla; estimada entre anclas acierta a ~1 s, mucho
  // mejor que dejarla sin tiempo). Fuera de anclas no se inventa nada.
  const wordCounts = lines.map((line) => Math.max(1, tokenize(line).length))
  for (let i = 0; i < placed.length; i++) {
    if (placed[i].startMs !== null) continue
    let prevIdx = i - 1
    while (prevIdx >= 0 && placed[prevIdx].startMs === null) prevIdx--
    let nextIdx = i + 1
    while (nextIdx < placed.length && placed[nextIdx].startMs === null) nextIdx++
    if (prevIdx < 0 || nextIdx >= placed.length) continue
    const from = placed[prevIdx].startMs as number
    const to = placed[nextIdx].startMs as number
    if (to - from < 800) continue
    let before = 0
    let total = 0
    for (let k = prevIdx; k < nextIdx; k++) {
      total += wordCounts[k]
      if (k < i) before += wordCounts[k]
    }
    placed[i].startMs = Math.round(from + ((to - from) * before) / total)
    placed[i].estimated = true
  }
  return placed
}

/* ------------------------- Seguir lectura bíblica ------------------------ */

export interface PassageMatch {
  /** Índice del versículo donde va la lectura según lo escuchado. */
  verseIndex: number
  /** 0..1 */
  confidence: number
  /** Palabras consecutivas del final de lo escuchado que coinciden. */
  matchedTail: number
}

/**
 * Decide en qué versículo va la lectura a partir de las últimas palabras
 * escuchadas. Busca la mejor coincidencia de la cola de lo escuchado dentro
 * de una ventana de versículos alrededor del actual (nunca retrocede más de
 * uno ni salta más de tres) y solo devuelve confianza alta si la coincidencia
 * es clara y única.
 */
export function matchPassage(
  verses: string[],
  heardText: string,
  currentIndex: number,
): PassageMatch | null {
  const heard = tokenize(heardText)
  if (heard.length < 3 || verses.length === 0) return null
  const verseWords = verses.map(tokenize)
  // Flujo continuo de palabras del pasaje con su versículo.
  const stream: Array<{ word: string; verse: number }> = []
  verseWords.forEach((words, verse) => words.forEach((word) => stream.push({ word, verse })))
  if (!stream.length) return null

  const fromVerse = Math.max(0, currentIndex - 1)
  const toVerse = Math.min(verses.length - 1, currentIndex + 3)
  const tail = heard.slice(-14)
  let best: { score: number; verse: number; matched: number; endPos: number } | null = null
  let secondScore = 0

  for (let start = 0; start < stream.length; start++) {
    if (stream[start].verse < fromVerse) continue
    if (stream[start].verse > toVerse) break
    // Alinea la cola escuchada terminando cerca de `start + tail.length`.
    let score = 0
    let matched = 0
    for (let k = 0; k < tail.length; k++) {
      const pos = start + k
      if (pos >= stream.length) break
      const sim = wordSimilarity(stream[pos].word, tail[k])
      score += sim > 0 ? sim : -0.5
      if (sim >= 0.7) matched++
    }
    const endPos = Math.min(stream.length - 1, start + tail.length - 1)
    if (!best || score > best.score) {
      if (best) secondScore = Math.max(secondScore, best.score)
      best = { score, verse: stream[endPos].verse, matched, endPos }
    } else if (score > secondScore && Math.abs(start - (best.endPos - tail.length + 1)) > 3) {
      secondScore = score
    }
  }
  if (!best) return null
  const confidence = Math.max(0, Math.min(1, best.score / tail.length))
  // Exige coincidencia clara: mayoría de palabras y ventaja sobre la segunda.
  if (best.matched < Math.ceil(tail.length * 0.55)) return null
  if (best.score - secondScore < 1.2 && best.verse !== currentIndex) return null
  return { verseIndex: best.verse, confidence, matchedTail: best.matched }
}
