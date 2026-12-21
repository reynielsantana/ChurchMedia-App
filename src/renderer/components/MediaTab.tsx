import { useState } from 'react'
import { ImagePlus, ListPlus, MonitorPlay, Music2, Video, X, Play } from 'lucide-react'
import type { Slide, SlideKind } from '../../shared/types'
import { importMedia, importMediaPlaylist, type ImportKind } from '../mediaImport'
import { Btn, cx } from './ui'

interface MediaItem {
  id: string
  title: string
  kind: ImportKind
  url: string
  selected: boolean
}

interface Props {
  onAdd: (title: string, slides: Slide[]) => void
}

interface OpcionImportar {
  kind: ImportKind
  label: string
  hint: string
  icon: typeof ImagePlus
}

export function MediaTab({ onAdd }: Props) {
  const [busy, setBusy] = useState(false)
  const [status, setStatus] = useState('')
  const [library, setLibrary] = useState<MediaItem[]>([])
  const [libraryTitle, setLibraryTitle] = useState('')

  // Opciones de importación rápida
  const OPTIONS = [
    { kind: 'image' as ImportKind, label: 'Imagen', hint: 'JPG, PNG, WEBP', icon: ImagePlus },
    { kind: 'presentation' as ImportKind, label: 'PowerPoint', hint: 'Archivos .pptx', icon: MonitorPlay },
    { kind: 'video' as ImportKind, label: 'Vídeo', hint: 'MP4, WEBM', icon: Video },
    { kind: 'audio' as ImportKind, label: 'Audio', hint: 'MP3, WAV', icon: Music2 },
  ]

  // -------- importar un medio suelto --------
  const run = async (kind: ImportKind) => {
    if (busy) return
    setBusy(true)
    setStatus('Importando…')
    try {
      const result = await importMedia(kind)
      if (!result) {
        setStatus('Importación cancelada.')
        return
      }
      const newItem: MediaItem = {
        id: result.title,
        title: result.title,
        kind: result.slides[0]?.mediaKind ?? 'image',
        url: result.slides[0]?.mediaUrl ?? '',
        selected: true,
      }
      setLibrary((prev) => {
        const existingTitles = new Set(prev.map((i) => i.title))
        return [
          ...prev.filter((i) => !existingTitles.has(i.title)),
          ...[newItem],
        ]
      })
      setLibraryTitle(result.title)
      setStatus(`${result.title}: importado. Marca para proyectar.`)
    } catch (error) {
      setStatus(`Error: ${String(error)}`)
    } finally {
      setBusy(false)
    }
  }

  // -------- importar lista (múltiples archivos) --------
  const runPlaylist = async () => {
    if (busy) return
    setBusy(true)
    setStatus('Importando lista de reproducción…')
    try {
      const result = await importMediaPlaylist()
      if (!result) {
        setStatus('Importación cancelada.')
        return
      }
      setLibraryTitle('Lista de reproducción')
      setStatus(`Lista importada: ${result.slides.length} elemento(s).`)
      const items: MediaItem[] = result.slides.map((slide) => ({
        id: slide.id,
        title: slide.title,
        kind: slide.mediaKind ?? 'image',
        url: slide.mediaUrl ?? '',
        selected: true,
      }))
      setLibrary((prev) => {
        const existingTitles = new Set(prev.map((i) => i.title))
        return [
          ...prev.filter((i) => !existingTitles.has(i.title)),
          ...items,
        ]
      })
    } catch (error) {
      setStatus(`Error: ${String(error)}`)
    } finally {
      setBusy(false)
    }
  }

  // -------- selección --------
  const [selectedIds, setSelectedIds] = useState<Set<string>>(new Set())

  const toggleSelection = (id: string) =>
    setSelectedIds((s) => {
      const next = new Set(s)
      next.has(id) ? next.delete(id) : next.add(id)
      return next
    })

  const toggleAll = () =>
    setSelectedIds((s) =>
      s.size === library.length
        ? new Set()
        : new Set(library.map((item) => item.id)),
    )

  const allSelected = library.length > 0 && selectedIds.size === library.length

  // -------- añadir seleccionados al servicio --------
  const addSelected = () => {
    if (selectedIds.size === 0) {
      setStatus('Ningún elemento seleccionado.')
      return
    }
    const items = library.filter((item) => selectedIds.has(item.id))
    const slides: Slide[] = items.map((item) => ({
      id: item.id,
      kind: item.kind as SlideKind,
      title: item.title,
      lines: [],
      mediaUrl: item.url,
      mediaKind: item.kind,
      mediaName: item.title,
    }))

    setStatus(`Añadido ${slides.length} elemento(s) al servicio.`)
    onAdd(libraryTitle || 'Médios', slides)
    setLibrary([])
    setSelectedIds(new Set())
    setLibraryTitle('')
  }

  return (
    <div className="shrink-0 rounded border border-cab-700 bg-cab-900 p-2">
      <div className="mb-2 flex items-center gap-2">
        <span className="text-[11px] font-bold uppercase tracking-wide text-slate-300">
          Proyectar medio
        </span>
        <span className="text-[10px] text-slate-500">
          Carga archivos y selecciónalos para proyectar
        </span>
      </div>

      {/* Barra de importación rápida */}
      <div className="grid grid-cols-2 gap-1.5 mb-2 sm:grid-cols-4">
        {OPTIONS.map(({ kind, label, hint, icon: Icon }) => (
          <Btn
            key={kind}
            className={cx('h-10 py-1', busy && 'opacity-50')}
            disabled={busy}
            onClick={() => void run(kind)}
          >
            <Icon size={14} />
            <span className="text-[10px] font-bold">{label}</span>
            <span className="text-[8px] font-normal text-slate-500">{hint}</span>
          </Btn>
        ))}
      </div>

      {/* Lista de importados */}
      {library.length > 0 && (
        <div className="h-[200px] overflow-y-auto space-y-1 p-1">
          <div className="flex items-center justify-between text-[8px] text-slate-500 mb-1">
            <span>{libraryTitle || 'Elementos importados'}</span>
            <span>
              {allSelected ? 'Quitar selección' : 'Seleccionar todo'}
            </span>
          </div>

          <div className="space-y-1">
            {library.map((item) => (
              <div
                key={item.id}
                className={cx(
                  'flex items-center gap-2 rounded bg-cab-950/70 p-1',
                  selectedIds.has(item.id) ? 'ring-1 ring-accent-500/50' : '',
                )}
              >
                <input
                  type="checkbox"
                  checked={selectedIds.has(item.id)}
                  onChange={() => toggleSelection(item.id)}
                  className="rounded w-3 h-3 accent-accent-500"
                />
                <span className="truncate flex-1 text-[9px] text-slate-100">
                  {item.title}
                </span>
                {item.kind === 'video' && (
                  <span className="text-[8px] text-slate-500">📹</span>
                )}
                {item.kind === 'audio' && (
                  <span className="text-[8px] text-slate-500">🎵</span>
                )}
                {item.kind === 'image' && (
                  <span className="text-[8px] text-slate-500">🖼️</span>
                )}
                {selectedIds.has(item.id) && (
                  <Btn
                    variant="subtle"
                    className="h-5 w-5 px-0"
                    onClick={() => toggleSelection(item.id)}
                  >
                    <X size={10} />
                  </Btn>
                )}
              </div>
            ))}
          </div>

          <div className="flex items-center justify-between mt-1 text-[8px]">
            <Btn
              variant="subtle"
              className="h-5 w-5 px-0"
              onClick={toggleAll}
            >
              <input
                type="checkbox"
                checked={allSelected}
                onChange={() => toggleAll()}
                className="hidden"
              />
              <span>{allSelected ? 'Quitar' : 'Seleccionar todo'}</span>
            </Btn>
            {selectedIds.size > 0 && (
              <Btn
                className="mt-1 h-7 w-full bg-gradient-to-r from-accent-500 to-cyan-400 text-cab-950"
                onClick={addSelected}
              >
                <Play size={12} /> Añadir {String(selectedIds.size)} al servicio
              </Btn>
            )}
          </div>
        </div>
      )}

      {library.length === 0 && (
        <div className="grid grid-cols-2 gap-1.5 sm:grid-cols-4">
          {OPTIONS.map(({ kind, label, hint, icon: Icon }) => (
            <Btn
              key={kind}
              className={cx('h-10 py-1', busy && 'opacity-50')}
              disabled={busy}
              onClick={() => void run(kind)}
            >
              <Icon size={14} />
              <span className="text-[10px] font-bold">{label}</span>
              <span className="text-[8px] font-normal text-slate-500">{hint}</span>
            </Btn>
          ))}
        </div>
      )}

      {status && <div className="mt-2 text-[9px] text-accent-400">{status}</div>}
    </div>
  )
}
