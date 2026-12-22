import { useEffect, useMemo, useRef, useState } from 'react'
import { BookOpen, ChevronDown, Ear, Heart, ListPlus, Lock, Play, Search, Upload, X } from 'lucide-react'
import { BIBLE_BOOKS, CHAPTER_VERSE_OVERRIDES } from '../../shared/seed'
import { buildPassageSlides, searchVerses } from '../../shared/slides'
import type { BibleCategory, ContentTheme, OverlayStyle, Slide } from '../../shared/types'
import { useApp } from '../context/AppContext'
import { Btn, Field, cx, inputClass } from './ui'
import { DetectarLetrasDialog } from './DetectarLetrasDialog'
import { SeguirLecturaPanel } from './SeguirLecturaPanel'

interface Props {
  onSend: (slide: Slide) => void
  onAdd: (title: string, slides: Slide[], sourceId?: string, backgroundId?: string) => void
}

const CATEGORY: Record<BibleCategory, string> = {
  law: 'bg-[#4a3728] border-[#8a6849] text-[#e8d5bd]',
  history: 'bg-[#5b3a20] border-[#a26a38] text-[#f5dcc0]',
  poetry: 'bg-[#6b2f2c] border-[#a84e48] text-[#ffd9d4]',
  prophets: 'bg-[#3f3169] border-[#6d58aa] text-[#ded4ff]',
  gospels: 'bg-[#17456f] border-[#2f78bd] text-[#d3ebff]',
  epistles: 'bg-[#17514f] border-[#2d918b] text-[#ccf4ef]',
  revelation: 'bg-[#2c6338] border-[#4fa263] text-[#d6f7dc]',
}

const SELECT =
  'h-8 rounded bg-cab-950 px-2 pr-6 text-[11px] text-slate-100 outline-none ring-1 ring-cab-600 focus:ring-accent-500'

function readList(key: string): string[] {
  try {
    return JSON.parse(localStorage.getItem(key) ?? '[]') as string[]
  } catch {
    return []
  }
}

/**
 * Vista Biblia con el esquema de cuadrículas: libros por categorías, capítulos y
 * versículos a la derecha; lectura grande y proyección directa a la izquierda.
 */
export function BibleTab({ onSend, onAdd }: Props) {
  const { data, setData, loadBible, ready } = useApp()

  const lastReading = data.settings.bibleLast
  const preferredTranslation =
    lastReading?.translationId && data.bibles.some((b) => b.id === lastReading.translationId)
      ? lastReading.translationId
      : data.bibles.find((b) => b.id === 'rvr1960')?.id ?? data.bibles[0]?.id ?? 'rvr1960'

  const [primaryId, setPrimaryId] = useState(preferredTranslation)
  const [loadingBible, setLoadingBible] = useState(false)
  const [bookId, setBookId] = useState(lastReading?.bookId ?? 'genesis')
  const [chapter, setChapter] = useState(lastReading?.chapter ?? 1)
  const [verse, setVerse] = useState(lastReading?.verse ?? 1)
  const [favorites, setFavorites] = useState<string[]>(() => readList('cps-bible-favorites'))
  const [query, setQuery] = useState('')
  const [results, setResults] = useState<Array<{ key: string; text: string }>>([])
  const [searched, setSearched] = useState(false)
  const [bgId, setBgId] = useState('')

  // «Seguir lectura»: función inteligente con la misma licencia que
  // «Detectar letras» (settings.licenseDetectarLetras).
  const [seguirLecturaActive, setSeguirLecturaActive] = useState(false)
  const [seguirLecturaOpen, setSeguirLecturaOpen] = useState(false)
  const [seguirLecturaNotice, setSeguirLecturaNotice] = useState<string | null>(null)
  const [seguirPanelOpen, setSeguirPanelOpen] = useState(false)
  const [manualNonce, setManualNonce] = useState(0)
  const bumpManual = () => setManualNonce((n) => n + 1)

  useEffect(() => {
    let cancelled = false
    window.electronAPI
      .licenseStatus()
      .then((result) => {
        if (!cancelled) setSeguirLecturaActive(result.ok)
      })
      .catch(() => {})
    return () => {
      cancelled = true
    }
  }, [])

  const onSeguirLectura = () => {
    if (!seguirLecturaActive) {
      setSeguirLecturaOpen(true)
      return
    }
    setSeguirPanelOpen((open) => !open)
  }

  const onSeguirLecturaActivated = (code: string) => {
    setSeguirLecturaActive(true)
    setData((current) => ({
      ...current,
      settings: { ...current.settings, licenseDetectarLetras: code },
    }))
  }

  // Al terminar de cargar el perfil guardado, retoma exactamente la última lectura.
  const restored = useRef(false)
  useEffect(() => {
    if (!ready || restored.current) return
    restored.current = true
    const last = data.settings.bibleLast
    if (!last) return
    if (data.bibles.some((bible) => bible.id === last.translationId)) setPrimaryId(last.translationId)
    setBookId(last.bookId)
    setChapter(last.chapter)
    setVerse(last.verse)
  }, [ready, data.settings.bibleLast, data.bibles])

  const book = BIBLE_BOOKS.find((b) => b.id === bookId) ?? BIBLE_BOOKS[0]
  const primary = data.bibles.find((b) => b.id === primaryId) ?? data.bibles[0]!
  const bibleTheme = data.settings.themes.bible
  const patchBibleTheme = (patch: Partial<ContentTheme>) =>
    setData((d) => ({
      ...d,
      settings: { ...d.settings, themes: { ...d.settings.themes, bible: { ...d.settings.themes.bible, ...patch } } },
    }))

  // La última lectura se guarda en los ajustes: al salir y volver a la Biblia
  // (o al reiniciar la app) se retoma donde el operador la dejó.
  useEffect(() => {
    setData((d) => {
      const current = d.settings.bibleLast
      if (
        current &&
        current.translationId === primaryId &&
        current.bookId === bookId &&
        current.chapter === chapter &&
        current.verse === verse
      ) {
        return d
      }
      return {
        ...d,
        settings: {
          ...d.settings,
          bibleLast: { translationId: primaryId, bookId, chapter, verse },
        },
      }
    })
  }, [primaryId, bookId, chapter, verse, setData])

  useEffect(() => {
    if (!data.bibles.some((b) => b.id === primaryId)) setPrimaryId(data.bibles[0]?.id ?? 'rv1909')
  }, [data.bibles, primaryId])

  // El texto de cada traducción se carga bajo demanda la primera vez que se elige.
  const primaryModule = data.bibles.find((b) => b.id === primaryId)
  useEffect(() => {
    if (!primaryModule || Object.keys(primaryModule.verses).length > 0) return
    let cancelled = false
    setLoadingBible(true)
    void loadBible(primaryId).finally(() => {
      if (!cancelled) setLoadingBible(false)
    })
    return () => {
      cancelled = true
    }
  }, [primaryId, primaryModule, loadBible])

  useEffect(() => localStorage.setItem('cps-bible-favorites', JSON.stringify(favorites)), [favorites])

  const verses = useMemo(() => {
    const prefix = `${book.id}:${chapter}:`
    const found: Array<{ n: number; text: string }> = []
    for (const [key, text] of Object.entries(primary.verses)) {
      if (!key.startsWith(prefix)) continue
      const n = Number(key.slice(prefix.length))
      if (Number.isFinite(n) && n > 0 && text) found.push({ n, text })
    }
    found.sort((a, b) => a.n - b.n)
    if (found.length) return found
    const fallback = CHAPTER_VERSE_OVERRIDES[`${book.id}:${chapter}`] ?? 0
    return Array.from({ length: fallback }, (_, i) => ({ n: i + 1, text: '' }))
  }, [primary, book.id, chapter])

  const selected = verses.find((v) => v.n === verse) ?? null
  const currentKey = `${book.id}:${chapter}:${verse}`
  const hasText = Boolean(selected?.text)

  useEffect(() => {
    if (verse > verses.length && verses.length) setVerse(verses.length)
  }, [verses.length, verse])

  const slideFor = (n: number): Slide => {
    const slide = buildPassageSlides(book.id, book.name, chapter, n, n, primary, null)[0]
    return { ...slide, backgroundId: bgId || undefined }
  }

  const sendVerse = (n: number) => {
    const target = verses.find((v) => v.n === n)
    if (!target?.text) return
    onSend(slideFor(n))
  }

  const sendRef = useRef(sendVerse)
  sendRef.current = sendVerse
  const verseRef = useRef(verse)
  verseRef.current = verse

  const gotoBook = (id: string) => {
    const next = BIBLE_BOOKS.find((b) => b.id === id)
    if (!next) return
    setBookId(id)
    setChapter(1)
    setVerse(1)
    setResults([])
    setSearched(false)
  }

  const gotoChapter = (value: number) => {
    setChapter(Math.min(book.chapters, Math.max(1, value)))
    setVerse(1)
    setResults([])
    setSearched(false)
  }

  const selectRef = (key: string) => {
    const [bk, ch, vs] = key.split(':')
    const found = BIBLE_BOOKS.find((b) => b.id === bk)
    if (!found) return
    setBookId(found.id)
    setChapter(Math.min(found.chapters, Math.max(1, Number(ch) || 1)))
    setVerse(Math.max(1, Number(vs) || 1))
    setResults([])
    setSearched(false)
  }

  const runSearch = () => {
    const input = query.trim()
    if (!input) return
    const match = /^(.+?)\s+(\d+)\s*:?\s*(\d*)$/.exec(input)
    if (match) {
      const needle = match[1].toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '')
      const found = BIBLE_BOOKS.find((b) => {
        const name = b.name.toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '')
        return name === needle || b.abbr.toLowerCase() === needle || name.startsWith(needle)
      })
      if (found) {
        setBookId(found.id)
        setChapter(Math.min(Number(match[2]), found.chapters))
        setVerse(Math.max(1, Number(match[3] || 1)))
        setQuery('')
        setResults([])
        setSearched(false)
        return
      }
    }
    setResults(searchVerses(primary, input, 30))
    setSearched(true)
  }

  const refresh = () => {
    setQuery('')
    setResults([])
    setSearched(false)
  }

  const toggleFavorite = () => {
    setFavorites((f) => (f.includes(currentKey) ? f.filter((r) => r !== currentKey) : [currentKey, ...f]))
  }

  // Flechas: mover la selección. Enter: proyectar. No envía nada por accidente.
  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      const target = event.target as HTMLElement | null
      if (target && (target.tagName === 'INPUT' || target.tagName === 'TEXTAREA' || target.tagName === 'SELECT' || target.isContentEditable)) return
      if (event.key === 'ArrowDown' || event.key === 'ArrowUp') {
        event.preventDefault()
        const delta = event.key === 'ArrowDown' ? 1 : -1
        bumpManual(); setVerse((current) => Math.min(verses.length, Math.max(1, current + delta)))
      } else if (event.key === 'Enter') {
        event.preventDefault()
        sendRef.current(verseRef.current)
      }
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [verses.length])

  const importFullBible = async () => {
    if (!window.electronAPI) return
    const imported = await window.electronAPI.biblePick()
    if (!imported) return
    setData((d) => ({ ...d, bibles: [imported, ...d.bibles.filter((b) => b.id !== imported.id)] }))
    setPrimaryId(imported.id)
    setVerse(1)
  }

  const labelFor = (key: string) => {
    const [bk, ch, vs] = key.split(':')
    const found = BIBLE_BOOKS.find((b) => b.id === bk)
    return `${found?.abbr ?? bk} ${ch}:${vs}`
  }

  const chapterHasNoText = verses.length > 0 && verses.every((v) => !v.text)

  return (
    <div className="grid h-full min-h-0 min-w-0 grid-cols-1 bg-cab-950 text-slate-200 lg:grid-cols-[minmax(0,1fr)_minmax(380px,44%)]">
      {/* ---------- Izquierda: lectura y proyección ---------- */}
      <section className="flex min-h-0 min-w-0 flex-col">
        <header className="shrink-0 border-b border-cab-700 bg-cab-900 px-3 py-2">
          <div className="mb-2 flex flex-wrap items-center gap-2">
            <BookOpen size={16} className="shrink-0 text-accent-400" />
            <span className="text-sm font-bold text-slate-100">Biblia</span>
            <span className="ml-1 truncate text-lg font-bold text-white">
              {book.name} {chapter}
            </span>
            <span className="hidden text-[11px] text-slate-400 sm:inline">{primary.name}</span>
            <div className="ml-auto flex min-w-0 flex-wrap items-center justify-end gap-1.5">
              <div className="relative">
                <select
                  value={primaryId}
                  onChange={(e) => {
                    setPrimaryId(e.target.value)
                    setVerse(1)
                    refresh()
                  }}
                  className={cx(SELECT, 'w-[150px] min-[1400px]:w-[190px]')}
                  title="Traducción"
                >
                  {data.bibles.map((b) => (
                    <option key={b.id} value={b.id}>{b.abbr ? `${b.abbr} · ${b.name}` : b.name}</option>
                  ))}
                </select>
                <ChevronDown size={11} className="pointer-events-none absolute right-1.5 top-2.5 text-slate-400" />
              </div>
              <Btn className="h-8 text-[11px]" onClick={() => void importFullBible()} title="Importar una traducción completa en JSON">
                <Upload size={12} /> <span className="hidden min-[1400px]:inline">Importar</span>
              </Btn>
              <Btn
                className="h-8 text-xs"
                onClick={onSeguirLectura}
                title={
                  seguirLecturaActive
                    ? 'Seguir la lectura bíblica por voz y avanzar los versículos automáticamente'
                    : 'Función de apoyo: se habilita con una ofrenda mínima de US$25'
                }
              >
                {seguirLecturaActive ? <Ear size={12} /> : <Lock size={12} />}
                Seguir lectura
                {!seguirLecturaActive && (
                  <span className="rounded bg-accent-500/15 px-1.5 py-0.5 text-[11px] font-bold text-accent-300">
                    Apoyo US$25
                  </span>
                )}
              </Btn>
            </div>
          </div>

          <div className="relative">
            <Search size={13} className="pointer-events-none absolute left-2 top-2.5 text-slate-400" />
            <input
              className={cx(inputClass, 'h-8 pl-7 text-[11px]')}
              placeholder="Ir a una referencia (Juan 3:16) o buscar texto…"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              onKeyDown={(e) => e.key === 'Enter' && runSearch()}
            />
            {query && (
              <button
                type="button"
                onClick={refresh}
                className="absolute right-1.5 top-1.5 rounded p-1 text-slate-400 hover:bg-cab-800 hover:text-slate-200"
                aria-label="Limpiar" title="Limpiar"
              >
                <X size={12} />
              </button>
            )}
          </div>
        </header>

        {seguirPanelOpen && seguirLecturaActive && (
          <SeguirLecturaPanel
            verseTexts={verses.map((v) => v.text)}
            currentVerse={verse}
            manualNonce={manualNonce}
            onGoToVerse={(n) => {
              setVerse(n)
              sendVerse(n)
            }}
            onNextChapter={() => {
              if (chapter < book.chapters) {
                setChapter(chapter + 1)
                setVerse(1)
              }
            }}
            onClose={() => setSeguirPanelOpen(false)}
          />
        )}

        {seguirLecturaNotice && (
          <div className="flex shrink-0 items-center gap-2 border-b border-cab-700 bg-cab-900 px-3 py-2 text-xs text-slate-200">
            <Ear size={13} className="shrink-0 text-accent-400" />
            <span className="min-w-0 flex-1">{seguirLecturaNotice}</span>
            <Btn className="h-7 px-2" onClick={() => setSeguirLecturaNotice(null)} title="Cerrar aviso">
              <X size={12} />
            </Btn>
          </div>
        )}

        <div className="min-h-0 flex-1 overflow-auto px-4 py-3">
          <div className="mx-auto max-w-4xl">
            {results.length > 0 && (
              <div className="mb-3 overflow-hidden rounded-lg border border-accent-500/40 bg-cab-900">
                <div className="flex items-center justify-between border-b border-cab-700 px-3 py-1.5">
                  <span className="text-[11px] font-bold uppercase tracking-wider text-accent-400">
                    Resultados ({results.length})
                  </span>
                  <button type="button" onClick={refresh} className="rounded p-0.5 text-slate-400 hover:text-slate-200">
                    <X size={13} />
                  </button>
                </div>
                <div className="max-h-64 overflow-auto">
                  {results.map((r) => (
                    <button
                      key={r.key}
                      type="button"
                      onClick={() => selectRef(r.key)}
                      className="flex w-full gap-2 border-b border-cab-800 px-3 py-2 text-left last:border-0 hover:bg-cab-800"
                    >
                      <span className="w-16 shrink-0 text-[11px] font-bold text-accent-400">{labelFor(r.key)}</span>
                      <span className="line-clamp-2 text-[12px] leading-5 text-slate-300">{r.text}</span>
                    </button>
                  ))}
                </div>
              </div>
            )}

            {searched && results.length === 0 && (
              <div className="mb-3 rounded-lg border border-cab-700 bg-cab-900 px-3 py-2 text-[12px] text-slate-400">
                No se encontró “{query.trim()}” en {primary.name}.
              </div>
            )}

            {loadingBible && (
              <div className="mb-3 rounded-lg border border-accent-500/40 bg-accent-500/10 px-3 py-2 text-[12px] text-accent-200">
                Cargando {primary.name}…
              </div>
            )}

            {chapterHasNoText && !loadingBible && (
              <div className="mb-3 rounded-lg border border-amber-500/40 bg-amber-500/10 px-3 py-2 text-[12px] text-amber-200">
                Esta traducción no incluye {book.name} {chapter}. Elige otra traducción arriba para leer el texto completo.
              </div>
            )}

            <div className="space-y-0.5">
              {verses.map((v) => (
                <button
                  key={v.n}
                  type="button"
                  onClick={() => { bumpManual(); setVerse(v.n) }}
                  onDoubleClick={() => { bumpManual(); sendVerse(v.n) }}
                  className={cx(
                    'flex w-full items-start gap-3 rounded-lg px-3 py-2.5 text-left transition-colors',
                    verse === v.n ? 'bg-accent-500/15 ring-1 ring-inset ring-accent-500/40' : 'hover:bg-cab-800/70',
                  )}
                >
                  <span
                    className={cx(
                      'w-7 shrink-0 pt-0.5 text-right text-[12px] font-bold',
                      verse === v.n ? 'text-accent-400' : 'text-slate-400',
                    )}
                  >
                    {v.n}
                  </span>
                  <span className={cx('text-[16px] leading-8', verse === v.n ? 'text-white' : 'text-slate-200')}>
                    {v.text || <em className="text-[13px] text-slate-500">Sin texto en esta traducción</em>}
                  </span>
                </button>
              ))}
            </div>

            {verses.length === 0 && (
              <div className="flex h-40 flex-col items-center justify-center gap-1 text-[12px] text-slate-400">
                <BookOpen size={22} />
                Esta traducción no contiene {book.name} {chapter}.
              </div>
            )}
          </div>
        </div>

        <div className="shrink-0 border-t border-cab-700 bg-cab-900 px-3 py-2">
          <details>
            <summary className="cursor-pointer text-[11px] font-bold uppercase tracking-wide text-slate-400">Tema de la Biblia</summary>
            <div className="mt-2 grid grid-cols-2 gap-2 sm:grid-cols-4">
              <Field label="Fuente">
                <select className={inputClass} value={bibleTheme.fontFamily} onChange={(e) => patchBibleTheme({ fontFamily: e.target.value })}>
                  <option value="Inter, system-ui, sans-serif">Inter</option>
                  <option value="Georgia, serif">Georgia</option>
                  <option value="'Times New Roman', serif">Times New Roman</option>
                  <option value="Arial, sans-serif">Arial</option>
                  <option value="'Trebuchet MS', sans-serif">Trebuchet</option>
                  <option value="'Courier New', monospace">Courier</option>
                </select>
              </Field>
              <Field label={`Tamaño: ${bibleTheme.fontSize.toFixed(1)}`}>
                <input type="range" min={2.5} max={7} step={0.1} value={bibleTheme.fontSize} onChange={(e) => patchBibleTheme({ fontSize: Number(e.target.value) })} />
              </Field>
              <div>
                <div className="mb-1 text-[11px] font-bold uppercase tracking-wide text-slate-400">Contraste</div>
                <div className="grid grid-cols-3 gap-1">
                  {(['shadow','outline','box'] as OverlayStyle[]).map((style) => (
                    <Btn key={style} className="px-1 text-[11px]" active={bibleTheme.overlayStyle === style} onClick={() => patchBibleTheme({ overlayStyle: style })}>
                      {style === 'shadow' ? 'Sombra' : style === 'outline' ? 'Contorno' : 'Caja'}
                    </Btn>
                  ))}
                </div>
              </div>
              <Field label="Fondo del tema">
                <select
                  className={inputClass}
                  value={bibleTheme.backgroundId ?? ''}
                  onChange={(e) => patchBibleTheme({ backgroundId: e.target.value || null })}
                >
                  <option value="">Fondo global</option>
                  {data.backgrounds.map((bg) => (
                    <option key={bg.id} value={bg.id}>{bg.name}</option>
                  ))}
                </select>
              </Field>
            </div>
            {primary.copyright && (
              <p className="mt-2 border-t border-cab-700 pt-2 text-[11px] leading-relaxed text-slate-500">
                {primary.copyright}
              </p>
            )}
          </details>
        </div>
        <footer className="flex shrink-0 flex-wrap items-center gap-2 border-t border-cab-700 bg-cab-900 px-3 py-2">
          <div className="min-w-0">
            <div className="text-[11px] font-bold uppercase tracking-wider text-slate-400">Seleccionado</div>
            <div className="truncate text-sm font-bold text-white">
              {book.name} {chapter}:{verse}
            </div>
          </div>
          <select
             className={cx(inputClass, 'h-10 w-44')}
             value={bgId}
             onChange={(e) => setBgId(e.target.value)}
             title="Fondo para este pasaje"
           >
             <option value="">Sin fondo (global)</option>
             {data.backgrounds.map((bg) => (
               <option key={bg.id} value={bg.id}>{bg.name}</option>
             ))}
           </select>
           <div className="ml-auto flex flex-wrap items-center justify-end gap-2">
            <Btn
              variant="subtle"
              className="h-10"
              active={favorites.includes(currentKey)}
              onClick={toggleFavorite}
              title="Guardar en favoritos"
            >
              <Heart size={15} /> Favorito
            </Btn>
            <Btn className="h-10" disabled={!hasText} onClick={() => onAdd(`${book.name} ${chapter}:${verse}`, [slideFor(verse)], undefined, bgId || undefined)}>
              <ListPlus size={15} /> Añadir
            </Btn>
            <Btn variant="primary" className="h-10 px-6 text-sm" disabled={!hasText} onClick={() => sendVerse(verse)}>
              <Play size={16} /> Proyectar
            </Btn>
          </div>
        </footer>
      </section>

      {/* ---------- Derecha: libros, capítulos y versículos en cuadrícula ---------- */}
      <aside className="flex max-h-[46vh] min-h-0 flex-col border-t border-cab-700 bg-cab-900 lg:max-h-none lg:border-l lg:border-t-0">
        <div className="flex h-8 shrink-0 items-center justify-between border-b border-cab-700 bg-cab-950 px-2">
          <span className="text-[11px] font-bold uppercase tracking-wider text-slate-400">Libros</span>
          <span className="truncate text-[11px] text-slate-400">{book.name}</span>
        </div>

        {favorites.length > 0 && (
          <div className="flex shrink-0 items-center gap-1 overflow-x-auto border-b border-cab-700 px-2 py-1.5">
            <Heart size={11} className="shrink-0 text-accent-400" />
            {favorites.slice(0, 15).map((key) => (
              <button
                key={key}
                type="button"
                onClick={() => selectRef(key)}
                className="shrink-0 rounded-full bg-cab-800 px-2 py-0.5 text-[11px] text-slate-300 hover:bg-accent-500/20 hover:text-accent-400"
              >
                {labelFor(key)}
              </button>
            ))}
          </div>
        )}

        <div className="min-h-0 flex-1 overflow-auto p-2">
          <div className="grid grid-cols-5 gap-1 sm:grid-cols-6 xl:grid-cols-8 2xl:grid-cols-9">
            {BIBLE_BOOKS.map((b) => (
              <button
                key={b.id}
                type="button"
                onClick={() => gotoBook(b.id)}
                className={cx(
                  'flex h-11 flex-col items-center justify-center rounded border text-center transition-transform',
                  CATEGORY[b.category],
                  book.id === b.id && 'ring-2 ring-accent-400 ring-offset-1 ring-offset-cab-950',
                )}
                title={`${b.name} · ${b.chapters} capítulos`}
              >
                <span className="text-[11px] font-bold leading-none">{b.abbr}</span>
                <span className="mt-0.5 max-w-full truncate px-0.5 text-[11px] leading-none opacity-80">{b.name}</span>
              </button>
            ))}
          </div>
        </div>

        <div className="grid shrink-0 grid-cols-2 gap-2 border-t border-cab-700 p-2">
          <div>
            <div className="mb-1 flex items-center justify-between text-[11px] font-bold uppercase tracking-wide text-slate-400">
              <span>Capítulo</span>
              <span className="text-slate-500">{chapter}/{book.chapters}</span>
            </div>
            <div className="grid max-h-28 grid-cols-8 gap-0.5 overflow-auto pr-0.5">
              {Array.from({ length: book.chapters }, (_, i) => i + 1).map((n) => (
                <button
                  key={n}
                  type="button"
                  onClick={() => gotoChapter(n)}
                  className={cx(
                    'h-6 rounded border text-[11px]',
                    n === chapter
                      ? 'border-accent-500 bg-accent-500/20 font-bold text-accent-400'
                      : 'border-cab-700 bg-cab-800 text-slate-400 hover:bg-cab-700',
                  )}
                >
                  {n}
                </button>
              ))}
            </div>
          </div>

          <div>
            <div className="mb-1 flex items-center justify-between text-[11px] font-bold uppercase tracking-wide text-slate-400">
              <span>Versículo</span>
              <span className="text-slate-500">{verse}/{verses.length}</span>
            </div>
            <div className="grid max-h-28 grid-cols-8 gap-0.5 overflow-auto pr-0.5">
              {verses.map((v) => (
                <button
                  key={v.n}
                  type="button"
                  onClick={() => { bumpManual(); setVerse(v.n) }}
                  onDoubleClick={() => { bumpManual(); sendVerse(v.n) }}
                  className={cx(
                    'h-6 rounded border text-[11px]',
                    v.n === verse
                      ? 'border-accent-500 bg-[#1d5fa8] font-bold text-white'
                      : 'border-cab-700 bg-cab-800 text-slate-400 hover:bg-cab-700',
                  )}
                >
                  {v.n}
                </button>
              ))}
            </div>
          </div>
        </div>
      </aside>
      <DetectarLetrasDialog
        open={seguirLecturaOpen}
        onClose={() => setSeguirLecturaOpen(false)}
        onActivated={onSeguirLecturaActivated}
      />
    </div>
  )
}
