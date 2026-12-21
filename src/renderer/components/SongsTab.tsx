import { useEffect, useMemo, useRef, useState, type ClipboardEvent } from 'react'
import {
  ChevronDown,
  ChevronUp,
  ClipboardPaste,
  Copy,
  Download,
  ExternalLink,
  FileText,
  FileUp,
  ListMusic,
  ListPlus,
  Loader2,
  Music2,
  Play,
  Plus,
  Search,
  Sparkles,
  Trash2,
  Wand2,
  X,
} from 'lucide-react'
import { metaFromFilename, parseSongText, SECTION_LABELS, serializeSections, splitTitleArtist } from '../../shared/lyrics'
import { packSong } from '../../shared/slides'
import { DEFAULT_TIMER } from '../../shared/timer'
import { DEFAULT_THEMES } from '../../shared/themes'
import type { LiveState, Slide, Song, SongSection } from '../../shared/types'
import { uid } from '../../shared/utils'
import { useApp } from '../context/AppContext'
import { LYRIC_EXTRACT_SCRIPT } from '../lyricsCapture'
import { OutputStage } from './OutputStage'
import { Btn, cx, Field, inputClass } from './ui'

interface Props {
  onSend: (slide: Slide) => void
  onAdd: (title: string, slides: Slide[], sourceId?: string, backgroundId?: string) => void
}

const QUICK_SECTIONS = ['Verso 1', 'Coro', 'Puente', 'Intro']

const isTextTarget = (target: EventTarget | null): boolean =>
  target instanceof HTMLElement && Boolean(target.closest('textarea, input, [contenteditable="true"]'))

const previewBase: LiveState = {
  slide: null,
  background: null,
  textVisible: true,
  blackout: false,
  logoVisible: false,
  logoUrl: null,
  idleLogoEnabled: false,
  dualVersion: false,
  overlayStyle: 'shadow',
  fontSize: 4.6,
  fontFamily: 'Inter, system-ui, sans-serif',
  themes: {
    bible: { ...DEFAULT_THEMES.bible },
    lyrics: { ...DEFAULT_THEMES.lyrics },
    background: { ...DEFAULT_THEMES.background },
  },
  lyricsTransition: 'fade',
  lyricsLineEffect: 'rise',
  lyricsMotion: 'none',
  lyricsTransitionMs: 600,
  lyricsStaggerMs: 90,
  timer: { ...DEFAULT_TIMER },
  updatedAt: 0,
  revision: 0,
}

export function SongsTab({ onSend, onAdd }: Props) {
  const { data, setData } = useApp()
  const [query, setQuery] = useState('')
  const [activeTag, setActiveTag] = useState<string | null>(null)
  const [selectedId, setSelectedId] = useState(data.songs[0]?.id ?? '')
  const [importOpen, setImportOpen] = useState(false)
  const [importText, setImportText] = useState('')
  const [searchOpen, setSearchOpen] = useState(false)
  const [searchTerm, setSearchTerm] = useState('')
  const [appliedTerm, setAppliedTerm] = useState('')
  const [searchEngine, setSearchEngine] = useState<'google' | 'letras'>('letras')
  const [searchMessage, setSearchMessage] = useState('')
  const [importTitle, setImportTitle] = useState('')
  const [importArtist, setImportArtist] = useState('')
  const [importTab, setImportTab] = useState<'paste' | 'file'>('paste')
  const [importMessage, setImportMessage] = useState('')
  const [replaceExisting, setReplaceExisting] = useState(false)
  const [dragActive, setDragActive] = useState(false)
  const [capturing, setCapturing] = useState(false)
  const [notice, setNotice] = useState('')
  const [titleEdited, setTitleEdited] = useState(false)
  const [artistEdited, setArtistEdited] = useState(false)
  const fileInputRef = useRef<HTMLInputElement>(null)
  const webviewRef = useRef<HTMLElement | null>(null)

  const parsedImport = useMemo(() => parseSongText(importText), [importText])
  const parsedLineCount = parsedImport.sections.reduce(
    (sum, section) => sum + section.lines.filter((line) => line.trim()).length,
    0,
  )

  // Rellena título y artista con lo detectado, salvo que el operador los edite.
  useEffect(() => {
    if (parsedImport.title && !titleEdited) setImportTitle(parsedImport.title)
  }, [parsedImport.title, titleEdited])

  useEffect(() => {
    if (parsedImport.artist && !artistEdited) setImportArtist(parsedImport.artist)
  }, [parsedImport.artist, artistEdited])

  useEffect(() => {
    if (!notice) return
    const timer = window.setTimeout(() => setNotice(''), 6000)
    return () => window.clearTimeout(timer)
  }, [notice])

  const song = data.songs.find((s) => s.id === selectedId) ?? null
  const slides = useMemo(() => (song ? packSong(song, data.settings) : []), [song, data.settings])

  const tags = useMemo(() => {
    const counts = new Map<string, number>()
    for (const item of data.songs) {
      for (const tag of item.tags) counts.set(tag, (counts.get(tag) ?? 0) + 1)
    }
    return [...counts.entries()].sort((a, b) => b[1] - a[1]).slice(0, 8).map(([tag]) => tag)
  }, [data.songs])

  const filtered = data.songs.filter((s) => {
    const matchesQuery = `${s.title} ${s.artist ?? ''} ${s.tags.join(' ')}`.toLowerCase().includes(query.toLowerCase())
    const matchesTag = !activeTag || s.tags.includes(activeTag)
    return matchesQuery && matchesTag
  })

  const patchSong = (patch: Partial<Song>) => {
    if (!song) return
    setData((d) => ({
      ...d,
      songs: d.songs.map((s) => (s.id === song.id ? { ...s, ...patch, updatedAt: Date.now() } : s)),
    }))
  }

  const patchSection = (id: string, patch: Partial<SongSection>) => {
    if (!song) return
    patchSong({ sections: song.sections.map((sec) => (sec.id === id ? { ...sec, ...patch } : sec)) })
  }

  const addSection = (label = 'Coro') => {
    if (!song) return
    patchSong({ sections: [...song.sections, { id: uid('sec-'), label, lines: [''] }] })
  }

  const moveSection = (id: string, delta: number) => {
    if (!song) return
    const index = song.sections.findIndex((s) => s.id === id)
    const target = index + delta
    if (index < 0 || target < 0 || target >= song.sections.length) return
    const next = [...song.sections]
    const [item] = next.splice(index, 1)
    next.splice(target, 0, item)
    patchSong({ sections: next })
  }

  const duplicateSection = (id: string) => {
    if (!song) return
    const index = song.sections.findIndex((s) => s.id === id)
    if (index < 0) return
    const original = song.sections[index]
    const copy: SongSection = { ...original, id: uid('sec-'), lines: [...original.lines] }
    const next = [...song.sections]
    next.splice(index + 1, 0, copy)
    patchSong({ sections: next })
  }

  const removeSection = (id: string) => {
    if (!song) return
    patchSong({ sections: song.sections.filter((s) => s.id !== id) })
  }

  const newSong = () => {
    const created: Song = {
      id: uid('song-'),
      title: 'Nueva canción',
      tags: [],
      updatedAt: Date.now(),
      sections: [{ id: uid('sec-'), label: 'Verso 1', lines: ['', ''] }],
    }
    setData((d) => ({ ...d, songs: [...d.songs, created] }))
    setSelectedId(created.id)
    setQuery('')
    setActiveTag(null)
  }

  const removeSong = () => {
    if (!song) return
    if (!window.confirm(`¿Eliminar “${song.title}”?`)) return
    setData((d) => ({ ...d, songs: d.songs.filter((s) => s.id !== song.id) }))
    setSelectedId('')
  }

  const previewState = (slide: Slide): LiveState => {
    const theme = data.settings.themes.lyrics
    const backgroundId =
      slide.backgroundId ??
      theme.backgroundId ??
      data.activeBackgroundId ??
      null
    const background = data.backgrounds.find((b) => b.id === backgroundId) ?? null
    return {
      ...previewBase,
      overlayStyle: theme.overlayStyle,
      fontSize: theme.fontSize,
      fontFamily: theme.fontFamily,
      themes: data.settings.themes,
      slide,
      background,
    }
  }

  const firstLine = (s: Song) => s.sections.flatMap((sec) => sec.lines).find((line) => line.trim()) ?? 'Sin letra'

  const openSearch = (title: string, artist?: string) => {
    const term = `${title}${artist ? ` ${artist}` : ''} letra`
    setSearchTerm(term)
    setAppliedTerm(term)
    setSearchEngine('letras')
    setSearchOpen(true)
    setSearchMessage('')
  }

  const resetImport = () => {
    setImportText('')
    setImportTitle('')
    setImportArtist('')
    setImportMessage('')
    setImportTab('paste')
    setReplaceExisting(false)
    setTitleEdited(false)
    setArtistEdited(false)
  }

  const openImport = () => {
    resetImport()
    setImportOpen(true)
  }

  const applyImportedText = (raw: string, format = false) => {
    const parsed = parseSongText(raw)
    const text = format ? serializeSections(parsed.sections) : raw
    setImportText(text || raw)
    const lines = parsed.sections.reduce((sum, section) => sum + section.lines.filter((line) => line.trim()).length, 0)
    setImportMessage(
      parsed.sections.length
        ? `${parsed.sections.length} secciones · ${lines} líneas detectadas${
            parsed.removed ? ` · ${parsed.removed} líneas de acordes o ruido descartadas` : ''
          }.`
        : 'No se detectó letra en el texto. Revisa que hayas copiado la letra completa.',
    )
    setSearchMessage(
      parsed.sections.length ? `Letra lista: ${parsed.sections.length} secciones · ${lines} líneas.` : '',
    )
  }

  const handlePasteText = (event: ClipboardEvent<HTMLTextAreaElement>) => {
    const text = event.clipboardData.getData('text/plain')
    if (!text.trim()) return
    event.preventDefault()
    applyImportedText(text, true)
  }

  const createSongFromText = (
    raw: string,
    overrides: { title?: string; artist?: string } = {},
  ): boolean => {
    const parsed = parseSongText(raw)
    if (!parsed.sections.length) return false
    const firstLine = parsed.sections[0].lines.find((line) => line.trim())?.trim() ?? ''
    const guessed = parsed.sections.length === 1 && firstLine.length > 0 && firstLine.length < 60 ? firstLine : ''
    const rawTitle = (overrides.title ?? importTitle).trim() || parsed.title || guessed || 'Canción importada'
    const split = splitTitleArtist(rawTitle)
    const title = split.title || 'Canción importada'
    const artist = (overrides.artist ?? importArtist).trim() || parsed.artist || split.artist || undefined

    if (replaceExisting && song) {
      patchSong({ title, artist, sections: parsed.sections })
    } else {
      const created: Song = {
        id: uid('song-'),
        title,
        artist,
        tags: ['importada'],
        updatedAt: Date.now(),
        sections: parsed.sections,
      }
      setData((d) => ({ ...d, songs: [created, ...d.songs] }))
      setSelectedId(created.id)
    }

    setQuery('')
    setActiveTag(null)
    setImportOpen(false)
    setSearchOpen(false)
    resetImport()
    setNotice(`Letra importada: ${title} · ${parsed.sections.length} secciones.`)
    return true
  }

  const importLyrics = () => {
    if (!createSongFromText(importText)) {
      setImportMessage('No se detectó letra para importar. Pega el texto o abre un archivo.')
    }
  }

  const importFiles = async (files: FileList | File[]) => {
    const list = Array.from(files).filter(
      (file) => /\.(txt|lrc|md|text)$/i.test(file.name) || file.type.startsWith('text/'),
    )
    if (!list.length) {
      setNotice('Usa archivos .txt, .lrc o .md con la letra de la canción.')
      return
    }

    const created: Song[] = []
    const failed: string[] = []
    for (const file of list) {
      try {
        const raw = await file.text()
        const parsed = parseSongText(raw)
        if (!parsed.sections.length) {
          failed.push(file.name)
          continue
        }
        const fromName = metaFromFilename(file.name)
        created.push({
          id: uid('song-'),
          title: parsed.title || fromName.title || file.name.replace(/\.[^.]+$/, ''),
          artist: parsed.artist || fromName.artist,
          tags: ['importada'],
          sections: parsed.sections,
          updatedAt: Date.now(),
        })
      } catch {
        failed.push(file.name)
      }
    }

    if (!created.length) {
      setNotice(`No se pudo leer la letra de ${failed.length || list.length} archivo(s).`)
      return
    }

    setData((d) => ({ ...d, songs: [...created, ...d.songs] }))
    setSelectedId(created[0].id)
    setQuery('')
    setActiveTag(null)
    setImportOpen(false)
    resetImport()
    setNotice(
      `${created.length} canción(es) importada(s)${failed.length ? ` · ${failed.length} sin letra` : ''}.`,
    )
  }

  const pasteFromClipboard = async () => {
    try {
      const source = importText.trim() || (await navigator.clipboard.readText())
      if (!source.trim()) {
        setImportMessage('El portapapeles está vacío. Copia la letra primero.')
        setSearchMessage('El portapapeles está vacío.')
        return
      }
      applyImportedText(source, true)
    } catch {
      const message = 'No se pudo leer el portapapeles. Pega la letra con Ctrl+V en el recuadro.'
      setImportMessage(message)
      setSearchMessage(message)
    }
  }

  const formatCurrent = () => {
    if (!importText.trim()) {
      setImportMessage('Pega o suelta una letra primero.')
      return
    }
    applyImportedText(importText, true)
  }

  const captureFromPage = async (autoImport = false) => {
    const webview = webviewRef.current as
      | (HTMLElement & { executeJavaScript?: (code: string, userGesture?: boolean) => Promise<unknown> })
      | null
    if (!webview?.executeJavaScript) {
      setSearchMessage('La captura automática está disponible en la app de escritorio.')
      return
    }
    setCapturing(true)
    setSearchMessage('Capturando la letra de la página…')
    try {
      const result = (await webview.executeJavaScript(LYRIC_EXTRACT_SCRIPT, true)) as
        | { text?: string; title?: string; artist?: string }
        | undefined
      const text = result?.text?.trim() ?? ''
      if (!text) {
        setSearchMessage('No encontré la letra en esta página. Abre la canción en el navegador y vuelve a intentar.')
        return
      }
      const parsed = parseSongText(text)
      if (!parsed.sections.length) {
        setSearchMessage('La página no parece contener una letra. Abre la canción completa y vuelve a intentar.')
        return
      }
      const formatted = serializeSections(parsed.sections)
      const page = splitTitleArtist(result?.title ?? '')
      const title = parsed.title || page.title
      const artist = parsed.artist || result?.artist || page.artist || ''
      setImportText(formatted)
      if (title) setImportTitle(title)
      if (artist) setImportArtist(artist)
      const lines = parsed.sections.reduce((sum, section) => sum + section.lines.filter((line) => line.trim()).length, 0)
      setImportMessage(`${parsed.sections.length} secciones · ${lines} líneas capturadas de la página.`)
      setSearchMessage(`Letra capturada: ${parsed.sections.length} secciones · ${lines} líneas.`)
      if (autoImport) createSongFromText(formatted, { title, artist })
    } catch (error) {
      setSearchMessage(`No se pudo capturar la letra: ${String(error)}`)
    } finally {
      setCapturing(false)
    }
  }

  const searchUrl = useMemo(() => {
    const q = encodeURIComponent(appliedTerm.trim() || 'letras de canciones')
    return searchEngine === 'google'
      ? `https://www.google.com/search?q=${q}`
      : `https://www.letras.com/busca/?q=${q}`
  }, [appliedTerm, searchEngine])

  const totalLines = song ? song.sections.reduce((sum, sec) => sum + sec.lines.filter(Boolean).length, 0) : 0

  return (
    <div
      data-songs-root
      className="relative flex h-full min-h-0 flex-col bg-cab-950 text-slate-200 lg:flex-row"
      onDragOver={(event) => {
        if (isTextTarget(event.target)) return
        if (!event.dataTransfer.types.includes('Files')) return
        event.preventDefault()
        event.dataTransfer.dropEffect = 'copy'
        setDragActive(true)
      }}
      onDragLeave={(event) => {
        if (event.currentTarget.contains(event.relatedTarget as Node | null)) return
        setDragActive(false)
      }}
      onDrop={(event) => {
        if (isTextTarget(event.target)) return
        event.preventDefault()
        setDragActive(false)
        void importFiles(event.dataTransfer.files)
      }}
    >
      <input
        ref={fileInputRef}
        type="file"
        accept=".txt,.lrc,.md,text/plain"
        multiple
        className="hidden"
        onChange={(event) => {
          void importFiles(event.target.files ?? [])
          event.target.value = ''
        }}
      />

      {dragActive && (
        <div className="pointer-events-none absolute inset-0 z-40 flex items-center justify-center bg-cab-950/85 p-6 backdrop-blur-sm">
          <div className="rounded-xl border-2 border-dashed border-accent-500 bg-cab-900/80 px-10 py-8 text-center shadow-2xl">
            <FileUp size={30} className="mx-auto text-accent-400" />
            <div className="mt-2 text-sm font-bold text-white">Suelta las letras aquí</div>
            <div className="mt-1 text-[11px] text-slate-400">.txt · .lrc · .md · puedes soltar varias canciones</div>
          </div>
        </div>
      )}

      {notice && (
        <div className="pointer-events-none absolute left-1/2 top-2 z-40 max-w-[90%] -translate-x-1/2 rounded-full border border-accent-500/40 bg-cab-900/95 px-3 py-1.5 text-center text-[11px] font-semibold text-accent-200 shadow-xl">
          {notice}
        </div>
      )}

      {/* ---------- Biblioteca de canciones ---------- */}
      <aside className="flex max-h-[34vh] w-full shrink-0 flex-col border-b border-cab-700 bg-cab-900 lg:max-h-none lg:w-[280px] lg:border-b-0 lg:border-r">
        <div className="flex h-11 shrink-0 items-center justify-between border-b border-cab-700 bg-cab-950 px-3">
          <span className="flex items-center gap-2 text-[11px] font-bold uppercase tracking-wider text-slate-300">
            <span className="flex h-6 w-6 items-center justify-center rounded bg-accent-500/15 text-accent-400">
              <Music2 size={13} />
            </span>
            Canciones
          </span>
          <span className="rounded-full bg-cab-800 px-2 py-0.5 text-[11px] font-bold text-slate-300">{data.songs.length}</span>
        </div>

        <div className="space-y-2 border-b border-cab-700 p-2.5">
          <div className="relative">
            <Search className="absolute left-2.5 top-2.5 h-3.5 w-3.5 text-slate-400" />
            <input
              className={cx(inputClass, 'h-8 pl-7 text-[11px]')}
              placeholder="Buscar canción, autor o etiqueta…"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
            />
          </div>
          {tags.length > 0 && (
            <div className="flex flex-wrap gap-1">
              <button
                type="button"
                onClick={() => setActiveTag(null)}
                className={cx(
                  'rounded-full px-2.5 py-1 text-[11px] font-bold transition-colors',
                  activeTag === null ? 'bg-accent-500 text-cab-950' : 'bg-cab-800 text-slate-400 hover:text-slate-200',
                )}
              >
                Todas
              </button>
              {tags.map((tag) => (
                <button
                  key={tag}
                  type="button"
                  onClick={() => setActiveTag(activeTag === tag ? null : tag)}
                  className={cx(
                    'rounded-full px-2.5 py-1 text-[11px] font-bold transition-colors',
                    activeTag === tag ? 'bg-accent-500 text-cab-950' : 'bg-cab-800 text-slate-400 hover:text-slate-200',
                  )}
                >
                  {tag}
                </button>
              ))}
            </div>
          )}
        </div>

        <div data-song-list className="min-h-0 flex-1 overflow-auto px-2 py-2">
          <div className="space-y-1">
            {filtered.map((item) => (
              <div
                key={item.id}
                role="button"
                tabIndex={0}
                data-song-id={item.id}
                data-song-title={item.title}
                data-song-artist={item.artist ?? ''}
                data-song-sections={item.sections.length}
                onClick={() => setSelectedId(item.id)}
                onKeyDown={(e) => { if (e.key === 'Enter') setSelectedId(item.id) }}
                className={cx(
                  'w-full cursor-pointer rounded-lg border px-2.5 py-2 text-left transition-all',
                  item.id === selectedId
                    ? 'border-accent-500/50 bg-accent-500/10'
                    : 'border-transparent bg-cab-850/60 hover:border-cab-600 hover:bg-cab-800/70',
                )}
              >
                <div className="flex items-start justify-between gap-2">
                  <span className={cx('truncate text-[12px] font-bold', item.id === selectedId ? 'text-accent-400' : 'text-slate-100')}>
                    {item.title}
                  </span>
                  <span className="flex shrink-0 items-center gap-1">
                    <span className="rounded bg-cab-800 px-1.5 py-0.5 text-[11px] font-bold text-slate-400">
                      {item.sections.length}
                    </span>
                    <button
                      type="button"
                      className="rounded p-0.5 text-slate-400 hover:bg-cab-700 hover:text-accent-400"
                      title={`Buscar “${item.title}” en Google / letras.com`}
                      onClick={(e) => { e.stopPropagation(); openSearch(item.title, item.artist) }}
                    >
                      <ExternalLink size={11} />
                    </button>
                  </span>
                </div>
                <span className="mt-0.5 block truncate text-[11px] text-slate-400">{item.artist || 'Autor desconocido'}</span>
                <span className="mt-0.5 block truncate text-[11px] italic text-slate-500">{firstLine(item)}</span>
                <span className="mt-1.5 flex items-center gap-1.5 text-[11px] text-slate-400">
                  <span>{item.sections.length} secciones</span>
                  {item.tags.slice(0, 2).map((tag) => (
                    <span key={tag} className="rounded bg-cab-800 px-1.5 py-0.5 text-[11px] text-slate-400">{tag}</span>
                  ))}
                </span>
              </div>
            ))}
            {filtered.length === 0 && (
              <div className="px-2 py-10 text-center text-[11px] text-slate-400">No hay canciones con ese filtro.</div>
            )}
          </div>
        </div>

        <div className="grid shrink-0 grid-cols-3 gap-1.5 border-t border-cab-700 p-2.5">
          <Btn onClick={newSong} variant="primary" className="h-9 text-[11px]">
            <Plus size={13} /> Nueva
          </Btn>
          <Btn
            className="h-9 text-[11px]"
            title="Importar canciones desde archivos .txt, .lrc o .md"
            onClick={() => fileInputRef.current?.click()}
          >
            <FileUp size={13} /> Archivos
          </Btn>
          <Btn className="h-9 text-[11px]" title="Pegar o capturar una letra" onClick={openImport}>
            <ListMusic size={13} /> Letra
          </Btn>
        </div>
      </aside>

      {/* ---------- Editor y diapositivas ---------- */}
      {song ? (
        <div className="grid min-h-0 min-w-0 flex-1 grid-cols-1 lg:grid-cols-[minmax(0,1fr)_minmax(280px,38%)]">
          <section className="flex min-h-0 min-w-0 flex-col">
            <header className="shrink-0 border-b border-cab-700 bg-cab-900 px-3 py-2.5">
              <div className="flex flex-wrap items-center gap-2.5">
                <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-lg bg-accent-500/15 text-accent-400">
                  <Music2 size={17} />
                </span>
                <div className="min-w-0">
                  <div className="truncate text-base font-bold text-white">{song.title}</div>
                  <div className="truncate text-[11px] text-slate-400">
                    {song.artist || 'Autor desconocido'} · {song.sections.length} secciones · {slides.length} diapositivas · {totalLines} líneas
                  </div>
                </div>
                <div className="ml-auto flex min-w-0 flex-wrap items-center justify-end gap-1.5">
                  <Btn className="h-8 text-[11px]" title="Buscar la letra dentro de la app" onClick={() => openSearch(song.title, song.artist)}>
                    <ExternalLink size={13} /> <span className="hidden min-[1500px]:inline">Buscar letra</span>
                  </Btn>
                  <Btn className="h-8 text-[11px]" title="Pegar, soltar un archivo o capturar la letra" onClick={openImport}>
                    <ListMusic size={13} /> <span className="hidden min-[1500px]:inline">Importar letra</span>
                  </Btn>
                  <Btn
                    className="h-8 px-2"
                    title="Importar canciones desde archivos .txt, .lrc o .md"
                    onClick={() => fileInputRef.current?.click()}
                  >
                    <FileUp size={13} />
                  </Btn>
                  <Btn className="h-8 text-[11px]" title="Añadir toda la canción al show" onClick={() => onAdd(song.title, slides, song.id, song.backgroundId)} disabled={!slides.length}>
                    <ListPlus size={13} /> <span className="hidden min-[1500px]:inline">Añadir todo</span>
                  </Btn>
                  <Btn variant="primary" className="h-8 text-[11px]" onClick={() => onSend(slides[0])} disabled={!slides.length}>
                    <Play size={13} /> Proyectar
                  </Btn>
                  <Btn variant="danger" className="h-8 px-2" title="Eliminar canción" onClick={removeSong}>
                    <Trash2 size={13} />
                  </Btn>
                </div>
              </div>
            </header>

            <div className="min-h-0 flex-1 overflow-auto p-3">
              <div className="grid grid-cols-2 gap-2">
                <Field label="Título">
                  <input className={inputClass} value={song.title} onChange={(e) => patchSong({ title: e.target.value })} />
                </Field>
                <Field label="Artista / autor">
                  <input className={inputClass} value={song.artist ?? ''} onChange={(e) => patchSong({ artist: e.target.value })} />
                </Field>
              </div>
              <div className="mt-2">
                <Field label="Etiquetas (separadas por coma)">
                  <input
                    className={inputClass}
                    value={song.tags.join(', ')}
                    onChange={(e) => patchSong({ tags: e.target.value.split(',').map((t) => t.trim()).filter(Boolean) })}
                  />
                </Field>
              </div>

              <div className="mt-2">
                 <Field label="Fondo para esta canción">
                   <select
                     className={inputClass}
                     value={song.backgroundId ?? ''}
                     onChange={(e) => patchSong({ backgroundId: e.target.value || undefined })}
                   >
                     <option value="">Sin fondo (global)</option>
                     {data.backgrounds.map((bg) => (
                       <option key={bg.id} value={bg.id}>{bg.name}</option>
                     ))}
                   </select>
                 </Field>
               </div>

               <details className="mt-2 rounded-lg border border-cab-700 bg-cab-900 p-2">
                  <summary className="cursor-pointer text-[11px] font-bold uppercase tracking-wide text-slate-400">Tema de la canción</summary>
                  <div className="mt-2 grid grid-cols-2 gap-2 sm:grid-cols-4">
                    <Field label="Fuente">
                      <select className={inputClass} value={song.fontFamily ?? ''} onChange={(e) => patchSong({ fontFamily: e.target.value || undefined })}>
                        <option value="">Global</option>
                        <option value="Inter, system-ui, sans-serif">Inter</option>
                        <option value="Georgia, serif">Georgia</option>
                        <option value="'Times New Roman', serif">Times New Roman</option>
                        <option value="Arial, sans-serif">Arial</option>
                        <option value="'Trebuchet MS', sans-serif">Trebuchet</option>
                        <option value="'Courier New', monospace">Courier</option>
                      </select>
                    </Field>
                    <Field label={`Tamaño: ${(song.fontSize ?? data.settings.themes.lyrics.fontSize).toFixed(1)}`}>
                      <input type="range" min={2.5} max={7} step={0.1} value={song.fontSize ?? data.settings.themes.lyrics.fontSize} onChange={(e) => patchSong({ fontSize: Number(e.target.value) })} />
                    </Field>
                    <div>
                      <div className="mb-1 text-[11px] font-bold uppercase tracking-wide text-slate-400">Contraste</div>
                      <div className="grid grid-cols-3 gap-1">
                        {(['shadow','outline','box'] as const).map((style) => (
                          <Btn key={style} className="px-1 text-[11px]" active={(song.overlayStyle ?? data.settings.themes.lyrics.overlayStyle) === style} onClick={() => patchSong({ overlayStyle: style })}>
                            {style === 'shadow' ? 'Sombra' : style === 'outline' ? 'Contorno' : 'Caja'}
                          </Btn>
                        ))}
                      </div>
                    </div>
                  </div>
                </details>

                <div className="mt-3 space-y-2">
                <div className="flex items-center justify-between">
                  <span className="flex items-center gap-1 text-[11px] font-bold uppercase tracking-wide text-slate-400">
                    <ListMusic size={12} /> Secciones y letra
                  </span>
                  <span className="text-[11px] text-slate-400">Un salto de línea = nueva línea en la diapositiva</span>
                </div>

                {song.sections.map((sec, index) => (
                  <div key={sec.id} data-section-label={sec.label} className="rounded-lg border border-cab-700 bg-cab-900 p-2.5">
                    <div className="mb-1.5 flex items-center gap-1.5">
                      <span className="flex h-5 w-5 shrink-0 items-center justify-center rounded bg-cab-800 text-[11px] font-bold text-slate-400">
                        {index + 1}
                      </span>
                      <select
                        className={cx(inputClass, 'w-auto py-1 text-[11px]')}
                        value={sec.label}
                        onChange={(e) => patchSection(sec.id, { label: e.target.value })}
                      >
                        {!SECTION_LABELS.includes(sec.label) && <option>{sec.label}</option>}
                        {SECTION_LABELS.map((label) => <option key={label}>{label}</option>)}
                      </select>
                      <span className="text-[11px] text-slate-400">{sec.lines.filter(Boolean).length} líneas</span>
                      <div className="ml-auto flex items-center gap-0.5">
                        <Btn variant="subtle" className="h-6 w-6 px-0" title="Subir sección" onClick={() => moveSection(sec.id, -1)}>
                          <ChevronUp size={12} />
                        </Btn>
                        <Btn variant="subtle" className="h-6 w-6 px-0" title="Bajar sección" onClick={() => moveSection(sec.id, 1)}>
                          <ChevronDown size={12} />
                        </Btn>
                        <Btn variant="subtle" className="h-6 w-6 px-0" title="Duplicar sección" onClick={() => duplicateSection(sec.id)}>
                          <Copy size={12} />
                        </Btn>
                        <Btn variant="subtle" className="h-6 w-6 px-0" title="Quitar sección" onClick={() => removeSection(sec.id)}>
                          <Trash2 size={12} />
                        </Btn>
                      </div>
                    </div>
                    <textarea
                      rows={Math.max(3, Math.min(8, sec.lines.length + 1))}
                      className={cx(inputClass, 'resize-y leading-relaxed')}
                      value={sec.lines.join('\n')}
                      onChange={(e) => patchSection(sec.id, { lines: e.target.value.split('\n') })}
                    />
                  </div>
                ))}

                <div className="flex flex-wrap items-center gap-1.5 rounded-lg border border-dashed border-cab-700 p-2">
                  <span className="mr-1 text-[11px] font-semibold uppercase tracking-wide text-slate-400">Añadir:</span>
                  {QUICK_SECTIONS.map((label) => (
                    <Btn key={label} className="h-7 text-[11px]" onClick={() => addSection(label)}>
                      <Plus size={11} /> {label}
                    </Btn>
                  ))}
                  <Btn className="h-7 text-[11px]" onClick={() => addSection('Coro')}>
                    <Plus size={11} /> Otra sección
                  </Btn>
                </div>
              </div>
            </div>
          </section>

          {/* ---------- Miniaturas de diapositivas ---------- */}
          <aside className="hidden min-h-0 flex-col border-l border-cab-700 bg-cab-900 lg:flex">
            <div className="flex h-11 shrink-0 items-center justify-between border-b border-cab-700 bg-cab-950 px-3">
              <span className="text-[11px] font-bold uppercase tracking-wider text-slate-300">
                Diapositivas · {slides.length}
              </span>
              <span className="text-[11px] text-slate-400">Clic para proyectar</span>
            </div>

            <div className="min-h-0 flex-1 overflow-auto p-2.5">
              <div className="grid grid-cols-1 gap-2">
                {slides.map((slide, index) => (
                  <button
                    key={slide.id}
                    type="button"
                    onClick={() => onSend(slide)}
                    className="group relative aspect-video overflow-hidden rounded-lg border border-cab-700 bg-black text-left transition-all hover:-translate-y-0.5 hover:border-accent-500 hover:shadow-xl"
                    title={`Proyectar ${slide.caption || slide.title}`}
                  >
                    <OutputStage state={previewState(slide)} preview />
                    <span className="absolute left-1.5 top-1.5 flex h-5 min-w-5 items-center justify-center rounded bg-black/70 px-1 text-[11px] font-bold text-slate-200">
                      {index + 1}
                    </span>
                    <span className="absolute inset-x-0 bottom-0 truncate bg-black/75 px-2 py-1 text-[11px] font-semibold text-slate-200">
                      {slide.caption || slide.title}
                    </span>
                  </button>
                ))}
                {slides.length === 0 && (
                  <div className="rounded-lg border border-dashed border-cab-700 px-3 py-10 text-center text-[11px] text-slate-400">
                    Añade letra en las secciones para generar diapositivas.
                  </div>
                )}
              </div>
            </div>

            <div className="shrink-0 border-t border-cab-700 p-2.5">
              <Btn variant="primary" className="h-9 w-full text-[11px]" onClick={() => onAdd(song.title, slides, song.id, song.backgroundId)} disabled={!slides.length}>
                <ListPlus size={13} /> Añadir toda la canción al servicio
              </Btn>
            </div>
          </aside>
        </div>
      ) : (
        <div className="flex flex-1 flex-col items-center justify-center gap-2 text-slate-400">
          <Music2 size={28} />
          <div className="text-sm">Selecciona una canción o crea una nueva</div>
          <Btn variant="primary" className="mt-1" onClick={newSong}><Plus size={13} /> Nueva canción</Btn>
        </div>
      )}

      {searchOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/80 p-2 sm:p-4">
          <div className="flex h-[94vh] w-full max-w-6xl flex-col overflow-hidden rounded-xl border border-cab-600 bg-cab-900 shadow-2xl">
            <div className="shrink-0 border-b border-cab-700 bg-cab-950 px-3 py-2.5">
              <div className="flex flex-wrap items-center gap-2">
                <ExternalLink size={15} className="text-accent-400" />
                <span className="text-sm font-bold text-white">Buscar letra dentro de la app</span>
                <div className="ml-auto flex items-center gap-1.5">
                  <button
                    type="button"
                    onClick={() => setSearchEngine('google')}
                    className={cx('rounded px-2.5 py-1 text-[11px] font-bold', searchEngine === 'google' ? 'bg-accent-500 text-cab-950' : 'bg-cab-800 text-slate-300')}
                  >
                    Google
                  </button>
                  <button
                    type="button"
                    onClick={() => setSearchEngine('letras')}
                    className={cx('rounded px-2.5 py-1 text-[11px] font-bold', searchEngine === 'letras' ? 'bg-accent-500 text-cab-950' : 'bg-cab-800 text-slate-300')}
                  >
                    letras.com
                  </button>
                  <Btn className="h-7 px-2" onClick={() => setAppliedTerm(searchTerm)}>Buscar</Btn>
                  <Btn
                    className="h-7 px-2"
                    title="Extraer la letra de la página abierta"
                    onClick={() => void captureFromPage()}
                    disabled={capturing || !window.electronAPI}
                  >
                    {capturing ? <Loader2 size={13} className="animate-spin" /> : <Download size={13} />} Capturar
                  </Btn>
                  <Btn className="h-7 px-2" onClick={() => setSearchOpen(false)}>Cerrar</Btn>
                </div>
              </div>
              <div className="mt-2 flex gap-2">
                <input
                  className={cx(inputClass, 'h-9 flex-1')}
                  placeholder="Canción y artista…"
                  value={searchTerm}
                  onChange={(e) => setSearchTerm(e.target.value)}
                  onKeyDown={(e) => { if (e.key === 'Enter') setAppliedTerm(searchTerm) }}
                />
              </div>
            </div>

            <div className="grid min-h-0 flex-1 grid-cols-1 md:grid-cols-[minmax(0,1fr)_380px]">
              <div className="relative min-h-[45vh] border-b border-cab-700 bg-white md:border-b-0 md:border-r">
                {window.electronAPI ? (
                  <webview
                    ref={webviewRef}
                    key={searchUrl}
                    src={searchUrl}
                    className="absolute inset-0 h-full w-full"
                    allowpopups={true}
                    partition="persist:cps-search"
                  />
                ) : (
                  <div className="flex h-full flex-col items-center justify-center gap-2 bg-cab-950 px-6 text-center text-[12px] text-slate-400">
                    <ExternalLink size={24} />
                    La búsqueda integrada está disponible en la app de escritorio.
                    <span className="text-slate-400">Aquí puedes pegar manualmente la letra que copiaste.</span>
                  </div>
                )}
              </div>

              <div className="flex min-h-0 flex-col bg-cab-900 p-3">
                <div className="mb-2 flex items-center justify-between gap-2">
                  <span className="text-[11px] font-bold uppercase tracking-wider text-slate-300">Letra detectada</span>
                  <span className="shrink-0 text-[11px] text-slate-400">
                    {parsedImport.sections.length} secciones · {parsedLineCount} líneas
                  </span>
                </div>
                <textarea
                  className={cx(inputClass, 'min-h-[180px] flex-1 resize-none text-[12px] leading-relaxed')}
                  placeholder={'Pega la letra o pulsa Capturar para extraerla de la página.\n\n[Verso 1]\nLínea 1\nLínea 2\n\n[Coro]\nLínea del coro'}
                  value={importText}
                  onChange={(e) => setImportText(e.target.value)}
                  onPaste={handlePasteText}
                />
                <div className="mt-2 grid grid-cols-2 gap-1.5">
                  <Btn className="h-9" onClick={() => void pasteFromClipboard()}>
                    <ClipboardPaste size={13} /> Pegar y formatear
                  </Btn>
                  <Btn className="h-9" onClick={formatCurrent} disabled={!importText.trim()}>
                    <Wand2 size={13} /> Detectar
                  </Btn>
                </div>
                <div className="mt-1.5 grid grid-cols-2 gap-1.5">
                  <Btn
                    className="h-9"
                    onClick={() => void captureFromPage(true)}
                    disabled={capturing || !window.electronAPI}
                    title="Extraer la letra de la página y crear la canción"
                  >
                    {capturing ? <Loader2 size={13} className="animate-spin" /> : <Sparkles size={13} />} Capturar e importar
                  </Btn>
                  <Btn variant="primary" className="h-9" onClick={importLyrics} disabled={!parsedImport.sections.length}>
                    <ListMusic size={13} /> Importar
                  </Btn>
                </div>
                {searchMessage && <div className="mt-2 text-[11px] text-accent-400">{searchMessage}</div>}
                <div className="mt-2 text-[11px] leading-relaxed text-slate-400">
                  Abre la canción en el navegador de la izquierda y pulsa{' '}
                  <span className="text-slate-300">Capturar</span> para extraer la letra automáticamente. También puedes
                  copiarla y pulsar <span className="text-slate-300">Pegar y formatear</span>: la app detecta título,
                  artista, secciones, acordes y texto de la página.
                </div>
              </div>
            </div>
          </div>
        </div>
      )}

      {importOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/80 p-2 sm:p-4">
          <div className="flex max-h-[92vh] w-full max-w-4xl flex-col overflow-hidden rounded-xl border border-cab-600 bg-cab-900 shadow-2xl">
            <header className="flex shrink-0 items-start gap-2 border-b border-cab-700 px-4 py-3">
              <span className="mt-0.5 flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-accent-500/15 text-accent-400">
                <Wand2 size={15} />
              </span>
              <div className="min-w-0">
                <div className="text-sm font-bold text-white">Importar letra automáticamente</div>
                <div className="mt-0.5 text-[11px] leading-relaxed text-slate-400">
                  Pega, suelta un archivo o captura la letra desde la búsqueda. Detectamos título, artista, secciones,
                  acordes y texto de la página.
                </div>
              </div>
              <Btn
                className="ml-auto h-8 shrink-0 px-2"
                title="Cerrar"
                onClick={() => {
                  setImportOpen(false)
                  resetImport()
                }}
              >
                <X size={13} />
              </Btn>
            </header>

            <div className="grid min-h-0 flex-1 grid-cols-1 overflow-auto md:grid-cols-[minmax(0,1fr)_300px] md:overflow-hidden">
              <div className="flex min-h-0 flex-col p-3">
                <div className="mb-2 flex gap-1">
                  <button
                    type="button"
                    onClick={() => setImportTab('paste')}
                    className={cx(
                      'rounded px-2.5 py-1 text-[11px] font-bold',
                      importTab === 'paste' ? 'bg-accent-500 text-cab-950' : 'bg-cab-800 text-slate-300',
                    )}
                  >
                    Pegar texto
                  </button>
                  <button
                    type="button"
                    onClick={() => setImportTab('file')}
                    className={cx(
                      'rounded px-2.5 py-1 text-[11px] font-bold',
                      importTab === 'file' ? 'bg-accent-500 text-cab-950' : 'bg-cab-800 text-slate-300',
                    )}
                  >
                    Archivo
                  </button>
                </div>

                {importTab === 'paste' ? (
                  <textarea
                    autoFocus
                    data-import-textarea
                    className={cx(inputClass, 'min-h-[240px] flex-1 resize-none leading-relaxed')}
                    placeholder={'Pega aquí la letra copiada de Google, letras.com, un .txt o un .lrc…'}
                    value={importText}
                    onChange={(e) => setImportText(e.target.value)}
                    onPaste={handlePasteText}
                  />
                ) : (
                  <div
                    onDragOver={(event) => {
                      event.preventDefault()
                      event.stopPropagation()
                      setDragActive(true)
                    }}
                    onDragLeave={(event) => {
                      event.stopPropagation()
                      setDragActive(false)
                    }}
                    onDrop={(event) => {
                      event.preventDefault()
                      event.stopPropagation()
                      setDragActive(false)
                      void importFiles(event.dataTransfer.files)
                    }}
                    className={cx(
                      'flex min-h-[240px] flex-1 flex-col items-center justify-center gap-3 rounded-xl border-2 border-dashed p-6 text-center',
                      dragActive ? 'border-accent-500 bg-accent-500/10' : 'border-cab-600 bg-cab-950/60',
                    )}
                  >
                    <FileUp size={28} className="text-accent-400" />
                    <div className="text-[12px] font-semibold text-slate-200">Suelta aquí tus archivos de letra</div>
                    <div className="text-[11px] text-slate-400">.txt · .lrc · .md · puedes soltar varias canciones a la vez</div>
                    <Btn className="h-9" onClick={() => fileInputRef.current?.click()}>
                      <FileText size={13} /> Elegir archivos
                    </Btn>
                  </div>
                )}

                {importMessage && (
                  <div className="mt-2 rounded-lg border border-accent-500/30 bg-accent-500/10 px-2.5 py-1.5 text-[11px] leading-relaxed text-accent-200">
                    {importMessage}
                  </div>
                )}

                <div className="mt-2 flex flex-wrap gap-1.5">
                  <Btn className="h-8 text-[11px]" onClick={() => void pasteFromClipboard()}>
                    <ClipboardPaste size={12} /> Pegar del portapapeles
                  </Btn>
                  <Btn className="h-8 text-[11px]" onClick={formatCurrent} disabled={!importText.trim()}>
                    <Wand2 size={12} /> Detectar secciones
                  </Btn>
                  {importText && (
                    <Btn className="h-8 text-[11px]" variant="danger" onClick={resetImport}>
                      <Trash2 size={12} /> Limpiar
                    </Btn>
                  )}
                </div>
              </div>

              <aside className="flex min-h-0 flex-col gap-2 border-t border-cab-700 bg-cab-950/50 p-3 md:border-l md:border-t-0">
                <Field label="Título detectado">
                  <input
                    data-import-title
                    className={inputClass}
                    value={importTitle}
                    onChange={(e) => {
                      setTitleEdited(true)
                      setImportTitle(e.target.value)
                    }}
                    placeholder="Canción importada"
                  />
                </Field>
                <Field label="Artista / autor">
                  <input
                    data-import-artist
                    className={inputClass}
                    value={importArtist}
                    onChange={(e) => {
                      setArtistEdited(true)
                      setImportArtist(e.target.value)
                    }}
                    placeholder="Autor desconocido"
                  />
                </Field>

                <div className="rounded-lg border border-cab-700 bg-cab-900 p-2">
                  <div className="flex items-center justify-between gap-2 text-[11px] font-bold uppercase tracking-wide text-slate-400">
                    <span className="flex items-center gap-1">
                      Vista previa
                      {parsedImport.lrc && (
                        <span className="rounded bg-sky-500/15 px-1 py-0.5 text-[11px] text-sky-300">LRC</span>
                      )}
                    </span>
                    <span className="text-accent-300">{parsedImport.sections.length} secciones</span>
                  </div>
                  <div className="mt-1.5 max-h-[30vh] space-y-1 overflow-auto pr-1">
                    {parsedImport.sections.map((section, index) => (
                      <div
                        key={section.id}
                        data-preview-label={section.label}
                        className="rounded border border-cab-800 bg-cab-950/70 px-2 py-1"
                      >
                        <div className="flex items-center gap-1.5">
                          <span className="rounded bg-accent-500/15 px-1.5 py-0.5 text-[11px] font-bold text-accent-300">
                            {index + 1}. {section.label}
                          </span>
                          <span className="ml-auto text-[11px] text-slate-400">
                            {section.lines.filter((line) => line.trim()).length} líneas
                          </span>
                        </div>
                        <div className="mt-0.5 truncate text-[11px] italic text-slate-400">
                          {section.lines.find((line) => line.trim()) || '—'}
                        </div>
                      </div>
                    ))}
                    {!parsedImport.sections.length && (
                      <div className="py-4 text-center text-[11px] text-slate-400">
                        Pega una letra para ver las secciones detectadas.
                      </div>
                    )}
                  </div>
                  <div className="mt-1.5 flex items-center justify-between text-[11px] text-slate-400">
                    <span>{parsedLineCount} líneas en total</span>
                    {parsedImport.removed > 0 && <span>{parsedImport.removed} descartadas</span>}
                  </div>
                </div>

                {song && (
                  <label className="flex cursor-pointer items-start gap-2 rounded-lg border border-cab-700 bg-cab-900 p-2 text-[11px] leading-relaxed text-slate-300">
                    <input
                      type="checkbox"
                      className="mt-0.5 accent-accent-500"
                      checked={replaceExisting}
                      onChange={(e) => setReplaceExisting(e.target.checked)}
                    />
                    <span>
                      Reemplazar la letra de <span className="font-bold text-white">“{song.title}”</span> en vez de crear
                      una canción nueva.
                    </span>
                  </label>
                )}

                <div className="mt-auto flex gap-1.5">
                  <Btn
                    className="h-9 flex-1 text-[11px]"
                    onClick={() => {
                      setImportOpen(false)
                      resetImport()
                    }}
                  >
                    Cancelar
                  </Btn>
                  <Btn
                    data-import-confirm
                    variant="primary"
                    className="h-9 flex-1 text-[11px]"
                    onClick={importLyrics}
                    disabled={!parsedImport.sections.length}
                  >
                    <ListMusic size={13} /> Importar
                  </Btn>
                </div>
              </aside>
            </div>
          </div>
        </div>
      )}
    </div>
  )
}
