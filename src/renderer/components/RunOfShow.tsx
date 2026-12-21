import { ArrowDown, ArrowUp, FileText, ListOrdered, Plus, Trash2 } from 'lucide-react'
import type { ServiceItem, Slide, SlideKind } from '../../shared/types'
import { uid } from '../../shared/utils'
import { useApp } from '../context/AppContext'
import { Btn, cx, Panel } from './ui'

interface Props {
  itemIndex: number
  slideIndex: number
  onJump: (itemIndex: number, slideIndex: number) => void
}

const TYPE_COLOR: Record<SlideKind, string> = {
  bible: 'bg-[#17456f]',
  lyrics: 'bg-[#4b3a72]',
  text: 'bg-[#2c6338]',
  image: 'bg-[#7c3aed]',
  video: 'bg-[#b45309]',
  audio: 'bg-[#be185d]',
  presentation: 'bg-[#0f766e]',
  title: 'bg-[#a16207]',
}
const TYPE_LABEL: Record<SlideKind, string> = {
  bible: 'BIBLIA',
  lyrics: 'CANCIÓN',
  text: 'TEXTO',
  image: 'IMAGEN',
  video: 'VÍDEO',
  audio: 'AUDIO',
  presentation: 'PPT',
  title: 'TÍTULO',
}

export function RunOfShow({ itemIndex, slideIndex, onJump }: Props) {
  const { data, setData } = useApp()

  const move = (index: number, delta: number) => {
    const target = index + delta
    if (target < 0 || target >= data.service.length) return
    setData((d) => {
      const service = [...d.service]
      const [item] = service.splice(index, 1)
      service.splice(target, 0, item)
      return { ...d, service }
    })
    if (itemIndex === index) onJump(target, slideIndex)
    else if (itemIndex === target) onJump(index, slideIndex)
  }

  const remove = (index: number) => {
    setData((d) => ({ ...d, service: d.service.filter((_, i) => i !== index) }))
    if (itemIndex === index) onJump(-1, 0)
  }

  const addText = () => {
    const slide: Slide = {
      id: uid('s-'),
      kind: 'text',
      title: 'Texto / anuncio',
      caption: 'Anuncio',
      lines: ['Escribe aquí tu texto'],
    }
    const item: ServiceItem = { id: uid('i-'), type: 'text', title: 'Texto / anuncio', slides: [slide] }
    setData((d) => ({ ...d, service: [...d.service, item] }))
    onJump(data.service.length, 0)
  }

  return (
    <Panel
      title="Orden del servicio (Run of Show)"
      icon={<ListOrdered size={13} />}
      className="h-full"
      actions={
        <>
          <Btn onClick={addText} title="Añadir diapositiva de texto"><Plus size={13} /> Texto</Btn>
          <Btn
            variant="danger"
            title="Vaciar servicio"
            disabled={!data.service.length}
            onClick={() => {
              if (!window.confirm('¿Vaciar el orden del servicio? Se quitarán todos los elementos.')) return
              setData((d) => ({ ...d, service: [] }))
              onJump(-1, 0)
            }}
          >
            <Trash2 size={13} />
          </Btn>
        </>
      }
    >
      <div className="space-y-2 p-2">
        {data.service.length === 0 && (
          <div className="mt-10 text-center text-xs text-slate-500">
            <FileText size={28} className="mx-auto mb-2 opacity-40" />
            Añade canciones o pasajes desde la biblioteca para construir el servicio.
          </div>
        )}

        {data.service.map((item, i) => {
          const isCurrent = itemIndex === i
          return (
            <div key={item.id} className={cx('rounded border', isCurrent ? 'border-accent-500 bg-accent-500/5' : 'border-cab-700 bg-cab-900')}>
              <div className="flex items-center gap-1.5 border-b border-cab-700/70 px-2 py-1.5">
                <span className={cx('w-5 text-center text-[11px] font-bold', isCurrent ? 'text-accent-400' : 'text-slate-500')}>
                  {i + 1}
                </span>
                <span
                  title={TYPE_LABEL[item.type]}
                  className={cx('h-6 w-1.5 shrink-0 rounded', TYPE_COLOR[item.type])}
                />
                <button
                  type="button"
                  onClick={() => onJump(i, 0)}
                  className="min-w-0 flex-1 truncate text-left text-xs font-semibold text-slate-200 hover:text-accent-400"
                >
                  {item.title}
                </button>
                {isCurrent && <span className="rounded bg-accent-500 px-1.5 py-0.5 text-[11px] font-bold text-cab-950">EN VIVO</span>}
                <Btn variant="subtle" className="px-1 py-1" onClick={() => move(i, -1)} title="Subir"><ArrowUp size={12} /></Btn>
                <Btn variant="subtle" className="px-1 py-1" onClick={() => move(i, 1)} title="Bajar"><ArrowDown size={12} /></Btn>
                <Btn variant="subtle" className="px-1 py-1" onClick={() => remove(i)} title="Eliminar"><Trash2 size={12} /></Btn>
              </div>

              <div className="flex flex-wrap gap-1 p-1.5">
                {item.slides.map((slide, s) => (
                  <button
                    key={slide.id}
                    type="button"
                    onClick={() => onJump(i, s)}
                    aria-label={slide.lines.join(' / ')} title={slide.lines.join(' / ')}
                    className={cx(
                      'rounded px-2 py-1 text-[11px]',
                      isCurrent && slideIndex === s
                        ? 'bg-accent-500 font-bold text-cab-950'
                        : 'bg-cab-800 text-slate-400 hover:bg-cab-700 hover:text-slate-100',
                    )}
                  >
                    {s + 1}{slide.caption ? ` · ${slide.caption}` : ''}
                  </button>
                ))}
              </div>

              <textarea
                rows={2}
                placeholder="Notas del operador…"
                value={item.notes ?? ''}
                onChange={(e) => {
                  const notes = e.target.value
                  setData((d) => ({
                    ...d,
                    service: d.service.map((it, idx) => (idx === i ? { ...it, notes } : it)),
                  }))
                }}
                className="mx-1.5 mb-1.5 w-[calc(100%-0.75rem)] resize-none rounded bg-cab-950/60 px-2 py-1 text-[11px] text-slate-300 outline-none ring-1 ring-cab-700 placeholder:text-slate-400"
              />
            </div>
          )
        })}
      </div>
    </Panel>
  )
}
