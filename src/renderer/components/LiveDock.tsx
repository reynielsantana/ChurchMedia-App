import { useState } from 'react'
import { Circle, Eye, EyeOff, Image as ImageIcon, Maximize2, MonitorUp, Square } from 'lucide-react'
import type { LiveState } from '../../shared/types'
import { useApp } from '../context/AppContext'
import { Btn, cx } from './ui'

interface Props {
  live: LiveState
  updateLive: (patch: Partial<LiveState>) => void
  onPrev: () => void
  onNext: () => void
}

/** Dock inferior de acciones rápidas, con botones grandes tipo Holyrics. */
export function LiveDock({ live, updateLive, onPrev, onNext }: Props) {
  const { data } = useApp()
  const [fullscreen, setFullscreen] = useState(false)

  const toggleFullscreen = async () => {
    await window.electronAPI.fullscreen(!fullscreen)
    setFullscreen(!fullscreen)
  }

  return (
    <footer className="flex h-14 shrink-0 items-center gap-1.5 border-t border-cab-700 bg-cab-950 px-2">
      <Btn onClick={onPrev} className="h-10 min-w-[80px] text-sm">◀ Prev</Btn>
      <Btn variant="primary" onClick={onNext} className="h-10 min-w-[90px] text-sm">Next ▶</Btn>

      <div className="mx-1 h-8 w-px bg-cab-700" />

      <Btn
        className="h-10 min-w-[92px]"
        active={!live.textVisible}
        onClick={() => updateLive({ textVisible: !live.textVisible })}
      >
        {live.textVisible ? <Eye size={16} /> : <EyeOff size={16} />}
        Texto
      </Btn>
      <Btn
        className="h-10 min-w-[92px]"
        variant={live.blackout ? 'danger' : 'ghost'}
        active={live.blackout}
        onClick={() => updateLive({ blackout: !live.blackout })}
      >
        {live.blackout ? <Circle size={16} /> : <Square size={16} />}
        Negro
      </Btn>
      <Btn className="h-10 min-w-[92px]" active={live.logoVisible} disabled={!live.logoUrl} onClick={() => updateLive({ logoVisible: !live.logoVisible })}>
        <ImageIcon size={16} /> Logo
      </Btn>
      <Btn className="h-10 min-w-[92px]" onClick={() => updateLive({ background: null })}>Fondo off</Btn>
      <Btn className="h-10 min-w-[92px]" onClick={() => void window.electronAPI.moveOutputToSecondary()}>
        <MonitorUp size={16} /> 2º monitor
      </Btn>
      <Btn className="h-10 min-w-[92px]" active={fullscreen} onClick={() => void toggleFullscreen()}>
        <Maximize2 size={16} /> Pantalla
      </Btn>

      <div className={cx('ml-auto flex flex-col items-end text-[11px]', live.blackout ? 'text-red-400' : 'text-slate-400')}>
        <span className="font-bold uppercase tracking-wider">{live.blackout ? 'PANTALLA EN NEGRO' : 'EN VIVO'}</span>
        <span>rev #{live.revision} · {data.service.length} elementos · {data.songs.length} canciones</span>
      </div>
    </footer>
  )
}
