import { BookOpen, Image, ListOrdered, MonitorPlay, Music2 } from 'lucide-react'
import { cx } from './ui'

export type ConsoleTab = 'bible' | 'songs' | 'backgrounds' | 'service'

const ITEMS: Array<{ id: ConsoleTab; label: string; icon: typeof BookOpen }> = [
  { id: 'bible', label: 'Biblia', icon: BookOpen },
  { id: 'songs', label: 'Canciones', icon: Music2 },
  { id: 'backgrounds', label: 'Fondos', icon: Image },
  { id: 'service', label: 'Servicio', icon: ListOrdered },
]

export function ModuleRail({ tab, onTabChange }: { tab: ConsoleTab; onTabChange: (tab: ConsoleTab) => void }) {
  return (
    <nav className="flex w-[76px] shrink-0 flex-col items-center gap-1 border-r border-cab-700 bg-cab-950 py-2">
      <div className="mb-2 flex h-8 w-8 items-center justify-center rounded bg-accent-500 text-[11px] font-black text-cab-950">CP</div>
      {ITEMS.map(({ id, label, icon: Icon }) => (
        <button
          key={id}
          type="button"
          aria-label={label} title={label}
          onClick={() => onTabChange(id)}
          className={cx(
            'flex h-12 w-16 flex-col items-center justify-center gap-0.5 rounded border text-[11px] font-semibold transition-colors',
            tab === id
              ? 'border-accent-500 bg-accent-500/15 text-accent-400'
              : 'border-transparent text-slate-400 hover:bg-cab-800 hover:text-slate-200',
          )}
        >
          <Icon size={18} />
          {label}
        </button>
      ))}
      <button
        type="button"
        aria-label="Mostrar salida en vivo" title="Mostrar salida en vivo"
        onClick={() => void window.electronAPI.showOutput()}
        className="mt-auto flex h-12 w-16 flex-col items-center justify-center gap-0.5 rounded border border-transparent text-[11px] font-semibold text-slate-400 hover:bg-cab-800 hover:text-accent-400"
      >
        <MonitorPlay size={18} />
        Salida
      </button>
    </nav>
  )
}
