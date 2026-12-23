import { useEffect, useState } from 'react'
import { Megaphone, MonitorPlay, Palette, Radio, Settings2, Sparkles, Timer, X } from 'lucide-react'
import type { LiveState } from '../../shared/types'
import { useApp } from '../context/AppContext'
import { LiveControls } from './LiveControls'
import { LyricsAnimationPanel } from './LyricsAnimationPanel'
import { StageMessagePanel } from './StageMessagePanel'
import { TextOutputPanel } from './TextOutputPanel'
import { ThemePanel } from './ThemePanel'
import { TimerControls } from './TimerControls'
import { Btn, cx } from './ui'
import { useAppVersion } from '../useAppVersion'

type ToolTab = 'timer' | 'stage' | 'text' | 'appearance' | 'animation' | 'themes'

const TABS: Array<{ id: ToolTab; label: string; icon: typeof Timer }> = [
  { id: 'timer', label: 'Cuenta regresiva', icon: Timer },
  { id: 'stage', label: 'Mensaje a tarima', icon: Megaphone },
  { id: 'text', label: 'OBS / vMix', icon: Radio },
  { id: 'appearance', label: 'Apariencia', icon: MonitorPlay },
  { id: 'animation', label: 'Letras animadas', icon: Sparkles },
  { id: 'themes', label: 'Temas', icon: Palette },
]

interface Props {
  open: boolean
  onClose: () => void
  live: LiveState
  updateLive: (patch: Partial<LiveState>) => void
}

/** Centro de herramientas: temporizador, salida de texto y apariencia. */
export function ToolsModal({ open, onClose, live, updateLive }: Props) {
  const { data, setData } = useApp()
  const [tab, setTab] = useState<ToolTab>('timer')
  const appVersion = useAppVersion()

  useEffect(() => {
    if (!open) return
    const onKey = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        event.stopImmediatePropagation()
        event.preventDefault()
        onClose()
      }
    }
    window.addEventListener('keydown', onKey, true)
    return () => window.removeEventListener('keydown', onKey, true)
  }, [open, onClose])

  if (!open) return null

  const patchSettings = (patch: Partial<typeof data.settings>) =>
    setData((d) => ({ ...d, settings: { ...d.settings, ...patch } }))

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 p-3" onClick={onClose}>
      <div
        className="flex h-[86vh] w-full max-w-3xl flex-col overflow-hidden rounded-xl border border-cab-600 bg-cab-900 shadow-2xl"
        onClick={(event) => event.stopPropagation()}
      >
        <header className="flex shrink-0 items-center gap-2 border-b border-cab-700 bg-cab-950 px-4 py-3">
          <Settings2 size={16} className="text-accent-400" />
          <span className="text-sm font-bold text-white">Herramientas del servicio</span>
          <Btn className="ml-auto h-8 px-2" onClick={onClose}><X size={14} /> Cerrar</Btn>
        </header>

        <nav className="grid shrink-0 grid-cols-3 gap-1 border-b border-cab-700 bg-cab-900 p-2 sm:grid-cols-6">
          {TABS.map(({ id, label, icon: Icon }) => (
            <button
              key={id}
              type="button"
              onClick={() => setTab(id)}
              className={cx(
                'flex h-10 items-center justify-center gap-1.5 rounded-lg px-1 text-[11px] font-bold transition-colors',
                tab === id
                  ? 'bg-accent-500 text-cab-950'
                  : 'text-slate-400 hover:bg-white/5 hover:text-slate-200',
              )}
            >
              <Icon size={14} className="shrink-0" /> <span className="truncate">{label}</span>
            </button>
          ))}
        </nav>

        <div className="min-h-0 flex-1 overflow-auto">
          {tab === 'timer' && <TimerControls timer={live.timer} updateLive={updateLive} />}
          {tab === 'stage' && <StageMessagePanel />}
          {tab === 'text' && (
            <TextOutputPanel
              template={data.settings.textTemplate}
              slide={live.slide}
              onChange={(textTemplate) => patchSettings({ textTemplate })}
            />
          )}
          {tab === 'appearance' && (
            <div className="flex h-full min-h-0 flex-col p-2">
              <LiveControls />
            </div>
          )}
          {tab === 'animation' && <LyricsAnimationPanel />}
          {tab === 'themes' && <ThemePanel />}
        </div>

        {appVersion && (
          <footer className="shrink-0 border-t border-cab-700 bg-cab-950 px-4 py-2 text-center text-[11px] text-slate-400">
            ChurchMedia {appVersion}
          </footer>
        )}
      </div>
    </div>
  )
}
