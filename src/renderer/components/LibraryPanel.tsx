import { BookOpen, Image, Library, MonitorPlay, Music2 } from 'lucide-react'
import type { Slide } from '../../shared/types'
import { BackgroundsTab } from './BackgroundsTab'
import { BibleTab } from './BibleTab'
import { MediaTab } from './MediaTab'
import { SongsTab } from './SongsTab'
import { Btn, cx, Panel } from './ui'

export type LibraryTab = 'bible' | 'songs' | 'media' | 'backgrounds'

interface Props {
  tab: LibraryTab
  onTabChange: (tab: LibraryTab) => void
  onSend: (slide: Slide) => void
  onAdd: (title: string, slides: Slide[], sourceId?: string, backgroundId?: string) => void
  currentItemId?: string | null
  onAssign: (backgroundId: string) => void
}

const TABS: Array<{ id: LibraryTab; label: string; icon: typeof BookOpen }> = [
  { id: 'bible', label: 'Biblia', icon: BookOpen },
  { id: 'songs', label: 'Canciones', icon: Music2 },
  { id: 'media', label: 'Medios', icon: MonitorPlay },
  { id: 'backgrounds', label: 'Fondos', icon: Image },
]

export function LibraryPanel({ tab, onTabChange, onSend, onAdd, currentItemId, onAssign }: Props) {
  return (
    <Panel title="Biblioteca de recursos" icon={<Library size={13} />} className="h-full">
      <div className="flex h-full min-h-0 flex-col">
        <nav className="flex shrink-0 border-b border-cab-700 bg-cab-800/40">
          {TABS.map(({ id, label, icon: Icon }) => (
            <button
              key={id}
              type="button"
              onClick={() => onTabChange(id)}
              className={cx(
                'flex flex-1 items-center justify-center gap-1 border-b-2 px-2 py-2 text-[11px] font-semibold transition-colors',
                tab === id
                  ? 'border-accent-500 text-accent-400 bg-cab-800'
                  : 'border-transparent text-slate-400 hover:text-slate-200',
              )}
            >
              <Icon size={13} /> {label}
            </button>
          ))}
        </nav>

        <div className="min-h-0 flex-1">
          {tab === 'bible' && <BibleTab onSend={onSend} onAdd={onAdd} />}
          {tab === 'songs' && <SongsTab onSend={onSend} onAdd={onAdd} />}
          {tab === 'media' && <MediaTab onAdd={onAdd} onSend={onSend} />}
          {tab === 'backgrounds' && <BackgroundsTab currentItemId={currentItemId} onAssign={onAssign} />}
        </div>

        <div className="shrink-0 border-t border-cab-700 px-2 py-1.5 text-[11px] text-slate-500">
          <Btn variant="subtle" className="pointer-events-none px-0">Datos almacenados localmente · sin conexión</Btn>
        </div>
      </div>
    </Panel>
  )
}
