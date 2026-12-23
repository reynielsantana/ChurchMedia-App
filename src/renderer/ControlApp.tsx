import { useCallback, useEffect, useRef, useState } from 'react'
import { useApp } from './context/AppContext'
import { useLiveState } from './hooks/useLiveState'
import { AudiencePanel } from './components/AudiencePanel'
import { BibleTab } from './components/BibleTab'
import { BackgroundsTab } from './components/BackgroundsTab'
import { MediaTab } from './components/MediaTab'
import { MultitrackTab } from './components/MultitrackTab'
import { OutputStage } from './components/OutputStage'
import { SlideGrid } from './components/SlideGrid'
import { SongsTab } from './components/SongsTab'
import { TitlesTab } from './components/TitlesTab'
import { ScreensTab } from './components/ScreensTab'
import { TopBar } from './components/TopBar'
import { UpdateBanner } from './components/UpdateBanner'
import { DataRecoveryBanner } from './components/DataRecoveryBanner'
import { Btn } from './components/ui'
import { TransportBar } from './components/TransportBar'
import type { ServiceItem, Slide } from '../shared/types'
import { Play, Trash2 } from 'lucide-react'
import { clamp, uid } from '../shared/utils'
import { themeBackgroundId } from '../shared/themes'

type ConsoleWorkspace = 'service' | 'bible' | 'songs' | 'media' | 'backgrounds' | 'titles' | 'multitrack' | 'screens'

export function ControlApp() {
  const { data, setData } = useApp()
  const { live, updateLive, ready: liveReady } = useLiveState()

  const [consoleWs, setConsoleWs] = useState<ConsoleWorkspace>('bible')
  // Multitrack se monta la primera vez que se abre y permanece montado (oculto)
  // al cambiar de sección para que la reproducción siga en segundo plano.
  const [multitrackMounted, setMultitrackMounted] = useState(false)
  useEffect(() => {
    if (consoleWs === 'multitrack') setMultitrackMounted(true)
  }, [consoleWs])
  const [itemIndex, setItemIndex] = useState(-1)
  const [slideIndex, setSlideIndex] = useState(0)
  const [gridItemIndex, setGridItemIndex] = useState(0)
  const [manualSlide, setManualSlide] = useState<Slide | null>(null)
  const [status, setStatus] = useState('Listo para el servicio')

  const currentItem = data.service[itemIndex] ?? null
  const activeSlide = itemIndex >= 0 ? currentItem?.slides[slideIndex] ?? null : manualSlide

  useEffect(() => {
    if (data.service.length === 0) {
      setGridItemIndex(0)
      return
    }
    setGridItemIndex((current) => Math.min(Math.max(0, current), data.service.length - 1))
  }, [data.service.length])

  useEffect(() => {
    if (itemIndex >= 0) setGridItemIndex(itemIndex)
  }, [itemIndex])

  const firstSync = useRef(true)
  const backgroundFor = useCallback(
    (slide: Slide | null, itemBackgroundId?: string | null) => {
      const backgroundId =
        itemBackgroundId ??
        slide?.backgroundId ??
        themeBackgroundId(data.settings.themes, slide) ??
        data.activeBackgroundId ??
        null
      return data.backgrounds.find((b) => b.id === backgroundId) ?? null
    },
    [data.settings.themes, data.activeBackgroundId, data.backgrounds],
  )

  useEffect(() => {
    if (!liveReady) return
    const background = backgroundFor(activeSlide, currentItem?.backgroundId)
    // Al montar la cabina no se borra una diapositiva que ya puso el proceso
    // principal (por ejemplo, la acción automática al terminar la cuenta).
    if (firstSync.current) {
      firstSync.current = false
      if (live.slide && !activeSlide) {
        updateLive({ background })
        return
      }
    }
    updateLive({ slide: activeSlide, background })
  }, [liveReady, activeSlide, currentItem?.backgroundId, backgroundFor, updateLive])

  useEffect(() => {
    updateLive({
      dualVersion: data.settings.dualVersion,
      overlayStyle: data.settings.overlayStyle,
      fontSize: data.settings.fontSize,
      fontFamily: data.settings.fontFamily,
      idleLogoEnabled: data.settings.idleLogoEnabled,
      lyricsTransition: data.settings.lyricsTransition,
      lyricsLineEffect: data.settings.lyricsLineEffect,
      lyricsMotion: data.settings.lyricsMotion,
      lyricsTransitionMs: data.settings.lyricsTransitionMs,
      lyricsStaggerMs: data.settings.lyricsStaggerMs,
      themes: data.settings.themes,
    })
  }, [
    data.settings.dualVersion,
    data.settings.overlayStyle,
    data.settings.fontSize,
    data.settings.fontFamily,
    data.settings.idleLogoEnabled,
    data.settings.lyricsTransition,
    data.settings.lyricsLineEffect,
    data.settings.lyricsMotion,
    data.settings.lyricsTransitionMs,
    data.settings.lyricsStaggerMs,
    data.settings.themes,
    updateLive,
  ])

  useEffect(() => {
    updateLive({ logoUrl: data.logoPath })
  }, [data.logoPath, updateLive])

  const goTo = useCallback(
    (index: number, slide = 0) => {
      if (index < 0 || index >= data.service.length) {
        setItemIndex(-1)
        setSlideIndex(0)
        setManualSlide(null)
        return
      }
      setItemIndex(index)
      setSlideIndex(clamp(slide, 0, Math.max(0, data.service[index].slides.length - 1)))
      setManualSlide(null)
    },
    [data.service],
  )

  const next = useCallback(() => {
    if (!data.service.length) return
    if (itemIndex < 0) return goTo(0, 0)
    const item = data.service[itemIndex]
    if (!item) return goTo(0, 0)
    if (slideIndex + 1 < item.slides.length) setSlideIndex(slideIndex + 1)
    else if (itemIndex + 1 < data.service.length) goTo(itemIndex + 1, 0)
  }, [data.service, itemIndex, slideIndex, goTo])

  const prev = useCallback(() => {
    if (!data.service.length) return
    if (itemIndex < 0) return goTo(data.service.length - 1, data.service[data.service.length - 1].slides.length - 1)
    if (slideIndex > 0) setSlideIndex(slideIndex - 1)
    else if (itemIndex > 0) goTo(itemIndex - 1, data.service[itemIndex - 1].slides.length - 1)
  }, [data.service, itemIndex, slideIndex, goTo])

  const sendSlide = useCallback((slide: Slide) => {
    setManualSlide(slide)
    setItemIndex(-1)
    setStatus(`Al aire: ${slide.caption || slide.title}`)
  }, [])

  const sendCurrent = useCallback(() => {
    if (activeSlide) sendSlide(activeSlide)
  }, [activeSlide, sendSlide])

  const addToService = useCallback(
    (title: string, slides: Slide[], sourceId?: string, backgroundId?: string) => {
      if (!slides.length) return
      const item: ServiceItem = { id: uid('i-'), type: slides[0].kind, title, sourceId, slides, backgroundId }
      const index = data.service.length
      setData((d) => ({ ...d, service: [...d.service, item] }))
      setItemIndex(index)
      setSlideIndex(0)
      setManualSlide(null)
      setStatus(`Añadido al servicio: ${title}`)
    },
    [data.service.length, setData],
  )

  const assignBackground = useCallback(
    (backgroundId: string) => {
      if (itemIndex < 0) {
        setData((d) => ({ ...d, activeBackgroundId: backgroundId }))
        setStatus('Fondo global actualizado')
        return
      }
      setData((d) => ({ ...d, service: d.service.map((it, i) => (i === itemIndex ? { ...it, backgroundId } : it)) }))
      setStatus('Fondo asignado al elemento actual')
    },
    [itemIndex, setData],
  )

  // Atajos de cabina.
  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.ctrlKey || event.metaKey || event.altKey) return
      const target = event.target as HTMLElement | null
      if (target && (target.tagName === 'INPUT' || target.tagName === 'TEXTAREA' || target.isContentEditable)) return
      // El workspace Multitrack gestiona Espacio y flechas para el transporte.
      if (consoleWs === 'multitrack' && (event.key === ' ' || event.key === 'ArrowLeft' || event.key === 'ArrowRight')) return
      const key = event.key.toLowerCase()
      if (event.key === 'ArrowRight' || event.key === ' ') {
        event.preventDefault()
        next()
      } else if (event.key === 'ArrowLeft') {
        event.preventDefault()
        prev()
      } else if (key === 'b') {
        event.preventDefault()
        updateLive({ blackout: !live.blackout })
      } else if (event.key === 'Escape') {
        event.preventDefault()
        setManualSlide(null)
        setItemIndex(-1)
        setSlideIndex(0)
        setStatus('Logo de la iglesia en espera')
        updateLive({ blackout: false, textVisible: true })
      } else if (key === 'c') {
        event.preventDefault()
        updateLive({ textVisible: !live.textVisible })
      } else if (key === 't') {
        event.preventDefault()
        const timer = live.timer
        const running = timer.startedAt !== null
        if (running) {
          const elapsed = timer.elapsedMs + Math.max(0, Date.now() - (timer.startedAt ?? Date.now()))
          const finished = timer.mode === 'countdown' && elapsed >= timer.durationSec * 1000
          updateLive({ timer: { ...timer, startedAt: null, elapsedMs: elapsed, finished, visible: true } })
        } else {
          const elapsed = timer.mode === 'countdown' && timer.elapsedMs >= timer.durationSec * 1000 ? 0 : timer.elapsedMs
          updateLive({ timer: { ...timer, startedAt: Date.now(), elapsedMs: elapsed, finished: false, visible: true } })
        }
      }
    }
    window.addEventListener('keydown', onKeyDown)
    return () => window.removeEventListener('keydown', onKeyDown)
  }, [next, prev, live.blackout, live.textVisible, live.timer, updateLive, consoleWs])

  const nextSlide = (() => {
    if (!data.service.length) return null
    if (itemIndex < 0) {
      const first = data.service[0]
      return first?.slides[0] ?? null
    }
    const item = data.service[itemIndex]
    if (!item) return null
    if (slideIndex + 1 < item.slides.length) return item.slides[slideIndex + 1]
    const nextIdx = itemIndex + 1
    if (nextIdx < data.service.length) return data.service[nextIdx].slides[0] ?? null
    return null
  })()

  const previewLabel = activeSlide ? `${activeSlide.caption || activeSlide.title}${currentItem ? ` · ${currentItem.title}` : ''}` : 'Sin diapositiva al aire'

  return (
    <div className="flex h-full flex-col bg-cab-950 text-slate-200">
      <TopBar
        status={status}
        onStatus={setStatus}
        live={live}
        updateLive={updateLive}
        activeWorkspace={consoleWs}
        onWorkspaceChange={setConsoleWs}
        onNext={next}
      />
      <DataRecoveryBanner />
      <UpdateBanner />

      <div className="flex min-h-0 min-w-0 flex-1">
        <main className="flex min-h-0 min-w-0 flex-1 flex-col gap-1.5 p-1.5">
          <div className="min-h-0 min-w-0 flex-1 overflow-hidden rounded-lg border border-cab-700 bg-cab-900">
            {consoleWs === 'bible' && <BibleTab onSend={sendSlide} onAdd={addToService} />}
            {consoleWs === 'songs' && <SongsTab onSend={sendSlide} onAdd={addToService} />}
            {consoleWs === 'media' && <MediaTab onAdd={addToService} onSend={sendSlide} />}
            {consoleWs === 'titles' && <TitlesTab onSend={sendSlide} onAdd={addToService} />}
            {multitrackMounted && (
              <div className={consoleWs === 'multitrack' ? 'h-full min-h-0 min-w-0' : 'hidden'}>
                <MultitrackTab onSend={sendSlide} active={consoleWs === 'multitrack'} />
              </div>
            )}
            {consoleWs === 'screens' && <ScreensTab live={live} nextSlide={nextSlide} />}
            {consoleWs === 'backgrounds' && (
              <BackgroundsTab
                currentItemId={currentItem?.id ?? null}
                onAssign={assignBackground}
              />
            )}
            {consoleWs === 'service' && (
              <div className="flex h-full min-h-0 flex-col gap-2">
                <div className="flex shrink-0 flex-wrap items-center gap-1.5 rounded-lg border border-cab-700 bg-cab-900/70 p-1.5">
                  <select
                    className="min-w-[220px] flex-1 rounded bg-cab-950/80 px-2 py-1.5 text-xs text-slate-100 ring-1 ring-white/10"
                    value={gridItemIndex}
                    onChange={(e) => setGridItemIndex(Number(e.target.value))}
                    disabled={!data.service.length}
                  >
                    {data.service.length === 0 && <option value={0}>Sin elementos</option>}
                    {data.service.map((item, idx) => (
                      <option key={item.id} value={idx}>{idx + 1}. {item.title} ({item.slides.length} diap.)</option>
                    ))}
                  </select>
                  <Btn className="h-8 px-2" disabled={gridItemIndex <= 0} onClick={() => {
                    const target = gridItemIndex - 1
                    if (target < 0) return
                    setData((d) => {
                      const service = [...d.service]
                      const [item] = service.splice(gridItemIndex, 1)
                      service.splice(target, 0, item)
                      return { ...d, service }
                    })
                    setGridItemIndex(target)
                    if (itemIndex === gridItemIndex) setItemIndex(target)
                  }}>↑</Btn>
                  <Btn className="h-8 px-2" disabled={gridItemIndex >= data.service.length - 1} onClick={() => {
                    const target = gridItemIndex + 1
                    if (target >= data.service.length) return
                    setData((d) => {
                      const service = [...d.service]
                      const [item] = service.splice(gridItemIndex, 1)
                      service.splice(target, 0, item)
                      return { ...d, service }
                    })
                    setGridItemIndex(target)
                    if (itemIndex === gridItemIndex) setItemIndex(target)
                  }}>↓</Btn>
                  <Btn className="h-8 px-2" disabled={!data.service.length} onClick={() => {
                    if (gridItemIndex < 0 || gridItemIndex >= data.service.length) return
                    setData((d) => ({ ...d, service: d.service.filter((_, idx) => idx !== gridItemIndex) }))
                    setGridItemIndex((current) => Math.max(0, current - 1))
                    if (itemIndex === gridItemIndex) {
                      setItemIndex(-1)
                      setManualSlide(null)
                    }
                  }}><Trash2 size={13} /></Btn>
                  <Btn className="h-8 px-2" disabled={!data.service.length} onClick={() => {
                    if (!window.confirm('¿Vaciar el show? Se quitarán todos los elementos del servicio.')) return
                    setData((d) => ({ ...d, service: [], serviceTitle: d.serviceTitle }))
                    setItemIndex(-1)
                    setSlideIndex(0)
                    setManualSlide(null)
                    setGridItemIndex(0)
                    setStatus('Show vaciado')
                  }}>Vaciar</Btn>
                  <Btn className="h-8" disabled={!data.service.length || gridItemIndex < 0 || gridItemIndex >= data.service.length} onClick={() => {
                    const item = data.service[gridItemIndex]
                    if (!item) return
                    setItemIndex(gridItemIndex)
                    setSlideIndex(0)
                    setManualSlide(null)
                    setStatus(`Proyectando: ${item.title}`)
                  }}><Play size={13} /> Proyectar elemento</Btn>
                </div>
                <SlideGrid
                  slides={data.service[gridItemIndex]?.slides ?? []}
                  currentSlideId={itemIndex === gridItemIndex ? (data.service[gridItemIndex]?.slides[slideIndex]?.id ?? null) : (manualSlide?.id ?? null)}
                  onSend={sendSlide}
                  title={data.service[gridItemIndex]?.title}
                />

                <details className="shrink-0 rounded-lg border border-cab-700 bg-cab-900/70 p-2">
                  <summary className="cursor-pointer text-[11px] font-bold uppercase tracking-wide text-slate-400">Notas y siguiente diapositiva</summary>
                  <div className="mt-2 grid grid-cols-1 gap-2 md:grid-cols-[1fr_220px]">
                    <textarea
                      className="min-h-[72px] rounded-lg bg-cab-950/80 px-3 py-2 text-xs text-slate-100 ring-1 ring-white/10 focus:ring-accent-500"
                      placeholder="Notas del operador para este elemento..."
                      value={data.service[gridItemIndex]?.notes ?? ''}
                      onChange={(e) => {
                        const value = e.target.value
                        setData((d) => ({
                          ...d,
                          service: d.service.map((item, idx) => (idx === gridItemIndex ? { ...item, notes: value } : item)),
                        }))
                      }}
                      disabled={!data.service.length}
                    />
                    <div className="aspect-video overflow-hidden rounded-lg border border-cab-700 bg-black">
                      {nextSlide ? (
                        <OutputStage state={{ ...live, slide: nextSlide, background: backgroundFor(nextSlide) }} preview />
                      ) : (
                        <div className="flex h-full items-center justify-center text-[11px] text-slate-400">Sin siguiente diapositiva</div>
                      )}
                    </div>
                  </div>
                </details>
              </div>
            )}
          </div>
        </main>

        {!window.electronAPI ? null : (
          <AudiencePanel live={live} updateLive={updateLive} nextSlide={nextSlide} />
        )}
      </div>

      <TransportBar live={live} updateLive={updateLive} onPrev={prev} onNext={next} onPlay={sendCurrent} />
    </div>
  )
}
