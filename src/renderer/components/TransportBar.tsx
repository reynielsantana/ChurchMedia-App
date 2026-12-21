import { Ban, Circle, Image as ImageIcon, Maximize2, MonitorUp, Play, SkipBack, SkipForward } from 'lucide-react'
import type { LiveState } from '../../shared/types'
import { useApp } from '../context/AppContext'
import { Btn, Panel } from './ui'

interface Props {
  live: LiveState
  updateLive: (patch: Partial<LiveState>) => void
  onPrev: () => void
  onNext: () => void
  onPlay: () => void
}

/** Barra de transporte inferior, estilo ProPresenter. */
export function TransportBar({ live, updateLive, onPrev, onNext, onPlay }: Props) {
  const { data } = useApp()

  return (
    <footer className="flex h-12 shrink-0 items-center gap-1.5 overflow-x-auto border-t border-cab-700 bg-cab-950 px-2">
      <Btn className="h-9 min-w-[42px] text-[10px] sm:min-w-[76px]" onClick={onPrev}><SkipBack size={14} /><span className="hidden sm:inline">Prev</span></Btn>
      <Btn className="h-11 w-16 shrink-0 justify-center rounded bg-accent-500 text-cab-950" onClick={onPlay}><Play size={16} /><span className="hidden sm:inline">Play</span></Btn>
      <Btn className="h-9 min-w-[42px] text-[10px] sm:min-w-[76px]" onClick={onNext}><SkipForward size={14} /><span className="hidden sm:inline">Next</span></Btn>

      <div className="mx-1 hidden h-8 w-px bg-cab-700 sm:block" />

      <Btn className={live.blackout ? 'h-9 border-red-500/60 text-red-400' : 'h-9'} onClick={() => updateLive({ blackout: !live.blackout })}>
        <Ban size={14} /><span className="hidden sm:inline">Black</span>
      </Btn>
      <Btn className="h-9" onClick={() => updateLive({ textVisible: true })}><Circle size={13} /><span className="hidden sm:inline">Clear</span></Btn>
      <Btn className="h-9" active={live.logoVisible} disabled={!live.logoUrl} onClick={() => updateLive({ logoVisible: !live.logoVisible })}>
        <ImageIcon size={14} /><span className="hidden sm:inline">Logo</span>
      </Btn>
      <Btn className="h-9" onClick={() => updateLive({ background: null })}>Bg</Btn>
      {window.electronAPI && (
        <>
          <Btn className="h-9" onClick={() => void window.electronAPI.moveOutputToSecondary()}><MonitorUp size={14} /><span className="hidden sm:inline">2nd</span></Btn>
          <Btn className="h-9" onClick={() => void window.electronAPI.fullscreen(true)}><Maximize2 size={14} /><span className="hidden sm:inline">Full</span></Btn>
        </>
      )}

      <div className="ml-auto flex shrink-0 items-center gap-3 px-2 text-[10px] text-slate-400">
        <span className="font-bold uppercase tracking-wider text-accent-400">{live.blackout ? 'BLACKOUT' : 'LIVE'}</span>
        <span className="hidden sm:inline">rev #{live.revision}</span>
        <span className="hidden lg:inline">{data.service.length} items · {data.songs.length} songs · {data.backgrounds.length} bgs</span>
      </div>
    </footer>
  )
}
