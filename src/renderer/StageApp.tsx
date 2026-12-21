import { useEffect } from 'react'
import { useApp } from './context/AppContext'
import { useLiveState } from './hooks/useLiveState'
import { OutputStage } from './components/OutputStage'

/** Monitor de escenario: muestra la diapositiva actual, la siguiente y las notas. */
export function StageApp() {
  const { data } = useApp()
  const { live } = useLiveState()

  const nextSlide = (() => {
    // El monitor reutiliza el estado de proyección; la siguiente diapositiva se calcula en el control.
    return null
  })()

  useEffect(() => {
    document.body.style.overflow = 'hidden'
    document.body.style.background = '#050816'
    document.title = 'ChurchMedia — Escenario'
  }, [])

  const currentItem = data.service.find((item) => item.slides.some((slide) => slide.id === live.slide?.id))

  return (
    <div className="flex h-screen flex-col bg-cab-950 text-slate-100">
      <header className="flex h-12 shrink-0 items-center justify-between border-b border-cab-700 bg-cab-900 px-4">
        <span className="text-sm font-bold text-accent-400">Monitor de escenario</span>
        <span className="text-xs text-slate-500">{new Date().toLocaleTimeString()}</span>
      </header>
      <main className="grid min-h-0 flex-1 grid-cols-1 gap-3 p-3 lg:grid-cols-[1fr_320px]">
        <section className="min-h-0 overflow-hidden rounded-xl border border-cab-700 bg-black">
          <OutputStage state={live} />
        </section>
        <aside className="flex min-h-0 flex-col gap-3">
          <div className="rounded-xl border border-cab-700 bg-cab-900 p-3">
            <div className="mb-2 text-[10px] font-bold uppercase tracking-wide text-slate-400">Elemento actual</div>
            <div className="text-sm font-bold text-white">{currentItem?.title ?? 'Sin elemento'}</div>
            {currentItem?.notes && <div className="mt-2 whitespace-pre-wrap text-xs text-slate-300">{currentItem.notes}</div>}
          </div>
          <div className="rounded-xl border border-cab-700 bg-cab-900 p-3">
            <div className="mb-2 text-[10px] font-bold uppercase tracking-wide text-slate-400">Siguiente</div>
            <div className="aspect-video overflow-hidden rounded-lg border border-cab-700 bg-black">
              <div className="flex h-full items-center justify-center text-xs text-slate-500">Se controla desde la cabina</div>
            </div>
          </div>
        </aside>
      </main>
    </div>
  )
}