import { useEffect, useMemo, useRef, useState } from 'react'
import type { ReactNode } from 'react'
import {
  Ban,
  Check,
  Circle,
  Copy,
  Focus,
  Image as ImageIcon,
  Layers,
  Monitor,
  MonitorPlay,
  Plus,
  Power,
  PowerOff,
  Radio,
  RefreshCw,
  Send,
  SkipForward,
  Trash2,
  X,
} from 'lucide-react'
import type {
  Background,
  LiveState,
  ScreenConfig,
  ScreenMode,
  ScreenPin,
  ScreensInfo,
  Slide,
  TitleDesign,
} from '../../shared/types'
import { BIBLE_BOOKS } from '../../shared/seed'
import { buildPassageSlides, packSong } from '../../shared/slides'
import { themeBackgroundId } from '../../shared/themes'
import { uid } from '../../shared/utils'
import { useApp } from '../context/AppContext'
import { mediaSrc } from '../media'
import { Btn, Field, cx, inputClass } from './ui'
import { OutputStage } from './OutputStage'

interface Props {
  live: LiveState
  nextSlide: Slide | null
}

type PickerTab = 'live' | 'service' | 'songs' | 'bible' | 'backgrounds' | 'titles' | 'text'

const PICKER_TABS: Array<{ id: PickerTab; label: string }> = [
  { id: 'live', label: 'Al aire' },
  { id: 'service', label: 'Show' },
  { id: 'songs', label: 'Canciones' },
  { id: 'bible', label: 'Biblia' },
  { id: 'backgrounds', label: 'Fondos' },
  { id: 'titles', label: 'Títulos' },
  { id: 'text', label: 'Texto libre' },
]

const MODE_OPTIONS: Array<{ id: ScreenMode; label: string; icon: ReactNode }> = [
  { id: 'live', label: 'En vivo', icon: <Radio size={10} /> },
  { id: 'pinned', label: 'Fijo', icon: <Layers size={10} /> },
  { id: 'black', label: 'Negro', icon: <Ban size={10} /> },
  { id: 'logo', label: 'Logo', icon: <ImageIcon size={10} /> },
]

const SELECT =
  'h-8 w-full rounded bg-cab-950 px-2 pr-6 text-[11px] text-slate-100 outline-none ring-1 ring-cab-600 focus:ring-accent-500'

function ScreenPreview({ state }: { state: LiveState }) {
  return (
    <div className="aspect-video overflow-hidden rounded-lg border border-cab-700 bg-black">
      <OutputStage state={state} preview />
    </div>
  )
}

function SlideOption({ slide, onPick }: { slide: Slide; onPick: () => void }) {
  return (
    <button
      type="button"
      onClick={onPick}
      className="flex min-h-[72px] flex-col gap-1 rounded-lg border border-cab-700 bg-cab-950/70 p-2 text-left transition hover:border-accent-500 hover:bg-cab-800"
    >
      <span className="truncate text-[11px] font-bold text-accent-300">
        {slide.caption || slide.title || 'Diapositiva'}
      </span>
      <span className="line-clamp-3 whitespace-pre-line text-[11px] leading-snug text-slate-300">
        {slide.lines.join('\n') || 'Sin texto'}
      </span>
    </button>
  )
}

function BackgroundThumb({ bg }: { bg: Background }) {
  return (
    <div className="relative h-16 w-full overflow-hidden rounded bg-cab-950">
      {bg.kind === 'gradient' && <div className="h-full w-full" style={{ background: bg.value }} />}
      {bg.kind === 'animated' && <div className={cx('cps-animated-bg', `cps-bg-${bg.value}`)} />}
      {bg.kind === 'image' && <img src={mediaSrc(bg.value)} alt="" className="h-full w-full object-cover" />}
      {bg.kind === 'video' && (
        <video src={mediaSrc(bg.value)} autoPlay loop muted playsInline className="h-full w-full object-cover" />
      )}
    </div>
  )
}

function BackgroundOption({ bg, onPick }: { bg: Background; onPick: () => void }) {
  return (
    <button
      type="button"
      onClick={onPick}
      className="overflow-hidden rounded-lg border border-cab-700 bg-cab-950/70 p-1 text-left transition hover:border-accent-500 hover:bg-cab-800"
    >
      <BackgroundThumb bg={bg} />
      <span className="mt-1 block truncate px-1 text-[11px] font-semibold text-slate-300">{bg.name}</span>
    </button>
  )
}

function Empty({ text }: { text: string }) {
  return (
    <div className="rounded-lg border border-dashed border-cab-700 px-4 py-10 text-center text-[11px] text-slate-400">
      {text}
    </div>
  )
}

function ChipToggle({
  active,
  onClick,
  children,
  title,
}: {
  active: boolean
  onClick: () => void
  children: ReactNode
  title: string
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      aria-label={title} title={title}
      className={cx(
        'flex h-6 items-center gap-1 rounded border px-2 text-[11px] font-semibold transition',
        active
          ? 'border-accent-500/50 bg-accent-500/10 text-accent-200'
          : 'border-cab-700 bg-cab-950 text-slate-400 hover:text-slate-300',
      )}
    >
      {active ? <Check size={9} /> : <Circle size={9} />}
      {children}
    </button>
  )
}

interface PinPickerProps {
  live: LiveState
  nextSlide: Slide | null
  screens: ScreenConfig[]
  screenId: string
  onClose: () => void
  onPick: (pin: ScreenPin, targets: string[]) => void
}

function PinPicker({ live, nextSlide, screens, screenId, onClose, onPick }: PinPickerProps) {
  const { data, loadBible } = useApp()
  const [tab, setTab] = useState<PickerTab>('live')
  const [serviceIndex, setServiceIndex] = useState(0)
  const [songId, setSongId] = useState(data.songs[0]?.id ?? '')
  const [bibleId, setBibleId] = useState(data.bibles[0]?.id ?? '')
  const [bookId, setBookId] = useState('genesis')
  const [chapter, setChapter] = useState(1)
  const [fromVerse, setFromVerse] = useState(1)
  const [toVerse, setToVerse] = useState(1)
  const [freeText, setFreeText] = useState('')
  const [textBgId, setTextBgId] = useState(data.activeBackgroundId ?? '')
  const [targets, setTargets] = useState<Set<string>>(() => new Set([screenId]))
  const requestedBibles = useRef<Set<string>>(new Set())

  const book = BIBLE_BOOKS.find((candidate) => candidate.id === bookId) ?? BIBLE_BOOKS[0]
  const bible = data.bibles.find((candidate) => candidate.id === bibleId) ?? data.bibles[0] ?? null
  const song = data.songs.find((candidate) => candidate.id === songId) ?? data.songs[0] ?? null

  const songSlides = useMemo(() => (song ? packSong(song, data.settings) : []), [song, data.settings])

  const passageSlides = useMemo(() => {
    if (!bible) return []
    const start = Math.max(1, fromVerse)
    const end = Math.max(start, toVerse)
    return buildPassageSlides(book.id, book.name, Math.max(1, chapter), start, end, bible)
  }, [bible, book.id, book.name, chapter, fromVerse, toVerse])

  useEffect(() => {
    if (!bible) return
    if (Object.keys(bible.verses ?? {}).length > 0) return
    if (requestedBibles.current.has(bible.id)) return
    requestedBibles.current.add(bible.id)
    void loadBible(bible.id)
  }, [bible, loadBible])

  useEffect(() => {
    if (serviceIndex >= data.service.length) setServiceIndex(0)
  }, [data.service.length, serviceIndex])

  const bgById = (id?: string | null) => data.backgrounds.find((bg) => bg.id === id) ?? null

  const apply = (pin: ScreenPin) => onPick(pin, [...targets])

  const toggleTarget = (id: string) => {
    setTargets((current) => {
      const next = new Set(current)
      if (next.has(id)) next.delete(id)
      else next.add(id)
      return next
    })
  }

  const allTargets = screens.length > 0 && screens.every((screen) => targets.has(screen.id))
  const toggleAllTargets = () => {
    setTargets(allTargets ? new Set() : new Set(screens.map((screen) => screen.id)))
  }

  const pinSlide = (slide: Slide, backgroundId?: string | null) => {
    apply({
      label: slide.caption || slide.title || 'Diapositiva',
      slide: structuredClone(slide),
      background: bgById(backgroundId ?? slide.backgroundId ?? data.activeBackgroundId),
      updatedAt: Date.now(),
    })
  }

  const pinLive = () => {
    if (!live.slide && !live.background) return
    apply({
      label: live.slide ? live.slide.caption || live.slide.title || 'Lo que está al aire' : 'Fondo actual',
      slide: live.slide ? structuredClone(live.slide) : null,
      background: live.background ? structuredClone(live.background) : null,
      updatedAt: Date.now(),
    })
  }

  const pinNext = () => {
    if (!nextSlide) return
    apply({
      label: nextSlide.caption || nextSlide.title || 'Siguiente diapositiva',
      slide: structuredClone(nextSlide),
      background: bgById(nextSlide.backgroundId ?? live.background?.id),
      updatedAt: Date.now(),
    })
  }

  const pinTitle = (design: TitleDesign) => {
    const slide: Slide = {
      id: uid('t-'),
      kind: 'title',
      title: design.name,
      caption: design.name,
      lines: design.lines.map((line) => line.text).filter((text) => text.trim().length > 0),
      backgroundId: design.backgroundId ?? undefined,
      titleDesign: structuredClone(design),
    }
    pinSlide(slide, design.backgroundId)
  }

  const pinText = () => {
    const lines = freeText
      .split(/\r?\n/)
      .map((line) => line.trim())
      .filter(Boolean)
    if (!lines.length) return
    apply({
      label: 'Texto libre',
      slide: {
        id: uid('t-'),
        kind: 'text',
        title: 'Aviso',
        caption: '',
        lines,
        backgroundId: textBgId || undefined,
      },
      background: bgById(textBgId),
      updatedAt: Date.now(),
    })
  }

  const nextLive = nextSlide
    ? ({
        ...live,
        slide: nextSlide,
        background: bgById(nextSlide.backgroundId ?? themeBackgroundId(live.themes, nextSlide) ?? live.background?.id),
      } as LiveState)
    : null

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/80 p-3">
      <div className="flex max-h-[88vh] w-full max-w-5xl flex-col overflow-hidden rounded-xl border border-cab-600 bg-cab-900 shadow-2xl">
        <header className="flex items-center gap-2 border-b border-cab-700 bg-cab-950 px-4 py-3">
          <Monitor size={16} className="text-accent-400" />
          <div className="min-w-0 flex-1">
            <div className="truncate text-sm font-bold text-white">Compartir contenido en pantallas</div>
            <div className="text-[11px] text-slate-400">
              Marca las pantallas de destino y elige qué se proyectará en ellas.
            </div>
          </div>
          <Btn className="h-8 px-2" onClick={onClose} title="Cerrar">
            <X size={13} />
          </Btn>
        </header>

        <div className="flex flex-wrap gap-1 border-b border-cab-700 bg-cab-900/60 px-3 py-2">
          {PICKER_TABS.map((item) => (
            <button
              key={item.id}
              type="button"
              onClick={() => setTab(item.id)}
              className={cx(
                'rounded px-2.5 py-1 text-[11px] font-semibold transition-colors',
                tab === item.id ? 'bg-accent-500 text-cab-950' : 'text-slate-400 hover:bg-cab-800 hover:text-white',
              )}
            >
              {item.label}
            </button>
          ))}
        </div>

        <div className="min-h-0 flex-1 overflow-auto p-3">
          {tab === 'live' && (
            <div className="grid gap-3 md:grid-cols-2">
              <div className="rounded-lg border border-cab-700 bg-cab-950/40 p-2">
                <div className="mb-1 flex items-center justify-between">
                  <span className="text-[11px] font-bold uppercase tracking-wide text-slate-400">Lo que está al aire</span>
                  <span className="truncate text-[11px] text-slate-400">
                    {live.slide ? live.slide.caption || live.slide.title : live.background ? live.background.name : 'nada'}
                  </span>
                </div>
                <ScreenPreview state={live} />
                <Btn
                  variant="primary"
                  className="mt-2 w-full"
                  onClick={pinLive}
                  disabled={!live.slide && !live.background}
                >
                  <Check size={12} /> Fijar este contenido
                </Btn>
              </div>

              <div className="rounded-lg border border-cab-700 bg-cab-950/40 p-2">
                <div className="mb-1 flex items-center justify-between">
                  <span className="text-[11px] font-bold uppercase tracking-wide text-slate-400">Siguiente diapositiva</span>
                  <span className="text-[11px] text-slate-400">{nextSlide ? 'preparada' : 'fin del show'}</span>
                </div>
                {nextLive ? (
                  <>
                    <ScreenPreview state={nextLive} />
                    <Btn className="mt-2 w-full" onClick={pinNext}>
                      <SkipForward size={12} /> Fijar la siguiente
                    </Btn>
                  </>
                ) : (
                  <div className="flex aspect-video items-center justify-center rounded-lg border border-dashed border-cab-700 text-[11px] text-slate-400">
                    No hay una diapositiva siguiente
                  </div>
                )}
              </div>
            </div>
          )}

          {tab === 'service' &&
            (data.service.length ? (
              <div className="space-y-3">
                <select
                  className={SELECT}
                  value={serviceIndex}
                  onChange={(event) => setServiceIndex(Number(event.target.value))}
                >
                  {data.service.map((item, index) => (
                    <option key={item.id} value={index}>
                      {index + 1}. {item.title} ({item.slides.length} diap.)
                    </option>
                  ))}
                </select>
                <div className="grid grid-cols-2 gap-2 sm:grid-cols-3 lg:grid-cols-4">
                  {(data.service[serviceIndex]?.slides ?? []).map((slide) => (
                    <SlideOption
                      key={slide.id}
                      slide={slide}
                      onPick={() => pinSlide(slide, data.service[serviceIndex]?.backgroundId)}
                    />
                  ))}
                </div>
              </div>
            ) : (
              <Empty text="El show está vacío. Añade canciones, versículos o medios al Run of Show." />
            ))}

          {tab === 'songs' &&
            (data.songs.length ? (
              <div className="space-y-3">
                <select className={SELECT} value={song?.id ?? ''} onChange={(event) => setSongId(event.target.value)}>
                  {data.songs.map((candidate) => (
                    <option key={candidate.id} value={candidate.id}>
                      {candidate.title}
                    </option>
                  ))}
                </select>
                <div className="grid grid-cols-2 gap-2 sm:grid-cols-3 lg:grid-cols-4">
                  {songSlides.map((slide) => (
                    <SlideOption key={slide.id} slide={slide} onPick={() => pinSlide(slide, song?.backgroundId)} />
                  ))}
                </div>
              </div>
            ) : (
              <Empty text="No hay canciones guardadas." />
            ))}

          {tab === 'bible' && (
            <div className="space-y-3">
              <div className="grid grid-cols-2 gap-2 sm:grid-cols-5">
                <Field label="Versión">
                  <select className={SELECT} value={bible?.id ?? ''} onChange={(event) => setBibleId(event.target.value)}>
                    {data.bibles.map((candidate) => (
                      <option key={candidate.id} value={candidate.id}>
                        {candidate.name}
                      </option>
                    ))}
                  </select>
                </Field>
                <Field label="Libro">
                  <select className={SELECT} value={bookId} onChange={(event) => setBookId(event.target.value)}>
                    {BIBLE_BOOKS.map((candidate) => (
                      <option key={candidate.id} value={candidate.id}>
                        {candidate.name}
                      </option>
                    ))}
                  </select>
                </Field>
                <Field label="Capítulo">
                  <input
                    type="number"
                    min={1}
                    max={book.chapters}
                    className={inputClass}
                    value={chapter}
                    onChange={(event) => setChapter(Number(event.target.value) || 1)}
                  />
                </Field>
                <Field label="Desde">
                  <input
                    type="number"
                    min={1}
                    className={inputClass}
                    value={fromVerse}
                    onChange={(event) => setFromVerse(Number(event.target.value) || 1)}
                  />
                </Field>
                <Field label="Hasta">
                  <input
                    type="number"
                    min={1}
                    className={inputClass}
                    value={toVerse}
                    onChange={(event) => setToVerse(Number(event.target.value) || 1)}
                  />
                </Field>
              </div>
              {bible && Object.keys(bible.verses ?? {}).length === 0 && (
                <div className="text-[11px] text-amber-400">Cargando el texto de la versión…</div>
              )}
              <div className="grid grid-cols-2 gap-2 sm:grid-cols-3 lg:grid-cols-4">
                {passageSlides.map((slide) => (
                  <SlideOption key={slide.id} slide={slide} onPick={() => pinSlide(slide)} />
                ))}
              </div>
            </div>
          )}

          {tab === 'backgrounds' && (
            <div className="grid grid-cols-2 gap-2 sm:grid-cols-3 lg:grid-cols-4">
              {data.backgrounds.map((bg) => (
                <BackgroundOption
                  key={bg.id}
                  bg={bg}
                  onPick={() =>
                    apply({
                      label: bg.name,
                      slide: null,
                      background: structuredClone(bg),
                      updatedAt: Date.now(),
                    })
                  }
                />
              ))}
            </div>
          )}

          {tab === 'titles' &&
            (data.titleDesigns.length ? (
              <div className="grid grid-cols-2 gap-2 sm:grid-cols-3 lg:grid-cols-4">
                {data.titleDesigns.map((design) => (
                  <button
                    key={design.id}
                    type="button"
                    onClick={() => pinTitle(design)}
                    className="flex min-h-[72px] flex-col gap-1 rounded-lg border border-cab-700 bg-cab-950/70 p-2 text-left transition hover:border-accent-500 hover:bg-cab-800"
                  >
                    <span className="truncate text-[11px] font-bold text-accent-300">{design.name}</span>
                    <span className="line-clamp-2 text-[11px] leading-snug text-slate-300">
                      {design.lines.map((line) => line.text).filter(Boolean).join(' · ') || 'Sin texto'}
                    </span>
                  </button>
                ))}
              </div>
            ) : (
              <Empty text="No hay diseños de títulos." />
            ))}

          {tab === 'text' && (
            <div className="grid gap-3 md:grid-cols-[minmax(0,1fr)_260px]">
              <textarea
                className="min-h-[180px] rounded-lg bg-cab-950/80 px-3 py-2 text-sm text-slate-100 outline-none ring-1 ring-white/10 focus:ring-accent-500"
                placeholder="Escribe el texto que se proyectará en esta pantalla…"
                value={freeText}
                onChange={(event) => setFreeText(event.target.value)}
              />
              <div className="space-y-2">
                <Field label="Fondo">
                  <select className={SELECT} value={textBgId} onChange={(event) => setTextBgId(event.target.value)}>
                    <option value="">Sin fondo</option>
                    {data.backgrounds.map((bg) => (
                      <option key={bg.id} value={bg.id}>
                        {bg.name}
                      </option>
                    ))}
                  </select>
                </Field>
                <Btn variant="primary" className="w-full" onClick={pinText} disabled={!freeText.trim()}>
                  <Check size={12} /> Fijar texto
                </Btn>
              </div>
            </div>
          )}
        </div>

        <footer className="flex flex-wrap items-center gap-1.5 border-t border-cab-700 bg-cab-950/90 px-3 py-2">
          <span className="flex items-center gap-1 text-[11px] font-bold uppercase tracking-wide text-slate-400">
            <Send size={10} /> Compartir en
          </span>
          {screens.map((screen) => (
            <button
              key={screen.id}
              type="button"
              onClick={() => toggleTarget(screen.id)}
              className={cx(
                'flex items-center gap-1 rounded border px-2 py-1 text-[11px] font-semibold transition',
                targets.has(screen.id)
                  ? 'border-accent-500/60 bg-accent-500/10 text-accent-200'
                  : 'border-cab-700 bg-cab-900 text-slate-400 hover:text-white',
              )}
            >
              {targets.has(screen.id) ? <Check size={10} /> : <Circle size={10} />}
              {screen.name}
            </button>
          ))}
          <button
            type="button"
            onClick={toggleAllTargets}
            className="rounded border border-cab-700 px-2 py-1 text-[11px] font-semibold text-slate-400 hover:text-white"
          >
            {allTargets ? 'Quitar todas' : 'Todas'}
          </button>
          <span className="ml-auto text-[11px] text-slate-400">
            {targets.size} pantalla{targets.size === 1 ? '' : 's'} · elige un contenido para enviarlo
          </span>
        </footer>
      </div>
    </div>
  )
}

export function ScreensTab({ live, nextSlide }: Props) {
  const { data } = useApp()
  const [info, setInfo] = useState<ScreensInfo | null>(null)
  const [busy, setBusy] = useState(false)
  const [message, setMessage] = useState('')
  const [pickerFor, setPickerFor] = useState<string | null>(null)
  const [selected, setSelected] = useState<Set<string>>(() => new Set())
  const identifyTimers = useRef<Record<string, number>>({})

  const available = Boolean(window.electronAPI)
  const screens = info?.screens ?? []
  const displays = info?.displays ?? []
  const openIds = new Set(info?.open ?? [])
  const screensRef = useRef<ScreenConfig[]>([])

  useEffect(() => {
    screensRef.current = screens
  }, [screens])

  useEffect(() => {
    const timers = identifyTimers.current
    return () => {
      for (const timer of Object.values(timers)) window.clearTimeout(timer)
    }
  }, [])

  useEffect(() => {
    if (!message) return
    const timer = window.setTimeout(() => setMessage(''), 5000)
    return () => window.clearTimeout(timer)
  }, [message])

  useEffect(() => {
    if (!window.electronAPI) return
    let alive = true
    void window.electronAPI
      .screensList()
      .then((next) => {
        if (alive) setInfo(next)
      })
      .catch(() => {
        if (alive) setMessage('No se pudieron leer las pantallas.')
      })
    const unsubscribe = window.electronAPI.onScreens((next) => {
      if (alive) setInfo(next)
    })
    return () => {
      alive = false
      unsubscribe()
    }
  }, [])

  const persist = async (next: ScreenConfig[], note?: string) => {
    if (!window.electronAPI) return
    setBusy(true)
    try {
      const saved = await window.electronAPI.screensSave(next)
      screensRef.current = saved.screens
      setInfo(saved)
      if (note) setMessage(note)
    } catch (error) {
      setMessage(`No se pudieron guardar las pantallas: ${String(error)}`)
    } finally {
      setBusy(false)
    }
  }

  const patchMany = async (ids: string[], patch: Partial<ScreenConfig>) => {
    if (!ids.length) return
    const set = new Set(ids)
    const next = screensRef.current.map((screen) => (set.has(screen.id) ? { ...screen, ...patch } : screen))
    await persist(next)
  }

  const patchScreen = (id: string, patch: Partial<ScreenConfig>) => {
    void patchMany([id], patch)
  }

  const targetIds = () => {
    const all = screensRef.current
    if (!selected.size) return all.map((screen) => screen.id)
    return all.filter((screen) => selected.has(screen.id)).map((screen) => screen.id)
  }

  const renameScreen = (id: string, name: string) => {
    setInfo((current) =>
      current
        ? { ...current, screens: current.screens.map((screen) => (screen.id === id ? { ...screen, name } : screen)) }
        : current,
    )
  }

  const addScreen = (displayId?: number) => {
    const current = screensRef.current
    const used = new Set(current.map((screen) => screen.displayId))
    const mainId = info?.mainDisplayId ?? null
    // No asignar por defecto el monitor del programa ni uno ya ocupado.
    const free =
      typeof displayId === 'number'
        ? displayId
        : displays.find((display) => !display.primary && display.id !== mainId && !used.has(display.id))?.id ?? null
    const next: ScreenConfig = {
      id: uid('scr-'),
      name: `Pantalla ${current.length + 2}`,
      displayId: free,
      mode: 'live',
      pin: null,
      enabled: true,
      showText: true,
      showTimer: true,
      showLogo: true,
    }
    void persist([...current, next], 'Pantalla añadida. Asigna su monitor y su contenido.')
  }

  const duplicateScreen = (screen: ScreenConfig) => {
    const current = screensRef.current
    const used = new Set(current.map((candidate) => candidate.displayId))
    const mainId = info?.mainDisplayId ?? null
    const free =
      displays.find((display) => !display.primary && display.id !== mainId && !used.has(display.id))?.id ?? null
    const copy: ScreenConfig = {
      ...structuredClone(screen),
      id: uid('scr-'),
      name: `${screen.name} (copia)`,
      displayId: free,
      enabled: false,
    }
    void persist([...current, copy], 'Pantalla duplicada. Asígnale un monitor y ábrela.')
  }

  const refresh = async () => {
    if (!window.electronAPI) return
    try {
      setInfo(await window.electronAPI.screensRefresh())
      setMessage('Monitores actualizados.')
    } catch {
      setMessage('No se pudieron actualizar los monitores.')
    }
  }

  const toggleSelected = (id: string) => {
    setSelected((current) => {
      const next = new Set(current)
      if (next.has(id)) next.delete(id)
      else next.add(id)
      return next
    })
  }

  const allSelected = screens.length > 0 && screens.every((screen) => selected.has(screen.id))
  const toggleAllSelected = () => {
    setSelected(allSelected ? new Set() : new Set(screens.map((screen) => screen.id)))
  }

  const pinFromLive = (): ScreenPin | null => {
    if (!live.slide && !live.background) return null
    return {
      label: live.slide ? live.slide.caption || live.slide.title || 'Lo que está al aire' : 'Fondo actual',
      slide: live.slide ? structuredClone(live.slide) : null,
      background: live.background ? structuredClone(live.background) : null,
      updatedAt: Date.now(),
    }
  }

  const pinFromSlide = (slide: Slide): ScreenPin => ({
    label: slide.caption || slide.title || 'Diapositiva',
    slide: structuredClone(slide),
    background: data.backgrounds.find((bg) => bg.id === (slide.backgroundId ?? live.background?.id)) ?? null,
    updatedAt: Date.now(),
  })

  const sharePin = async (pin: ScreenPin | null, label: string) => {
    const ids = targetIds()
    if (!pin) {
      setMessage('No hay contenido para compartir.')
      return
    }
    if (!ids.length) {
      setMessage('No hay pantallas de destino.')
      return
    }
    await patchMany(ids, { mode: 'pinned', pin })
    setMessage(`${label} enviado a ${ids.length} pantalla${ids.length === 1 ? '' : 's'}.`)
  }

  const shareToScreen = async (screen: ScreenConfig, pin: ScreenPin | null, label: string) => {
    if (!pin) {
      setMessage('No hay contenido para compartir.')
      return
    }
    await patchMany([screen.id], { mode: 'pinned', pin })
    setMessage(`${label} → ${screen.name}.`)
  }

  const applyMode = async (mode: ScreenMode, label: string) => {
    const ids = targetIds()
    if (!ids.length) {
      setMessage('No hay pantallas de destino.')
      return
    }
    await patchMany(ids, { mode })
    setMessage(`${label} en ${ids.length} pantalla${ids.length === 1 ? '' : 's'}.`)
  }

  const identify = (screen: ScreenConfig) => {
    const previous = { mode: screen.mode, pin: screen.pin }
    const pin: ScreenPin = {
      label: `Identificar: ${screen.name}`,
      slide: {
        id: uid('t-'),
        kind: 'text',
        title: 'Identificación',
        caption: 'IDENTIFICACIÓN DE PANTALLA',
        lines: [screen.name],
      },
      background: {
        id: uid('bg-'),
        name: 'Identificación',
        kind: 'gradient',
        value: 'linear-gradient(135deg, #0f172a 0%, #1d4ed8 55%, #0ea5e9 100%)',
      },
      updatedAt: Date.now(),
    }
    void patchMany([screen.id], { mode: 'pinned', pin })
    window.clearTimeout(identifyTimers.current[screen.id])
    identifyTimers.current[screen.id] = window.setTimeout(() => {
      void patchMany([screen.id], previous)
      delete identifyTimers.current[screen.id]
    }, 4000)
    setMessage(`Mostrando identificación en ${screen.name} durante 4 s.`)
  }

  const pickerScreen = screens.find((screen) => screen.id === pickerFor) ?? null

  return (
    <div className="flex h-full min-h-0 flex-col gap-2 overflow-auto p-3">
      <div className="flex flex-wrap items-center gap-2">
        <div className="min-w-0 flex-1">
          <h2 className="flex items-center gap-2 text-sm font-bold text-white">
            <Monitor size={16} className="text-accent-400" /> Pantallas
            <span className="rounded bg-cab-800 px-1.5 py-0.5 font-mono text-[11px] font-normal text-slate-400">
              {screens.length}
            </span>
          </h2>
          <p className="text-[11px] leading-relaxed text-slate-400">
            La salida principal siempre proyecta el programa. Cada pantalla extra puede espejarlo o mostrar contenido
            fijo, negro o el logo. Comparte contenido a una o varias pantallas a la vez.
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-1.5">
          <Btn className="h-8 px-2 text-[11px]" onClick={() => void refresh()} disabled={!available || busy}>
            <RefreshCw size={12} /> Monitores
          </Btn>
          <Btn
            className="h-8 px-2 text-[11px]"
            onClick={() => void patchMany(screensRef.current.map((screen) => screen.id), { enabled: true })}
            disabled={!available || busy || !screens.length}
            title="Abrir todas las pantallas"
          >
            <Power size={12} /> Abrir
          </Btn>
          <Btn
            className="h-8 px-2 text-[11px]"
            onClick={() => void patchMany(screensRef.current.map((screen) => screen.id), { enabled: false })}
            disabled={!available || busy || !screens.length}
            title="Cerrar todas las pantallas"
          >
            <PowerOff size={12} /> Cerrar
          </Btn>
          <Btn variant="primary" className="h-8 px-2 text-[11px]" onClick={() => addScreen()} disabled={!available || busy}>
            <Plus size={13} /> Añadir pantalla
          </Btn>
        </div>
      </div>

      {!available && (
        <div className="rounded-lg border border-amber-700/50 bg-amber-950/30 px-3 py-2 text-[11px] text-amber-300">
          La gestión de pantallas está disponible en la app de escritorio.
        </div>
      )}

      {message && (
        <div className="rounded-lg border border-accent-700/50 bg-accent-950/30 px-3 py-1.5 text-[11px] text-accent-300">
          {message}
        </div>
      )}

      {screens.length > 0 && (
        <div className="rounded-xl border border-cab-700 bg-cab-900/70 p-2">
          <div className="flex flex-wrap items-center gap-1.5">
            <span className="flex items-center gap-1.5 text-[11px] font-bold uppercase tracking-wide text-slate-400">
              <Send size={11} className="text-accent-400" /> Compartir
            </span>
            <Btn
              className="h-7 px-2 text-[11px]"
              onClick={() => void sharePin(pinFromLive(), 'Lo que está al aire')}
              disabled={!live.slide && !live.background}
            >
              <Radio size={10} /> Al aire
            </Btn>
            <Btn
              className="h-7 px-2 text-[11px]"
              onClick={() => void sharePin(nextSlide ? pinFromSlide(nextSlide) : null, 'Siguiente diapositiva')}
              disabled={!nextSlide}
            >
              <SkipForward size={10} /> Siguiente
            </Btn>
            <Btn
              className="h-7 px-2 text-[11px]"
              onClick={() =>
                void sharePin(
                  live.background
                    ? { label: live.background.name, slide: null, background: structuredClone(live.background), updatedAt: Date.now() }
                    : null,
                  'Fondo actual',
                )
              }
              disabled={!live.background}
            >
              <ImageIcon size={10} /> Fondo
            </Btn>
            <Btn className="h-7 px-2 text-[11px]" onClick={() => void applyMode('logo', 'Logo')}>
              <ImageIcon size={10} /> Logo
            </Btn>
            <Btn className="h-7 px-2 text-[11px]" onClick={() => void applyMode('black', 'Negro')}>
              <Ban size={10} /> Negro
            </Btn>
            <Btn className="h-7 px-2 text-[11px]" onClick={() => void applyMode('live', 'Programa en vivo')}>
              <Radio size={10} /> En vivo
            </Btn>

            <div className="ml-auto flex items-center gap-2">
              <label className="flex items-center gap-1 text-[11px] text-slate-400">
                <input
                  type="checkbox"
                  className="accent-accent-500"
                  checked={allSelected}
                  onChange={toggleAllSelected}
                />
                Todas
              </label>
              <span className="text-[11px] text-slate-400">
                {selected.size ? `${selected.size} marcadas` : 'sin marcar = todas'}
              </span>
            </div>
          </div>
        </div>
      )}

      <div className="flex flex-wrap gap-1.5">
        {displays.map((display) => {
          const assigned = screens.filter((screen) => screen.displayId === display.id)
          const isMain = info?.mainDisplayId === display.id
          const free = !assigned.length && !isMain
          return (
            <button
              key={display.id}
              type="button"
              disabled={!free || !available}
              onClick={() => free && addScreen(display.id)}
              aria-label={free ? 'Añadir una pantalla en este monitor' : undefined} title={free ? 'Añadir una pantalla en este monitor' : undefined}
              className={cx(
                'rounded-lg border px-2 py-1 text-left text-[11px] transition',
                assigned.length || isMain ? 'border-accent-600/60 bg-accent-950/30' : 'border-cab-700 bg-cab-900',
                free && 'hover:border-accent-500 hover:bg-cab-800',
              )}
            >
              <div className="flex items-center gap-1 font-semibold text-slate-200">
                <Monitor size={11} /> {display.label}
                {isMain ? ' · Programa' : display.primary ? ' · Principal' : ''}
              </div>
              <div className="text-slate-400">
                {display.width}×{display.height}
                {assigned.length ? ` · ${assigned.map((screen) => screen.name).join(', ')}` : ''}
                {free ? ' · Libre (clic para añadir)' : ''}
              </div>            </button>
          )
        })}
      </div>

      {screens.length === 0 ? (
        <div className="flex flex-1 flex-col items-center justify-center gap-2 rounded-xl border border-dashed border-cab-700 bg-cab-900/40 p-8 text-center">
          <Monitor size={30} className="text-slate-500" />
          <div className="text-sm font-semibold text-slate-300">Aún no hay pantallas extra</div>
          <p className="max-w-md text-[11px] leading-relaxed text-slate-400">
            Conecta un monitor o proyector y pulsa “Añadir pantalla”. Cada pantalla puede mostrar lo mismo que la salida
            principal, contenido fijo, negro o el logo. También puedes compartir cualquier contenido a varias pantallas a
            la vez.
          </p>
          <Btn variant="primary" onClick={() => addScreen()} disabled={!available}>
            <Plus size={13} /> Añadir pantalla
          </Btn>
        </div>
      ) : (
        <div className="grid gap-2 lg:grid-cols-2">
          {screens.map((screen) => {
            const monitorMissing =
              screen.displayId !== null && !displays.some((display) => display.id === screen.displayId)
            const display = displays.find((candidate) => candidate.id === screen.displayId) ?? null
            let previewState: LiveState = live
            if (screen.mode === 'black') previewState = { ...live, blackout: true }
            else if (screen.mode === 'logo') previewState = { ...live, slide: null, background: null, blackout: false }
            else if (screen.mode === 'pinned')
              previewState = screen.pin
                ? { ...live, slide: screen.pin.slide, background: screen.pin.background }
                : { ...live, slide: null, background: null }
            if (screen.showText === false) previewState = { ...previewState, textVisible: false }
            if (screen.showTimer === false)
              previewState = { ...previewState, timer: { ...previewState.timer, visible: false } }
            if (screen.showLogo === false)
              previewState = { ...previewState, logoVisible: false, idleLogoEnabled: false }

            const previewLabel =
              screen.mode === 'live'
                ? 'Programa en vivo'
                : screen.mode === 'black'
                  ? 'Pantalla en negro'
                  : screen.mode === 'logo'
                    ? 'Logo en espera'
                    : screen.pin
                      ? screen.pin.label
                      : 'Sin contenido fijo'

            return (
              <div
                key={screen.id}
                className={cx(
                  'overflow-hidden rounded-xl border bg-cab-900 shadow-sm transition',
                  screen.enabled ? 'border-accent-600/60' : 'border-cab-700',
                  selected.has(screen.id) && 'ring-1 ring-accent-500/70',
                )}
              >
                <div className="flex items-center gap-2 border-b border-cab-700 bg-cab-950/40 px-2.5 py-2">
                  <input
                    type="checkbox"
                    className="accent-accent-500"
                    checked={selected.has(screen.id)}
                    onChange={() => toggleSelected(screen.id)}
                    title="Seleccionar pantalla"
                  />
                  <Monitor size={14} className="shrink-0 text-accent-400" />
                  <input
                    className="min-w-0 flex-1 rounded bg-transparent px-1 py-0.5 text-sm font-bold text-slate-100 outline-none hover:bg-cab-800 focus:bg-cab-800 focus:ring-1 focus:ring-accent-500"
                    value={screen.name}
                    onChange={(event) => renameScreen(screen.id, event.target.value)}
                    onBlur={(event) => void patchScreen(screen.id, { name: event.target.value })}
                    onKeyDown={(event) => {
                      if (event.key === 'Enter') (event.target as HTMLInputElement).blur()
                    }}
                    title="Nombre de la pantalla"
                  />
                  <span
                    className={cx(
                      'rounded px-1.5 py-0.5 text-[11px] font-bold',
                      openIds.has(screen.id) ? 'bg-emerald-950 text-emerald-300' : 'bg-cab-800 text-slate-400',
                    )}
                  >
                    {openIds.has(screen.id) ? 'ABIERTA' : 'CERRADA'}
                  </span>
                  <Btn
                    className="h-7 w-7 p-0"
                    title="Duplicar pantalla"
                    onClick={() => duplicateScreen(screen)}
                  >
                    <Copy size={11} />
                  </Btn>
                  <Btn
                    className="h-7 px-2 text-[11px]"
                    variant={screen.enabled ? 'ghost' : 'primary'}
                    onClick={() => void patchScreen(screen.id, { enabled: !screen.enabled })}
                    title={screen.enabled ? 'Cerrar esta pantalla' : 'Abrir esta pantalla'}
                  >
                    {screen.enabled ? <Power size={11} /> : <MonitorPlay size={11} />}
                    {screen.enabled ? 'Cerrar' : 'Abrir'}
                  </Btn>
                  <Btn
                    variant="danger"
                    className="h-7 w-7 p-0"
                    title="Eliminar pantalla"
                    onClick={() => {
                      if (!window.confirm(`¿Eliminar la pantalla “${screen.name}”?`)) return
                      void persist(screensRef.current.filter((candidate) => candidate.id !== screen.id))
                    }}
                  >
                    <Trash2 size={12} />
                  </Btn>
                </div>

                <div className="grid gap-3 p-3 md:grid-cols-[minmax(0,1fr)_240px]">
                  <div className="min-w-0 space-y-2">
                    <div className="grid gap-2 sm:grid-cols-2">
                      <Field label="Monitor">
                        <select
                          className={SELECT}
                          value={screen.displayId ?? ''}
                          onChange={(event) =>
                            void patchScreen(screen.id, {
                              displayId: event.target.value ? Number(event.target.value) : null,
                            })
                          }
                        >
                          <option value="">Ventana libre (sin monitor)</option>
                          {displays.map((item) => (
                            <option key={item.id} value={item.id}>
                              {item.label}
                              {item.primary ? ' · Principal' : ''} ({item.width}×{item.height})
                            </option>
                          ))}
                        </select>
                      </Field>
                      <Field label="Modo">
                        <div className="grid grid-cols-2 gap-1">
                          {MODE_OPTIONS.map((option) => (
                            <button
                              key={option.id}
                              type="button"
                              onClick={() => void patchScreen(screen.id, { mode: option.id })}
                              title={option.label}
                              className={cx(
                                'flex h-7 items-center justify-center gap-1 whitespace-nowrap rounded border px-1 text-[11px] font-semibold transition',
                                screen.mode === option.id
                                  ? 'border-accent-500/60 bg-accent-500/15 text-accent-200'
                                  : 'border-cab-700 bg-cab-950 text-slate-400 hover:text-white',
                              )}
                            >
                              {option.icon}
                              {option.label}
                            </button>
                          ))}
                        </div>
                      </Field>
                    </div>

                    {monitorMissing && (
                      <div className="text-[11px] text-amber-400">
                        El monitor asignado no está conectado; la ventana se abrirá libre.
                      </div>
                    )}
                    {!monitorMissing && screen.displayId !== null && screen.displayId === info?.mainDisplayId && (
                      <div className="text-[11px] text-amber-400">
                        Este monitor también lo usa la salida principal; las ventanas se superpondrán.
                      </div>
                    )}
                    {!monitorMissing &&
                      screen.displayId !== null &&
                      screens.some((other) => other.id !== screen.id && other.displayId === screen.displayId) && (
                        <div className="text-[11px] text-amber-400">
                          Otra pantalla ya está asignada a este monitor.
                        </div>
                      )}

                    <div className="rounded-lg border border-cab-700 bg-cab-950/50 p-2">
                      <div className="mb-1 flex items-center justify-between gap-2">
                        <span className="text-[11px] font-bold uppercase tracking-wide text-slate-400">Contenido</span>
                        <span className="truncate text-[11px] text-slate-400">{previewLabel}</span>
                      </div>

                      {screen.mode === 'pinned' ? (
                        <div className="flex flex-wrap items-center gap-1.5">
                          <div className="min-w-0 flex-1">
                            <div className="truncate text-[11px] font-bold text-slate-100">
                              {screen.pin?.label ?? 'Sin contenido fijo'}
                            </div>
                            {screen.pin && (
                              <div className="text-[11px] text-slate-400">
                                Fijado {new Date(screen.pin.updatedAt).toLocaleTimeString()}
                              </div>
                            )}
                          </div>
                          <Btn className="h-7 px-2 text-[11px]" onClick={() => setPickerFor(screen.id)}>
                            Elegir…
                          </Btn>
                          {screen.pin && (
                            <Btn
                              variant="danger"
                              className="h-7 w-7 p-0"
                              title="Quitar contenido fijo"
                              onClick={() => void patchScreen(screen.id, { pin: null })}
                            >
                              <X size={11} />
                            </Btn>
                          )}
                        </div>
                      ) : (
                        <div className="text-[11px] leading-relaxed text-slate-400">
                          {screen.mode === 'live'
                            ? 'Esta pantalla muestra exactamente lo que está al aire en la salida principal.'
                            : screen.mode === 'black'
                              ? 'Pantalla completamente en negro.'
                              : 'Muestra el logo de la iglesia centrado, sin texto.'}
                        </div>
                      )}

                      <div className="mt-1.5 flex flex-wrap gap-1">
                        <Btn
                          className="h-6 px-2 text-[11px]"
                          onClick={() => void shareToScreen(screen, pinFromLive(), 'Lo que está al aire')}
                          disabled={!live.slide && !live.background}
                          title="Fijar en esta pantalla lo que está al aire"
                        >
                          <Radio size={9} /> Al aire
                        </Btn>
                        <Btn
                          className="h-6 px-2 text-[11px]"
                          onClick={() =>
                            void shareToScreen(
                              screen,
                              nextSlide ? pinFromSlide(nextSlide) : null,
                              'Siguiente diapositiva',
                            )
                          }
                          disabled={!nextSlide}
                          title="Fijar la siguiente diapositiva del show"
                        >
                          <SkipForward size={9} /> Siguiente
                        </Btn>
                        <Btn
                          className="h-6 px-2 text-[11px]"
                          onClick={() =>
                            void shareToScreen(
                              screen,
                              live.background
                                ? {
                                    label: live.background.name,
                                    slide: null,
                                    background: structuredClone(live.background),
                                    updatedAt: Date.now(),
                                  }
                                : null,
                              'Fondo actual',
                            )
                          }
                          disabled={!live.background}
                          title="Fijar el fondo actual"
                        >
                          <ImageIcon size={9} /> Fondo
                        </Btn>
                        <Btn
                          className="h-6 px-2 text-[11px]"
                          onClick={() => identify(screen)}
                          title="Mostrar el nombre de esta pantalla durante 4 segundos"
                        >
                          <Focus size={9} /> Identificar
                        </Btn>
                      </div>
                    </div>

                    <div className="flex flex-wrap items-center gap-1.5">
                      <span className="text-[11px] font-bold uppercase tracking-wide text-slate-400">Mostrar</span>
                      <ChipToggle
                        active={screen.showText !== false}
                        onClick={() => void patchScreen(screen.id, { showText: screen.showText === false })}
                        title="Mostrar u ocultar el texto de la diapositiva"
                      >
                        Texto
                      </ChipToggle>
                      <ChipToggle
                        active={screen.showTimer !== false}
                        onClick={() => void patchScreen(screen.id, { showTimer: screen.showTimer === false })}
                        title="Mostrar u ocultar la cuenta regresiva"
                      >
                        Temporizador
                      </ChipToggle>
                      <ChipToggle
                        active={screen.showLogo !== false}
                        onClick={() => void patchScreen(screen.id, { showLogo: screen.showLogo === false })}
                        title="Mostrar u ocultar el logo"
                      >
                        Logo
                      </ChipToggle>
                    </div>
                  </div>

                  <div className="space-y-1">
                    <div className="text-[11px] font-bold uppercase tracking-wide text-slate-400">Vista previa</div>
                    <ScreenPreview state={previewState} />
                    <div className="truncate text-[11px] text-slate-400">
                      {display ? `${display.label} · ${display.width}×${display.height}` : 'Ventana libre (sin monitor)'}
                    </div>
                  </div>
                </div>
              </div>
            )
          })}
        </div>
      )}

      {pickerScreen && (
        <PinPicker
          live={live}
          nextSlide={nextSlide}
          screens={screens}
          screenId={pickerScreen.id}
          onClose={() => setPickerFor(null)}
          onPick={(pin, targets) => {
            void patchMany(targets, { mode: 'pinned', pin })
            setPickerFor(null)
            setMessage(
              `Contenido enviado a ${targets.length} pantalla${targets.length === 1 ? '' : 's'}: ${pin.label}`,
            )
          }}
        />
      )}
    </div>
  )
}
