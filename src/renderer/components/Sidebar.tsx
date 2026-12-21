import { BookOpen, Image, ListOrdered, MonitorPlay, Music2 } from 'lucide-react'
import type { AppData } from '../../shared/types'
import { cx } from './ui'

export type LibraryCategory = 'bible' | 'songs' | 'media' | 'backgrounds' | 'service' | 'titles' | 'multitrack'

const CATEGORIES: Array<{ id: LibraryCategory; label: string; icon: typeof BookOpen }> = [
  { id: 'bible', label: 'Biblia', icon: BookOpen },
  { id: 'songs', label: 'Canciones', icon: Music2 },
  { id: 'media', label: 'Medios', icon: MonitorPlay },
  { id: 'backgrounds', label: 'Fondos', icon: Image },
  { id: 'titles', label: 'Títulos', icon: MonitorPlay },
  { id: 'service', label: 'Servicio', icon: ListOrdered },
]

export function Sidebar({ active, onNavigate, data }: { active: LibraryCategory; onNavigate: (cat: LibraryCategory) => void; data: AppData }) {
  return (
    <aside className="flex w-[216px] shrink-0 flex-col border-r border-cab-700 bg-cab-900">
      <div className="flex h-8 shrink-0 items-center justify-between border-b border-cab-700 bg-cab-950 px-3 text-[11px] font-bold uppercase tracking-wider text-slate-400">
        Biblioteca
      </div>
      <nav className="shrink-0 p-1.5">
        {CATEGORIES.map(({ id, label, icon: Icon }) => (
          <button
            key={id}
            type="button"
            onClick={() => onNavigate(id)}
            className={cx(
              'mb-0.5 flex w-full items-center gap-2 rounded px-2 py-1.5 text-left text-[11px] font-semibold transition-colors',
              active === id
                ? 'bg-accent-500/15 text-accent-400 ring-1 ring-accent-500/40'
                : 'text-slate-400 hover:bg-cab-800 hover:text-slate-100',
            )}
          >
            <Icon size={14} />
            {label}
          </button>
        ))}
      </nav>
      <div className="min-h-0 flex-1 overflow-auto border-t border-cab-700 p-2">
        <div className="text-[11px] font-bold uppercase tracking-wider text-slate-500">Resumen</div>
        <ul className="mt-1.5 space-y-1 text-[11px] text-slate-400">
          <li>Songs: <b className="text-slate-200">{data.songs.length}</b></li>
          <li>Biblias: <b className="text-slate-200">{data.bibles.length}</b></li>
          <li>Fondos: <b className="text-slate-200">{data.backgrounds.length}</b></li>
          <li>Show: <b className="text-slate-200">{data.service.length}</b> elementos</li>
        </ul>
      </div>
    </aside>
  )
}
