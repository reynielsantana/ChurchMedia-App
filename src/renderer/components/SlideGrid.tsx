import { cx } from './ui'
import { useApp } from '../context/AppContext'
import { useLiveState } from '../hooks/useLiveState'
import { OutputStage } from './OutputStage'
import type { Slide } from '../../shared/types'

interface Props {
  slides: Slide[]
  onSend: (slide: Slide) => void
  currentSlideId?: string | null
  title?: string
}

/** Cuadrícula central de miniaturas de diapositivas tipo ProPresenter. */
export function SlideGrid({ slides, onSend, currentSlideId, title }: Props) {
  const { data } = useApp()
  const { live } = useLiveState()

  const currentId = currentSlideId ?? live.slide?.id

  return (
    <div className="flex h-full flex-col gap-2">
      {title && <div className="truncate px-1 text-[11px] font-bold uppercase tracking-wide text-slate-400">{title}</div>}
      <div className="min-h-0 flex-1 overflow-auto rounded-lg border border-cab-700 bg-cab-950 p-2">
        <div className="grid min-h-0 auto-rows-fr grid-cols-2 gap-2 md:grid-cols-3 2xl:grid-cols-4">
          {slides.map((slide) => {
            const backgroundId = slide.backgroundId ?? live.background?.id ?? null
            const background = backgroundId ? data.backgrounds.find((b) => b.id === backgroundId) ?? null : null
            return (
              <button
                key={slide.id}
                type="button"
                onClick={() => onSend(slide)}
                className={cx(
                  'group relative aspect-video overflow-hidden rounded-lg border bg-black text-left transition-transform hover:scale-[1.02]',
                  currentId === slide.id ? 'border-accent-500 ring-2 ring-accent-500/60' : 'border-cab-700 hover:border-accent-500/50',
                )}
              >
                <OutputStage state={{ ...live, slide, background }} preview />
                <div className="absolute inset-x-0 bottom-0 bg-black/75 px-1.5 py-1 text-[9px] font-semibold text-slate-200">
                  {slide.caption || slide.title}
                </div>
              </button>
            )
          })}
          {slides.length === 0 && <div className="col-span-full flex h-full items-center justify-center text-[11px] text-slate-600">Sin diapositivas en esta sección</div>}
        </div>
      </div>
    </div>
  )
}
