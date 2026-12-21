import { Eye, MonitorPlay } from 'lucide-react'
import type { LiveState } from '../../shared/types'
import { OutputStage } from './OutputStage'
import { Btn, Panel } from './ui'

interface Props {
  live: LiveState
  label: string
  onPrev: () => void
  onNext: () => void
}

export function PreviewPanel({ live, label, onPrev, onNext }: Props) {
  return (
    <Panel title="Vista previa (idéntica a la salida)" icon={<Eye size={13} />} className="shrink-0" actions={<MonitorPlay size={13} className="text-slate-500" />}>
      <div className="p-2">
        <div className="aspect-video w-full overflow-hidden rounded border border-cab-600 bg-black">
          <OutputStage state={live} preview />
        </div>
        <div className="mt-2 flex items-center gap-2">
          <Btn onClick={onPrev} className="px-2">◀</Btn>
          <Btn onClick={onNext} className="px-2">▶</Btn>
          <span className="min-w-0 flex-1 truncate text-[11px] text-slate-400">{label}</span>
        </div>
      </div>
    </Panel>
  )
}
