import { useEffect, useMemo, useRef, useState } from 'react'
import {
  Ban, BookOpen, Check, ChevronLeft, Copy, Image, ImagePlus, ListPlus, MonitorPlay, Music2, Play,
  Plus, Search, SkipBack, SkipForward, Sparkles, Timer, Video, X,
} from 'lucide-react'
import { BIBLE_BOOKS, CHAPTER_VERSE_OVERRIDES } from '../shared/seed'
import { buildPassageSlides, packSong, searchVerses } from '../shared/slides'
import type { ServiceItem, Slide, Song, SongSection } from '../shared/types'
import { clamp, uid } from '../shared/utils'
import { Btn, cx, inputClass } from './components/ui'
import { TimerControls } from './components/TimerControls'
import { formatPastedLyrics, parseSongText } from '../shared/lyrics'
import { useApp } from './context/AppContext'
import { useLiveState } from './hooks/useLiveState'
import { importMedia, importMediaPlaylist, type ImportKind } from './mediaImport'
import { mediaSrc } from './media'

type Tab = 'bible' | 'songs' | 'service' | 'media' | 'backgrounds'
type IndexStep = 'books' | 'chapters' | 'verses'
type PlayQueue = { slides: Slide[]; index: number; title: string }

const TABS: Array<{ id: Tab; label: string; icon: typeof BookOpen }> = [
  { id: 'bible', label: 'Biblia', icon: BookOpen },
  { id: 'songs', label: 'Canciones', icon: Music2 },
  { id: 'service', label: 'Servicio', icon: ListPlus },
  { id: 'media', label: 'Medios', icon: Sparkles },
  { id: 'backgrounds', label: 'Fondos', icon: Image },
]

const MEDIA_OPTIONS: Array<{ kind: ImportKind; label: string; hint: string; icon: typeof ImagePlus }> = [
  { kind: 'image', label: 'Imagen', hint: 'JPG, PNG', icon: ImagePlus },
  { kind: 'presentation', label: 'PowerPoint', hint: '.pptx', icon: MonitorPlay },
  { kind: 'video', label: 'Vídeo', hint: 'MP4, WEBM', icon: Video },
  { kind: 'audio', label: 'Audio', hint: 'MP3, WAV', icon: Music2 },
]

/** Interfaz de control remoto pensada para pantallas táctiles y móviles. */
export function MobileControlApp() {
  const { data, setData, loadBible } = useApp()
  const { live, updateLive } = useLiveState()

  const [tab, setTab] = useState<Tab>('bible')
  const [queue, setQueue] = useState<PlayQueue | null>(null)
  const [cursor, setCursor] = useState<{ item: number; slide: number } | null>(null)

  // Biblia
  const [primaryId, setPrimaryId] = useState(data.bibles[0]?.id ?? 'rv1909')
  const [bibleLoading, setBibleLoading] = useState(false)
  const [bibleBgId, setBibleBgId] = useState(data.activeBackgroundId ?? '')
  const [bookId, setBookId] = useState('genesis')
  const [chapter, setChapter] = useState(1)
  const [verse, setVerse] = useState(1)
  const [bibleQuery, setBibleQuery] = useState('')
  const [bibleResults, setBibleResults] = useState<Array<{ key: string; text: string }>>([])
  const [indexOpen, setIndexOpen] = useState(false)
  const [indexStep, setIndexStep] = useState<IndexStep>('books')

  // Canciones
  const [songQuery, setSongQuery] = useState('')
  const [activeTag, setActiveTag] = useState<string | null>(null)
  const [songId, setSongId] = useState<string | null>(null)
  const [selectedSongSlide, setSelectedSongSlide] = useState(0)
  const [pasteOpen, setPasteOpen] = useState(false)
  const [pasteText, setPasteText] = useState('')
  const [pasteMessage, setPasteMessage] = useState('')

  // Medios
  const [mediaBusy, setMediaBusy] = useState(false)
  const [mediaStatus, setMediaStatus] = useState('')
  const [timerOpen, setTimerOpen] = useState(false)

  // Un toque selecciona; dos toques seguidos proyectan. Funciona con ratón y pantalla táctil.
  const lastTap = useRef<{ key: string; time: number } | null>(null)
  const dualTap = (key: string, single: () => void, double: () => void) => () => {
    const now = Date.now()
    const previous = lastTap.current
    if (previous?.key === key && now - previous.time < 400) {
      lastTap.current = null
      double()
      return
    }
    lastTap.current = { key, time: now }
    single()
  }

  const book = BIBLE_BOOKS.find((b) => b.id === bookId) ?? BIBLE_BOOKS[0]
  const bible = data.bibles.find((b) => b.id === primaryId) ?? data.bibles[0]

  // El texto de cada traducción se carga bajo demanda la primera vez que se elige.
  useEffect(() => {
    if (!bible || Object.keys(bible.verses ?? {}).length > 0) return
    let cancelled = false
    setBibleLoading(true)
    void loadBible(bible.id).finally(() => {
      if (!cancelled) setBibleLoading(false)
    })
    return () => {
      cancelled = true
    }
  }, [bible, loadBible])

  const song = data.songs.find((s) => s.id === songId) ?? null
  const songSlides = useMemo(() => (song ? packSong(song, data.settings) : []), [song, data.settings])

  const activeSlide = queue
    ? queue.slides[queue.index] ?? null
    : cursor
      ? data.service[cursor.item]?.slides[cursor.slide] ?? null
      : null

  const mountedRef = useRef(false)
  useEffect(() => {
    // Al conectar el móvil no se borra lo que ya está proyectando en la PC.
    if (!mountedRef.current) {
      mountedRef.current = true
      return
    }
    const backgroundId = activeSlide?.backgroundId ?? data.activeBackgroundId ?? null
    const background = data.backgrounds.find((b) => b.id === backgroundId) ?? null
    updateLive({ slide: activeSlide, background })
  }, [activeSlide, data.activeBackgroundId, data.backgrounds, updateLive])

  useEffect(() => {
    const background = data.backgrounds.find((b) => b.id === data.activeBackgroundId) ?? null
    updateLive({ background })
  }, [data.activeBackgroundId, data.backgrounds, updateLive])

  useEffect(() => {
    // El control remoto no sobrescribe el logo ni los ajustes visuales de la PC.
    updateLive({ logoVisible: live.logoVisible })
  }, [live.logoVisible, updateLive])

  useEffect(() => {
    setSelectedSongSlide(0)
  }, [songId])

  const verses = useMemo(() => {
    const prefix = `${book.id}:${chapter}:`
    const found: Array<{ n: number; text: string }> = []
    for (const [key, text] of Object.entries(bible?.verses ?? {})) {
      if (!key.startsWith(prefix)) continue
      const n = Number(key.slice(prefix.length))
      if (Number.isFinite(n) && n > 0 && text) found.push({ n, text })
    }
    found.sort((a, b) => a.n - b.n)
    if (found.length) return found
    const fallback = CHAPTER_VERSE_OVERRIDES[`${book.id}:${chapter}`] ?? 0
    return Array.from({ length: fallback }, (_, i) => ({ n: i + 1, text: '' }))
  }, [bible, book.id, chapter])

  const selectedVerse = verses.find((v) => v.n === verse) ?? null

  useEffect(() => {
    if (verses.length && verse > verses.length) setVerse(verses.length)
  }, [verses.length, verse])

  useEffect(() => {
    setBibleBgId(data.activeBackgroundId ?? '')
  }, [data.activeBackgroundId])

  const slideForVerse = (n: number): Slide | null =>
    buildPassageSlides(book.id, book.name, chapter, n, n, bible, null)[0] ?? null

  const playQueue = (slides: Slide[], index: number, title: string) => {
    if (!slides.length) return
    setQueue({ slides, index: clamp(index, 0, slides.length - 1), title })
    setCursor(null)
  }

  const sendSlide = (slide: Slide | null) => {
    if (!slide) return
    playQueue([slide], 0, slide.caption || slide.title)
  }

  const addSlides = (title: string, slides: Slide[], sourceId?: string, backgroundId?: string) => {
    if (!slides.length) return
    const item: ServiceItem = {
      id: uid('i-'),
      type: slides[0].kind,
      title,
      sourceId,
      backgroundId,
      slides,
    }
    const index = data.service.length
    setData((d) => ({ ...d, service: [...d.service, item] }))
    setQueue(null)
    setCursor({ item: index, slide: 0 })
  }

  const addSlide = (title: string, slide: Slide) => addSlides(title, [slide])

  const playBibleVerse = (n: number) => {
    if (!bible) return
    const slides = verses.flatMap((v) => buildPassageSlides(book.id, book.name, chapter, v.n, v.n, bible, null))
    const index = verses.findIndex((v) => v.n === n)
    setVerse(n)
    playQueue(slides, index < 0 ? 0 : index, `${book.name} ${chapter}`)
  }

  const playSongSlide = (index: number) => {
    if (!song || !songSlides.length) return
    setSelectedSongSlide(index)
    playQueue(songSlides, index, song.title)
  }

  const move = (delta: 1 | -1) => {
    if (queue) {
      const next = queue.index + delta
      if (next >= 0 && next < queue.slides.length) {
        setQueue({ ...queue, index: next })
        return
      }
      if (!data.service.length) return
      setQueue(null)
      const item = delta > 0 ? 0 : data.service.length - 1
      const slide = delta > 0 ? 0 : Math.max(0, (data.service[item]?.slides.length ?? 1) - 1)
      setCursor({ item, slide })
      return
    }

    if (!data.service.length) return
    let item = cursor?.item ?? 0
    let slide = cursor?.slide ?? 0
    const count = data.service[item]?.slides.length ?? 0
    if (delta > 0) {
      if (slide + 1 < count) slide += 1
      else if (item + 1 < data.service.length) { item += 1; slide = 0 }
      else return
    } else {
      if (slide > 0) slide -= 1
      else if (item > 0) { item -= 1; slide = Math.max(0, (data.service[item]?.slides.length ?? 1) - 1) }
      else return
    }
    setCursor({ item, slide })
  }

  const showLogo = () => {
    setQueue(null)
    setCursor(null)
    updateLive({ slide: null, textVisible: true })
  }

  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        event.preventDefault()
        showLogo()
      }
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [showLogo])

  const playCurrent = () => {
    if (!activeSlide) {
      if (data.service.length) {
        setQueue(null)
        setCursor({ item: 0, slide: 0 })
      }
      return
    }
    if (!queue) sendSlide(activeSlide)
  }

  const runImport = async (kind: ImportKind) => {
    if (mediaBusy) return
    setMediaBusy(true)
    setMediaStatus('Importando…')
    try {
      const result = await importMedia(kind)
      if (!result) {
        setMediaStatus('Importación cancelada.')
        return
      }
      addSlides(result.title, result.slides)
      setMediaStatus(`${result.title}: ${result.slides.length} diapositiva(s) añadida(s).`)
      setTab('service')
    } catch (error) {
      setMediaStatus(`Error: ${String(error)}`)
    } finally {
      setMediaBusy(false)
    }
  }

  const runBibleSearch = () => {
    const input = bibleQuery.trim()
    if (!input || !bible) return
    const match = /^(.+?)\s+(\d+)\s*:?\s*(\d*)$/.exec(input)
    if (match) {
      const needle = match[1].toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '')
      const found = BIBLE_BOOKS.find((b) => {
        const name = b.name.toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '')
        return name === needle || b.abbr.toLowerCase() === needle || name.startsWith(needle)
      })
      if (found) {
        setBookId(found.id)
        setChapter(Math.min(found.chapters, Math.max(1, Number(match[2]))))
        setVerse(Math.max(1, Number(match[3] || 1)))
        setBibleQuery('')
        setBibleResults([])
        return
      }
    }
    setBibleResults(searchVerses(bible, input, 30))
  }

  const selectResult = (key: string) => {
    const [bk, ch, vs] = key.split(':')
    if (!BIBLE_BOOKS.some((b) => b.id === bk)) return
    setBookId(bk)
    setChapter(Number(ch) || 1)
    setVerse(Number(vs) || 1)
    setBibleResults([])
    setBibleQuery('')
    setIndexOpen(false)
  }

  const openIndex = (step: IndexStep = 'books') => {
    setIndexStep(step)
    setIndexOpen(true)
  }

  const filteredSongs = data.songs.filter((s) => {
    const q = songQuery.trim().toLowerCase()
    const matches = `${s.title} ${s.artist ?? ''} ${s.tags.join(' ')}`.toLowerCase().includes(q)
    return matches && (!activeTag || s.tags.includes(activeTag))
  })
  const tags = useMemo(() => {
    const counts = new Map<string, number>()
    for (const item of data.songs) for (const tag of item.tags) counts.set(tag, (counts.get(tag) ?? 0) + 1)
    return [...counts.entries()].sort((a, b) => b[1] - a[1]).slice(0, 10).map(([tag]) => tag)
  }, [data.songs])

  const patchSong = (patch: Partial<Song>) => {
    if (!song) return
    setData((d) => ({ ...d, songs: d.songs.map((s) => (s.id === song.id ? { ...s, ...patch, updatedAt: Date.now() } : s)) }))
  }

  const patchSection = (id: string, patch: Partial<SongSection>) => {
    if (!song) return
    patchSong({ sections: song.sections.map((sec) => (sec.id === id ? { ...sec, ...patch } : sec)) })
  }

  const newSong = () => {
    const created: Song = {
      id: uid('song-'),
      title: 'Nueva canción',
      tags: [],
      updatedAt: Date.now(),
      sections: [{ id: uid('sec-'), label: 'Verso 1', lines: [''] }],
    }
    setData((d) => ({ ...d, songs: [...d.songs, created] }))
    setSongId(created.id)
  }

  const importPastedSong = () => {
    const parsed = parseSongText(pasteText)
    if (!parsed.sections.length) return
    const first = parsed.sections[0].lines.find((line) => line.trim())?.trim() ?? ''
    const title = parsed.title || (parsed.sections.length === 1 && first.length < 60 ? first : 'Canción importada')
    const created: Song = {
      id: uid('song-'),
      title,
      artist: parsed.artist,
      tags: ['importada'],
      updatedAt: Date.now(),
      sections: parsed.sections,
    }
    setData((d) => ({ ...d, songs: [...d.songs, created] }))
    setSongId(created.id)
    setPasteOpen(false)
    setPasteText('')
    setPasteMessage('')
  }

  const pasteClipboard = async () => {
    try {
      const source = pasteText.trim() || await navigator.clipboard.readText()
      const formatted = formatPastedLyrics(source)
      if (!formatted) { setPasteMessage('No hay letra para formatear.'); return }
      setPasteText(formatted)
      setPasteMessage('Listo: secciones en orden. Revisa y pulsa Importar.')
    } catch {
      setPasteMessage('Pega la letra en el recuadro y pulsa Formatear.')
    }
  }

  return (
    <div className="flex h-full flex-col bg-cab-950 text-slate-200">
      <header className="shrink-0 border-b border-cab-700 bg-cab-950 px-3 pb-2 pt-[max(0.5rem,env(safe-area-inset-top))]">
        <div className="flex items-center gap-2">
          <img src="/logo.jpg" alt="ChurchMedia" className="h-8 w-8 shrink-0 rounded-lg object-cover" />
          <input
            className="min-w-0 flex-1 rounded bg-transparent px-1 text-sm font-bold text-white outline-none focus:bg-cab-800"
            value={data.serviceTitle}
            onChange={(e) => setData((d) => ({ ...d, serviceTitle: e.target.value }))}
          />
          <button
            type="button"
            onClick={() => updateLive({ blackout: !live.blackout })}
            className={cx(
              'flex h-9 shrink-0 items-center gap-1 rounded-full px-3 text-[11px] font-bold',
              live.blackout ? 'bg-red-500/20 text-red-300 ring-1 ring-red-500/60' : 'bg-emerald-500/15 text-emerald-300 ring-1 ring-emerald-700',
            )}
          >
            <Ban size={13} /> {live.blackout ? 'Negro' : 'LIVE'}
          </button>
        </div>

        <nav className="mt-2 grid grid-cols-5 gap-1 rounded-2xl bg-cab-900/80 p-1 ring-1 ring-white/10 backdrop-blur">
          {TABS.map(({ id, label, icon: Icon }) => (
            <button
              key={id}
              type="button"
              onClick={() => { setTab(id); setSongId(null) }}
              className={cx(
                'flex h-11 flex-col items-center justify-center gap-0.5 rounded-xl text-[10px] font-bold transition-all duration-200',
                tab === id ? 'bg-gradient-to-r from-accent-500 to-cyan-400 text-cab-950 shadow-lg shadow-accent-500/25' : 'text-slate-400 hover:bg-white/5',
              )}
            >
              <Icon size={16} /> {label}
            </button>
          ))}
        </nav>
      </header>

      <main className="min-h-0 flex-1 overflow-hidden">
        {tab === 'bible' && (
          <div className="flex h-full flex-col">
            <div className="shrink-0 space-y-2 border-b border-cab-700 bg-cab-900 p-3">
              <div className="flex gap-2">
                <div className="relative min-w-0 flex-1">
                  <Search size={16} className="absolute left-3 top-3 text-slate-500" />
                  <input
                    className={cx(inputClass, 'h-11 pl-9 text-[13px]')}
                    placeholder="Juan 3:16 o buscar texto…"
                    value={bibleQuery}
                    onChange={(e) => setBibleQuery(e.target.value)}
                    onKeyDown={(e) => { if (e.key === 'Enter') runBibleSearch() }}
                  />
                </div>
                <Btn className="h-11 px-4" onClick={runBibleSearch}>Ir</Btn>
              </div>
              <div className="flex gap-2 overflow-x-auto pb-0.5">
                <button type="button" onClick={() => openIndex('books')} className="h-10 shrink-0 rounded-lg bg-cab-800 px-3 text-[12px] font-bold text-slate-200 ring-1 ring-cab-600">{book.abbr} · {book.name}</button>
                <button type="button" onClick={() => openIndex('chapters')} className="h-10 shrink-0 rounded-lg bg-cab-800 px-4 text-[12px] font-bold text-slate-200 ring-1 ring-cab-600">Cap. {chapter}</button>
                <button type="button" onClick={() => openIndex('verses')} className="h-10 shrink-0 rounded-lg bg-cab-800 px-4 text-[12px] font-bold text-slate-200 ring-1 ring-cab-600">Ver. {verse}</button>
                <select
                  value={primaryId}
                  onChange={(e) => { setPrimaryId(e.target.value); setVerse(1) }}
                  className="h-10 shrink-0 rounded-lg bg-cab-800 px-2 text-[12px] text-slate-200 ring-1 ring-cab-600"
                >
                  {data.bibles.map((b) => <option key={b.id} value={b.id}>{b.abbr ? `${b.abbr} · ${b.name}` : b.name}</option>)}
                </select>
              </div>
              <div className="text-[10px] text-accent-400">Toca para elegir · doble toque para proyectar</div>
            </div>

            {bibleResults.length > 0 && (
              <div className="max-h-44 shrink-0 overflow-auto border-b border-accent-500/30 bg-cab-900">
                {bibleResults.map((r) => (
                  <button key={r.key} type="button" onClick={() => selectResult(r.key)} className="block w-full border-b border-cab-800 px-3 py-2 text-left last:border-0">
                    <span className="text-[11px] font-bold text-accent-400">{r.key.split(':').slice(1).join(':')} · </span>
                    <span className="text-[12px] text-slate-300">{r.text}</span>
                  </button>
                ))}
              </div>
            )}

            <div className="min-h-0 flex-1 overflow-auto px-3 py-2">
              {verses.map((v) => (
                <button
                  key={v.n}
                  type="button"
                  onClick={dualTap(`bible-verse-${v.n}`, () => setVerse(v.n), () => playBibleVerse(v.n))}
                  className={cx(
                    'mb-1.5 flex w-full touch-manipulation gap-3 rounded-xl px-3 py-3 text-left transition-colors',
                    v.n === verse ? 'bg-accent-500/20 ring-1 ring-accent-500/60' : 'bg-cab-900/70 active:bg-cab-800',
                  )}
                >
                  <span className={cx('w-7 shrink-0 text-[13px] font-bold', v.n === verse ? 'text-accent-400' : 'text-slate-500')}>{v.n}</span>
                  <span className="text-[16px] leading-7 text-slate-100">{v.text || <em className="text-slate-600">Sin texto</em>}</span>
                </button>
              ))}
              {bibleLoading && <div className="py-10 text-center text-[13px] text-accent-400">Cargando {bible?.name}…</div>}
              {!verses.length && !bibleLoading && <div className="py-10 text-center text-[13px] text-slate-500">Esta traducción no tiene este capítulo.</div>}
            </div>

            <div className="flex shrink-0 gap-2 border-t border-cab-700 bg-cab-900 p-3 pb-[max(0.75rem,env(safe-area-inset-bottom))]">
              <select
                className="h-12 rounded-lg bg-cab-900 px-2 text-[12px] text-slate-200 ring-1 ring-cab-600"
                value={bibleBgId}
                onChange={(e) => setBibleBgId(e.target.value)}
              >
                <option value="">Fondo global</option>
                {data.backgrounds.map((bg) => <option key={bg.id} value={bg.id}>{bg.name}</option>)}
              </select>
              <Btn className="h-12 flex-1" disabled={!selectedVerse?.text} onClick={() => selectedVerse && addSlides(`${book.name} ${chapter}:${verse}`, [slideForVerse(verse)!], undefined, bibleBgId || undefined)}>
                <ListPlus size={16} /> Añadir
              </Btn>
              <Btn variant="primary" className="h-12 flex-[2] text-sm" disabled={!selectedVerse?.text} onClick={() => playBibleVerse(verse)}>
                <Play size={17} /> Proyectar versículo
              </Btn>
            </div>
          </div>
        )}

        {tab === 'songs' && !song && (
          <div className="flex h-full flex-col">
            <div className="shrink-0 space-y-2 border-b border-cab-700 bg-cab-900 p-3">
              <div className="flex gap-2">
                <div className="relative min-w-0 flex-1">
                  <Search size={16} className="absolute left-3 top-3 text-slate-500" />
                  <input
                    className={cx(inputClass, 'h-11 pl-9 text-[13px]')}
                    placeholder="Buscar canción, artista o etiqueta…"
                    value={songQuery}
                    onChange={(e) => setSongQuery(e.target.value)}
                  />
                </div>
                <Btn className="h-11 px-3" onClick={() => setPasteOpen(true)}><Copy size={15} /> Pegar</Btn>
                <Btn className="h-11 px-3" onClick={newSong}><Plus size={15} /> Nueva</Btn>
              </div>
              {tags.length > 0 && (
                <div className="flex gap-1.5 overflow-x-auto pb-0.5">
                  <button type="button" onClick={() => setActiveTag(null)} className={cx('h-9 shrink-0 rounded-full px-3 text-[11px] font-bold', !activeTag ? 'bg-accent-500 text-cab-950' : 'bg-cab-800 text-slate-300')}>Todas</button>
                  {tags.map((tag) => (
                    <button key={tag} type="button" onClick={() => setActiveTag(tag)} className={cx('h-9 shrink-0 rounded-full px-3 text-[11px] font-bold', activeTag === tag ? 'bg-accent-500 text-cab-950' : 'bg-cab-800 text-slate-300')}>{tag}</button>
                  ))}
                </div>
              )}
            </div>

            <div className="min-h-0 flex-1 overflow-auto p-3">
              {filteredSongs.map((item) => (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => setSongId(item.id)}
                  className="mb-2 flex w-full items-center gap-3 rounded-xl border border-cab-700 bg-cab-900 px-3 py-3 text-left active:bg-cab-800"
                >
                  <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-lg bg-accent-500/15 text-accent-400"><Music2 size={18} /></span>
                  <span className="min-w-0 flex-1">
                    <span className="block truncate text-[14px] font-bold text-white">{item.title}</span>
                    <span className="block truncate text-[11px] text-slate-500">{item.artist || 'Autor desconocido'} · {item.sections.length} secciones</span>
                  </span>
                  <span className="text-slate-600">›</span>
                </button>
              ))}
              {!filteredSongs.length && <div className="py-10 text-center text-[13px] text-slate-500">No hay canciones con ese filtro.</div>}
            </div>
          </div>
        )}

        {tab === 'songs' && song && (
          <div className="flex h-full flex-col">
            <div className="flex shrink-0 items-center gap-2 border-b border-cab-700 bg-cab-900 px-3 py-2">
              <Btn className="h-10 px-3" onClick={() => setSongId(null)}><ChevronLeft size={16} /> Volver</Btn>
              <span className="min-w-0 flex-1 truncate text-center text-[13px] font-bold text-white">{song.title}</span>
            </div>

            <div className="shrink-0 border-b border-cab-700 bg-cab-900 p-3">
              <div className="mb-2 flex items-center justify-between gap-2">
                <span className="text-[11px] font-bold uppercase tracking-wide text-slate-300">Secciones para proyectar</span>
                <span className="text-[10px] text-accent-400">Doble toque = proyectar</span>
              </div>
              <div className="flex gap-2 overflow-x-auto pb-1">
                {songSlides.map((slide, index) => {
                  const isActive = queue && activeSlide?.id === slide.id
                  const isSelected = selectedSongSlide === index
                  return (
                    <button
                      key={slide.id}
                      type="button"
                      onClick={dualTap(`song-slide-${slide.id}`, () => setSelectedSongSlide(index), () => playSongSlide(index))}
                      className={cx(
                        'h-16 w-28 shrink-0 touch-manipulation rounded-xl border px-2 py-1.5 text-left',
                        isActive ? 'border-accent-500 bg-accent-500/20 ring-2 ring-accent-500/40' : isSelected ? 'border-accent-500/60 bg-cab-800' : 'border-cab-700 bg-cab-950',
                      )}
                    >
                      <span className="block truncate text-[10px] font-bold text-accent-400">{index + 1} · {slide.caption}</span>
                      <span className="mt-1 line-clamp-2 text-[10px] leading-3 text-slate-400">{slide.lines.join(' ')}</span>
                    </button>
                  )
                })}
                {!songSlides.length && <span className="text-[11px] text-slate-500">Añade letra para crear secciones.</span>}
              </div>
            </div>

            <div className="min-h-0 flex-1 overflow-auto p-3">
              <div className="space-y-2">
                <input className={cx(inputClass, 'h-11')} value={song.title} onChange={(e) => patchSong({ title: e.target.value })} placeholder="Título" />
                <input className={cx(inputClass, 'h-11')} value={song.artist ?? ''} onChange={(e) => patchSong({ artist: e.target.value })} placeholder="Artista / autor" />
              </div>
              <div className="mt-3 space-y-3">
                {song.sections.map((sec, i) => (
                  <div key={sec.id} className="rounded-xl border border-cab-700 bg-cab-900 p-3">
                    <div className="mb-2 flex items-center gap-2">
                      <span className="flex h-6 w-6 items-center justify-center rounded bg-cab-800 text-[11px] font-bold text-slate-400">{i + 1}</span>
                      <input
                        className={cx(inputClass, 'h-9 flex-1 text-[13px] font-bold')}
                        value={sec.label}
                        onChange={(e) => patchSection(sec.id, { label: e.target.value })}
                      />
                    </div>
                    <textarea
                      className={cx(inputClass, 'w-full resize-y leading-7')}
                      rows={Math.max(3, sec.lines.length + 1)}
                      value={sec.lines.join('\n')}
                      onChange={(e) => patchSection(sec.id, { lines: e.target.value.split('\n') })}
                    />
                  </div>
                ))}
                <Btn className="h-11 w-full" onClick={() => patchSong({ sections: [...song.sections, { id: uid('sec-'), label: 'Coro', lines: [''] }] })}>
                  <Plus size={15} /> Añadir sección
                </Btn>
              </div>
            </div>
            <div className="flex shrink-0 gap-2 border-t border-cab-700 bg-cab-900 p-3 pb-[max(0.75rem,env(safe-area-inset-bottom))]">
              <Btn className="h-12 flex-1" disabled={!songSlides.length} onClick={() => addSlide(song.title, songSlides[selectedSongSlide])}><ListPlus size={16} /> Añadir</Btn>
              <Btn variant="primary" className="h-12 flex-[2]" disabled={!songSlides.length} onClick={() => playSongSlide(selectedSongSlide)}><Play size={17} /> Proyectar desde aquí</Btn>
            </div>
          </div>
        )}

        {tab === 'service' && (
          <div className="h-full overflow-auto p-3">
            {data.service.map((item, itemIdx) => (
              <div key={item.id} className="mb-3 overflow-hidden rounded-xl border border-cab-700 bg-cab-900">
                <div className="flex items-center gap-2 border-b border-cab-700 px-3 py-2.5">
                  <span className="flex h-7 w-7 items-center justify-center rounded bg-accent-500/15 text-[11px] font-bold text-accent-400">{itemIdx + 1}</span>
                  <span className="min-w-0 flex-1 truncate text-[13px] font-bold text-white">{item.title}</span>
                  <span className="text-[10px] text-slate-500">{item.slides.length} diap.</span>
                </div>
                <div className="grid grid-cols-2 gap-2 p-2 sm:grid-cols-3">
                  {item.slides.map((slide, slideIdx) => {
                    const active = activeSlide?.id === slide.id
                    return (
                      <button
                        key={slide.id}
                        type="button"
                        onClick={dualTap(
                          `service-${item.id}-${slide.id}`,
                          () => { setQueue(null); setCursor({ item: itemIdx, slide: slideIdx }) },
                          () => playQueue(item.slides, slideIdx, item.title),
                        )}
                        className={cx(
                          'min-h-[76px] touch-manipulation rounded-lg border px-2 py-2 text-left',
                          active ? 'border-accent-500 bg-accent-500/20 ring-2 ring-accent-500/40' : 'border-cab-700 bg-cab-950 active:bg-cab-800',
                        )}
                      >
                        <span className="block text-[10px] font-bold text-accent-400">{slideIdx + 1}</span>
                        <span className="line-clamp-3 text-[11px] leading-4 text-slate-300">{slide.caption || slide.title}</span>
                      </button>
                    )
                  })}
                </div>
              </div>
            ))}
            {!data.service.length && <div className="py-12 text-center text-[13px] text-slate-500">Aún no hay nada en el servicio. Añade versículos, canciones o medios desde las otras pestañas.</div>}
          </div>
        )}

        {tab === 'media' && (
          <div className="h-full overflow-auto p-3">
            <div className="mb-3 rounded-xl border border-cab-700 bg-cab-900 p-3">
              <div className="mb-2 text-[11px] font-bold uppercase tracking-wide text-slate-300">Importar multimedia</div>
              <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
                {MEDIA_OPTIONS.map(({ kind, label, hint, icon: Icon }) => (
                  <button
                    key={kind}
                    type="button"
                    disabled={mediaBusy}
                    onClick={() => void runImport(kind)}
                    className="flex h-20 flex-col items-center justify-center gap-1 rounded-xl border border-cab-700 bg-cab-950 text-slate-200 active:bg-cab-800 disabled:opacity-50"
                  >
                    <Icon size={18} className="text-accent-400" />
                    <span className="text-[12px] font-bold">{label}</span>
                    <span className="text-[9px] text-slate-500">{hint}</span>
                  </button>
                ))}
              </div>
              <button
                type="button"
                disabled={mediaBusy}
                onClick={async () => {
                  if (mediaBusy) return
                  setMediaBusy(true)
                  setMediaStatus('Importando lista de reproducción…')
                  try {
                    const result = await importMediaPlaylist()
                    if (!result) { setMediaStatus('Importación cancelada.'); return }
                    addSlides(result.title, result.slides)
                    setMediaStatus(`Lista de reproducción: ${result.slides.length} elemento(s) añadido(s).`)
                    setTab('service')
                  } catch (error) {
                    setMediaStatus(`Error: ${String(error)}`)
                  } finally {
                    setMediaBusy(false)
                  }
                }}
                className="mt-2 flex h-12 w-full items-center justify-center gap-2 rounded-xl border border-cab-700 bg-cab-950 text-slate-200 active:bg-cab-800 disabled:opacity-50"
              >
                <ListPlus size={18} className="text-accent-400" />
                <span className="text-[12px] font-bold">Lista de reproducción (varios archivos)</span>
              </button>
              {mediaStatus && <div className="mt-2 text-[11px] text-accent-400">{mediaStatus}</div>}
              <div className="mt-2 text-[10px] leading-relaxed text-slate-500">
                Las imágenes, vídeos, audios y .pptx se suben a la PC y se añaden al servicio. Doble toque en una diapositiva del servicio para proyectarla.
              </div>
            </div>
          </div>
        )}

        {tab === 'backgrounds' && (
          <div className="h-full overflow-auto p-3">
            <p className="mb-2 text-[12px] text-slate-400">Toca un fondo para usarlo en la proyección.</p>
            <div className="grid grid-cols-2 gap-3 sm:grid-cols-3">
              {data.backgrounds.map((bg) => (
                <button
                  key={bg.id}
                  type="button"
                  onClick={() => setData((d) => ({ ...d, activeBackgroundId: bg.id }))}
                  className={cx(
                    'overflow-hidden rounded-xl border text-left',
                    data.activeBackgroundId === bg.id ? 'border-accent-500 ring-2 ring-accent-500/40' : 'border-cab-700',
                  )}
                >
                  <span className="relative block h-20 w-full overflow-hidden bg-cab-950">
                    {bg.kind === 'gradient' && <span className="block h-full w-full" style={{ background: bg.value }} />}
                    {bg.kind === 'animated' && <span className={cx('cps-animated-bg', `cps-bg-${bg.value}`)} />}
                    {bg.kind === 'image' && <img src={mediaSrc(bg.value)} alt="" className="h-full w-full object-cover" />}
                    {bg.kind === 'video' && <video src={mediaSrc(bg.value)} autoPlay loop muted playsInline className="h-full w-full object-cover" />}
                  </span>
                  <span className="flex items-center gap-1 px-2 py-2 text-[11px] font-bold text-slate-200">
                    {data.activeBackgroundId === bg.id && <Check size={12} className="text-accent-400" />} {bg.name}
                  </span>
                </button>
              ))}
            </div>
          </div>
        )}
      </main>

      <footer className="shrink-0 border-t border-cab-700 bg-cab-950 px-2 pb-[max(0.5rem,env(safe-area-inset-bottom))] pt-2">
        <div className="grid grid-cols-7 gap-1.5">
          <Btn className="h-12 px-0" title="Anterior" onClick={() => move(-1)}><SkipBack size={17} /></Btn>
          <Btn className="h-12 px-0" title="Proyectar actual" onClick={playCurrent}><Play size={17} /></Btn>
          <Btn className="h-12 px-0" title="Siguiente" onClick={() => move(1)}><SkipForward size={17} /></Btn>
          <Btn className={cx('h-12 px-0', live.blackout && 'border-red-500/60 text-red-400')} title="Pantalla negra" onClick={() => updateLive({ blackout: !live.blackout })}><Ban size={17} /></Btn>
          <Btn className={cx('h-12 px-0', !live.textVisible && 'border-accent-500/60 text-accent-400')} title="Limpiar / mostrar texto" onClick={() => updateLive({ textVisible: !live.textVisible })}><Sparkles size={17} /></Btn>
          <Btn className={cx('h-12 px-0', live.timer.visible && 'border-accent-500/60 text-accent-400')} title="Cuenta regresiva" onClick={() => setTimerOpen(true)}><Timer size={17} /></Btn>
          <Btn className="h-12 px-0" title="Volver al logo" disabled={!data.logoPath} onClick={showLogo}><Image size={17} /></Btn>
        </div>
      </footer>

      {indexOpen && (
        <div className="fixed inset-0 z-50 flex items-end bg-black/75" onClick={() => setIndexOpen(false)}>
          <div className="flex max-h-[86vh] w-full flex-col rounded-t-2xl border-t border-cab-600 bg-cab-900" onClick={(e) => e.stopPropagation()}>
            <div className="shrink-0 border-b border-cab-700 px-4 py-3">
              <div className="flex items-center gap-2">
                <span className="text-sm font-bold text-white">Elegir referencia</span>
                <Btn className="ml-auto h-9 px-3" onClick={() => setIndexOpen(false)}><X size={15} /> Cerrar</Btn>
              </div>
              <div className="mt-2 grid grid-cols-3 gap-1 rounded-lg bg-cab-950 p-1">
                {(['books', 'chapters', 'verses'] as IndexStep[]).map((step) => (
                  <button key={step} type="button" onClick={() => setIndexStep(step)} className={cx('h-10 rounded-lg text-[12px] font-bold', indexStep === step ? 'bg-accent-500 text-cab-950' : 'text-slate-400')}>
                    {step === 'books' ? 'Libros' : step === 'chapters' ? 'Capítulos' : 'Versículos'}
                  </button>
                ))}
              </div>
              <div className="mt-2 text-[10px] text-accent-400">Un toque elige · doble toque proyecta</div>
            </div>

            <div className="min-h-0 flex-1 overflow-auto p-3">
              {indexStep === 'books' && (
                <div className="grid grid-cols-4 gap-2 sm:grid-cols-6">
                  {BIBLE_BOOKS.map((b) => (
                    <button key={b.id} type="button" onClick={() => { setBookId(b.id); setChapter(1); setVerse(1); setIndexStep('chapters') }} className={cx('flex h-16 touch-manipulation flex-col items-center justify-center rounded-lg border text-center', b.id === book.id ? 'border-accent-500 bg-accent-500/20' : 'border-cab-700 bg-cab-950')}>
                      <span className="text-[12px] font-bold text-slate-100">{b.abbr}</span>
                      <span className="mt-0.5 line-clamp-1 px-1 text-[9px] text-slate-500">{b.name}</span>
                    </button>
                  ))}
                </div>
              )}
              {indexStep === 'chapters' && (
                <div className="grid grid-cols-6 gap-2 sm:grid-cols-8">
                  {Array.from({ length: book.chapters }, (_, i) => i + 1).map((n) => (
                    <button key={n} type="button" onClick={() => { setChapter(n); setVerse(1); setIndexStep('verses') }} className={cx('h-12 touch-manipulation rounded-lg border text-[13px] font-bold', n === chapter ? 'border-accent-500 bg-accent-500/20 text-accent-400' : 'border-cab-700 bg-cab-950 text-slate-300')}>{n}</button>
                  ))}
                </div>
              )}
              {indexStep === 'verses' && (
                <div className="grid grid-cols-6 gap-2 sm:grid-cols-8">
                  {verses.map((v) => (
                    <button
                      key={v.n}
                      type="button"
                      onClick={dualTap(
                        `index-verse-${v.n}`,
                        () => setVerse(v.n),
                        () => { playBibleVerse(v.n); setIndexOpen(false) },
                      )}
                      className={cx('h-12 touch-manipulation rounded-lg border text-[13px] font-bold', v.n === verse ? 'border-accent-500 bg-accent-500/20 text-accent-400' : 'border-cab-700 bg-cab-950 text-slate-300')}
                    >{v.n}</button>
                  ))}
                </div>
              )}
            </div>
          </div>
        </div>
      )}

      {timerOpen && (
        <div className="fixed inset-0 z-50 flex items-end bg-black/75 sm:items-center sm:justify-center" onClick={() => setTimerOpen(false)}>
          <div className="max-h-[88vh] w-full overflow-auto rounded-t-2xl border border-cab-600 bg-cab-900 sm:max-w-lg sm:rounded-2xl" onClick={(e) => e.stopPropagation()}>
            <div className="flex items-center gap-2 border-b border-cab-700 px-4 py-3">
              <Timer size={16} className="text-accent-400" />
              <span className="text-sm font-bold text-white">Cuenta regresiva</span>
              <Btn className="ml-auto h-9 px-3" onClick={() => setTimerOpen(false)}><X size={15} /> Cerrar</Btn>
            </div>
            <TimerControls timer={live.timer} updateLive={updateLive} />
          </div>
        </div>
      )}

      {pasteOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/80 p-3">
          <div className="flex max-h-[90vh] w-full max-w-lg flex-col rounded-2xl border border-cab-600 bg-cab-900">
            <div className="shrink-0 border-b border-cab-700 px-4 py-3">
              <div className="text-sm font-bold text-white">Pegar letra</div>
              <div className="mt-0.5 text-[11px] text-slate-500">Pega la letra que copiaste. La app la organiza en secciones ordenadas.</div>
            </div>
            <div className="min-h-0 flex-1 p-3">
              <textarea
                className={cx(inputClass, 'h-full min-h-[220px] resize-none text-[13px] leading-6')}
                placeholder={'Verso 1\nLínea 1\nLínea 2\n\nCoro\nLínea del coro'}
                value={pasteText}
                onChange={(e) => setPasteText(e.target.value)}
                onPaste={(event) => {
                  const text = event.clipboardData.getData('text/plain')
                  if (!text.trim()) return
                  event.preventDefault()
                  setPasteText(formatPastedLyrics(text))
                  setPasteMessage('Secciones detectadas automáticamente. Revisa y pulsa Importar.')
                }}
              />
              {pasteMessage && <div className="mt-2 text-[11px] text-accent-400">{pasteMessage}</div>}
            </div>
            <div className="flex shrink-0 gap-2 border-t border-cab-700 p-3">
              <Btn className="h-11 flex-1" onClick={() => setPasteOpen(false)}>Cancelar</Btn>
              <Btn className="h-11 flex-1" onClick={() => void pasteClipboard()}><Copy size={14} /> Formatear</Btn>
              <Btn variant="primary" className="h-11 flex-1" disabled={!parseSongText(pasteText).sections.length} onClick={importPastedSong}>Importar</Btn>
            </div>
          </div>
        </div>
      )}
    </div>
  )
}
