import { Check, ImagePlus, MonitorPlay, Plus, Trash2, Video } from 'lucide-react'
import type { Background, Slide } from '../../shared/types'
import { uid } from '../../shared/utils'
import { useApp } from '../context/AppContext'
import { mediaSrc } from '../media'
import { Btn, cx } from './ui'

interface Props {
  currentItemId?: string | null
  onAssign: (backgroundId: string) => void
  onAdd?: (title: string, slides: Slide[], sourceId?: string, backgroundId?: string) => void
}

export function BackgroundsTab({ currentItemId, onAssign, onAdd }: Props) {
  const { data, setData } = useApp()

  const importMedia = async (kind: 'image' | 'video') => {
    if (!window.electronAPI) return
    const media = await window.electronAPI.mediaPick(kind)
    if (!media) return
    const bg: Background = {
      id: uid('bg-'),
      name: media.name,
      kind: media.kind === 'audio' ? 'image' : media.kind,
      value: media.url,
    }
    setData((d) => ({ ...d, backgrounds: [bg, ...d.backgrounds] }))
  }

  const importLogo = async () => {
    if (!window.electronAPI) return
    const media = await window.electronAPI.mediaPick('image')
    if (!media) return
    setData((d) => ({ ...d, logoPath: media.url }))
  }

  const remove = (id: string) => {
    const bg = data.backgrounds.find((b) => b.id === id)
    if (!window.confirm(`¿Eliminar el fondo “${bg?.name ?? ''}”?`)) return
    setData((d) => ({
      ...d,
      backgrounds: d.backgrounds.filter((b) => b.id !== id),
      activeBackgroundId: d.activeBackgroundId === id ? null : d.activeBackgroundId,
      songs: d.songs.map((s) => (s.backgroundId === id ? { ...s, backgroundId: undefined } : s)),
      service: d.service.map((item) =>
        item.backgroundId === id
          ? { ...item, backgroundId: undefined, slides: item.slides.map((s) => ({ ...s, backgroundId: undefined })) }
          : item,
      ),
    }))
  }

  return (
    <div className="flex h-full flex-col gap-3 p-3">
      <div className="flex flex-wrap gap-1">
        <Btn onClick={() => void importMedia('image')}><ImagePlus size={12} /> Imagen</Btn>
        <Btn onClick={() => void importMedia('video')}><Video size={12} /> Vídeo loop</Btn>
        <Btn onClick={() => void importLogo()} className="ml-auto">Logo iglesia</Btn>
      </div>

      <div className="flex flex-wrap items-center gap-2 rounded border border-cab-700 bg-cab-900 px-2 py-2">
        <Btn
          active={Boolean(data.settings.idleLogoEnabled && data.logoPath)}
          disabled={!data.logoPath}
          onClick={() => setData((d) => ({
            ...d,
            settings: { ...d.settings, idleLogoEnabled: !d.settings.idleLogoEnabled },
          }))}
        >
          <MonitorPlay size={12} /> Logo en espera
        </Btn>
        <span className="text-[11px] text-slate-400">
          {data.logoPath
            ? data.settings.idleLogoEnabled
              ? 'Se muestra centrado cuando no proyectas nada.'
              : 'Actívalo para mostrarlo cuando no proyectes nada.'
            : 'Primero elige el logo de tu iglesia.'}
        </span>
      </div>

      <p className="text-[11px] leading-relaxed text-slate-400">
        Los fondos animados se mueven solos y funcionan sin Internet. Los vídeos se reproducen en bucle y silenciados. El fondo global se usa cuando el elemento del servicio no tiene uno asignado.
      </p>

      <div className="grid min-h-0 flex-1 auto-rows-max grid-cols-2 gap-2 overflow-auto content-start">
        {data.backgrounds.map((bg) => {
          const isGlobal = data.activeBackgroundId === bg.id
          return (
            <div key={bg.id} className={cx('overflow-hidden rounded border bg-cab-900', isGlobal ? 'border-accent-500' : 'border-cab-700')}>
              <div className="relative h-16 w-full overflow-hidden">
                {bg.kind === 'gradient' && <div className="h-full w-full" style={{ background: bg.value }} />}
                {bg.kind === 'animated' && (
                  <div className={cx('cps-animated-bg', `cps-bg-${bg.value}`)} />
                )}
                {bg.kind === 'image' && <img src={mediaSrc(bg.value)} alt="" className="h-full w-full object-cover" />}
                {bg.kind === 'video' && (
                  <video src={mediaSrc(bg.value)} autoPlay loop muted playsInline className="h-full w-full object-cover" />
                )}
                {bg.kind === 'video' && (
                  <span className="absolute left-1 top-1 rounded bg-black/70 px-1 text-[11px] font-bold text-accent-400">LOOP</span>
                )}
                {bg.kind === 'animated' && (
                  <span className="absolute left-1 top-1 rounded bg-black/70 px-1 text-[11px] font-bold text-accent-400">MOV</span>
                )}
                {isGlobal && (
                  <span className="absolute right-1 top-1 rounded bg-accent-500 px-1.5 py-0.5 text-[11px] font-bold text-cab-950">GLOBAL</span>
                )}
              </div>
              <div className="p-1.5">
                <div className="mb-1 truncate text-[11px] font-semibold text-slate-300" title={bg.name}>{bg.name}</div>
                <div className="flex gap-1">
                  <Btn
                    className="flex-1 px-1 py-1 text-[11px]"
                    variant={isGlobal ? 'primary' : 'ghost'}
                    title="Usar como fondo global"
                    onClick={() => setData((d) => ({ ...d, activeBackgroundId: bg.id }))}
                  >
                    {isGlobal ? <Check size={11} /> : <Plus size={11} />} Global
                  </Btn>
                  <Btn
                    className="px-1 py-1 text-[11px]"
                    title="Asignar al elemento actual del servicio"
                    disabled={!currentItemId}
                    onClick={() => onAssign(bg.id)}
                  >
                    Asignar
                  </Btn>
                  {bg.kind !== 'gradient' && bg.kind !== 'animated' && (
                    <Btn className="px-1 py-1" variant="danger" title="Eliminar" onClick={() => remove(bg.id)}>
                      <Trash2 size={11} />
                    </Btn>
                  )}
                </div>
              </div>
            </div>
          )
        })}
      </div>
    </div>
  )
}
