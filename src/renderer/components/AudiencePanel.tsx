import { useMemo } from 'react'
import { Ban, Circle, Image as ImageIcon, MonitorPlay } from 'lucide-react'
import type { LiveState, Slide } from '../../shared/types'
import { themeBackgroundId } from '../../shared/themes'
import { useApp } from '../context/AppContext'
import { OutputStage } from './OutputStage'
import { Btn, Panel } from './ui'

interface Props {
  live: LiveState
  updateLive: (patch: Partial<LiveState>) => void
  nextSlide: Slide | null
}

/** Panel derecho: auditoría de salida (Audiencia) + diapositiva siguiente. */
export function AudiencePanel({ live, updateLive, nextSlide }: Props) {
  const { data } = useApp()

  const nextLive = useMemo(() => {
    const backgroundId =
      nextSlide?.backgroundId ??
      themeBackgroundId(data.settings.themes, nextSlide) ??
      live.background?.id ??
      null
    const background = data.backgrounds.find((b) => b.id === backgroundId) ?? null
    return { ...live, slide: nextSlide, background } as LiveState
  }, [live, nextSlide, data.backgrounds, data.settings.themes])

  return (
    <aside className="hidden w-[clamp(230px,22vw,300px)] shrink-0 flex-col gap-2 border-l border-cab-700 bg-cab-900 p-2 md:flex">
      <Panel title="Audiencia · SALIDA" icon={<MonitorPlay size={13} />} className="min-h-0 flex-1">
        <div className="flex h-full flex-col gap-2 p-2">
          <div className="aspect-video w-full overflow-hidden rounded border border-cab-600 bg-black">
            <OutputStage state={live} preview />
          </div>
          <div className="flex items-center justify-between text-[11px] text-slate-400">
            <span className="flex items-center gap-1">
              <span className={live.blackout ? 'h-2 w-2 rounded-full bg-red-500' : 'h-2 w-2 rounded-full bg-emerald-400'} />
              {live.blackout ? 'PANTALLA EN NEGRO' : live.textVisible ? 'TEXTO ACTIVO' : 'FONDO SOLAMENTE'}
            </span>
            <span>{live.slide?.caption || 'Sin diapositiva'}</span>
          </div>
          <div className="grid grid-cols-2 gap-1.5">
            <Btn className="h-9 text-[11px]" variant={live.blackout ? 'danger' : 'ghost'} onClick={() => updateLive({ blackout: !live.blackout })}>
              <Ban size={12} /> Blackout
            </Btn>
            <Btn className="h-9 text-[11px]" onClick={() => updateLive({ textVisible: true })}>Clear</Btn>
            <Btn className="h-9 text-[11px]" active={live.logoVisible} disabled={!live.logoUrl} onClick={() => updateLive({ logoVisible: !live.logoVisible })}>
              <ImageIcon size={12} /> Logo
            </Btn>
            <Btn className="h-9 text-[11px]" onClick={() => updateLive({ background: null })}>Bg off</Btn>
          </div>
        </div>
      </Panel>

      <Panel title="Siguiente diapositiva" icon={<Circle size={13} />} className="min-h-0 flex-1">
        <div className="flex h-full flex-col gap-2 p-2">
          <div className="aspect-video w-full overflow-hidden rounded border border-dashed border-cab-600 bg-cab-900">
            <OutputStage state={nextLive} preview />
          </div>
          <div className="flex items-center justify-between text-[11px] text-slate-400">
            <span className="truncate">{nextSlide ? `${nextSlide.caption} · ${nextSlide.lines.join(' ')}` : 'Fin del show'}</span>
            <span>{nextSlide ? 'preparada' : '—'}</span>
          </div>
        </div>
      </Panel>
    </aside>
  )
}
