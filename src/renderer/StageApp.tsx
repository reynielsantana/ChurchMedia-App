import { useEffect } from 'react'
import { Megaphone } from 'lucide-react'
import { useApp } from './context/AppContext'
import { useLiveState } from './hooks/useLiveState'
import { useNow } from './hooks/useNow'
import { useStageMessage } from './hooks/useStageMessage'
import { OutputStage } from './components/OutputStage'

/** Monitor de escenario: diapositiva actual, notas y mensaje privado de cabina. */
export function StageApp() {
  const { data } = useApp()
  const { live } = useLiveState()
  const { message } = useStageMessage()
  const now = useNow(1000, true)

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
        <span className="text-xs text-slate-400">{new Date(now).toLocaleTimeString()}</span>
      </header>

      {message.visible && message.text && (
        <div
          role="alert"
          className="flex shrink-0 items-center gap-4 border-b-4 border-amber-300 bg-amber-400 px-6 py-4 text-cab-950"
        >
          <Megaphone className="h-10 w-10 shrink-0" strokeWidth={2.4} />
          <div className="min-w-0">
            <div className="text-[11px] font-black uppercase tracking-[0.25em]">Mensaje de cabina · solo tarima</div>
            <div className="break-words text-4xl font-black leading-tight lg:text-5xl">{message.text}</div>
          </div>
        </div>
      )}

      <main className="grid min-h-0 flex-1 grid-cols-1 gap-3 p-3 lg:grid-cols-[1fr_320px]">
        <section className="min-h-0 overflow-hidden rounded-xl border border-cab-700 bg-black">
          <OutputStage state={live} />
        </section>
        <aside className="flex min-h-0 flex-col gap-3">
          <div className="rounded-xl border border-cab-700 bg-cab-900 p-3">
            <div className="mb-2 text-[11px] font-bold uppercase tracking-wide text-slate-400">Elemento actual</div>
            <div className="text-sm font-bold text-white">{currentItem?.title ?? 'Sin elemento'}</div>
            {currentItem?.notes && <div className="mt-2 whitespace-pre-wrap text-xs text-slate-300">{currentItem.notes}</div>}
          </div>
          <div className="rounded-xl border border-cab-700 bg-cab-900 p-3">
            <div className="mb-2 text-[11px] font-bold uppercase tracking-wide text-slate-400">Siguiente</div>
            <div className="aspect-video overflow-hidden rounded-lg border border-cab-700 bg-black">
              <div className="flex h-full items-center justify-center text-xs text-slate-400">Se controla desde la cabina</div>
            </div>
          </div>
        </aside>
      </main>
    </div>
  )
}
