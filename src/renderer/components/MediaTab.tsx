import { useMemo, useRef, useState } from 'react'
import {
  ArrowDown, ArrowUp, FolderPlus, Heart, ImagePlus, ListMusic, MonitorPlay,
  Music2, Play, Plus, Search, Star, Trash2, Upload, Video, X,
} from 'lucide-react'
import type { Background, MediaAsset, MediaPlaylist, Slide } from '../../shared/types'
import { uid } from '../../shared/utils'
import { useApp } from '../context/AppContext'
import { mediaSrc } from '../media'
import { importMedia } from '../mediaImport'
import {
  assetToSlide, filesFromDrop, fingerprint, formatDuration, formatSize, importFileToLibrary, kindOfFile,
} from '../mediaLibrary'
import { Btn, cx } from './ui'

interface Props {
  onAdd: (title: string, slides: Slide[]) => void
  onSend: (slide: Slide) => void
}

type Filter = 'all' | 'image' | 'video' | 'audio' | 'background' | 'favorite'
const FILTERS: Array<{ id: Filter; label: string }> = [
  { id: 'all', label: 'Todo' },
  { id: 'image', label: 'Fotos' },
  { id: 'video', label: 'Vídeos' },
  { id: 'audio', label: 'Audio' },
  { id: 'background', label: 'Fondos' },
  { id: 'favorite', label: 'Favoritos' },
]

export function MediaTab({ onAdd, onSend }: Props) {
  const { data, setData } = useApp()
  const library = data.mediaLibrary ?? []
  const playlists = data.mediaPlaylists ?? []
  const [filter, setFilter] = useState<Filter>('all')
  const [query, setQuery] = useState('')
  const [tagFilter, setTagFilter] = useState('')
  const [sort, setSort] = useState<'recent' | 'name'>('recent')
  const [previewId, setPreviewId] = useState<string | null>(null)
  const [activeListId, setActiveListId] = useState<string | null>(null)
  const [dragOver, setDragOver] = useState(false)
  const [progress, setProgress] = useState<{ done: number; total: number } | null>(null)
  const [status, setStatus] = useState('')
  const [tagDraft, setTagDraft] = useState('')
  const fileInput = useRef<HTMLInputElement>(null)

  const allTags = useMemo(() => [...new Set(library.flatMap((a) => a.tags))].sort(), [library])
  const visible = useMemo(() => {
    const q = query.trim().toLowerCase()
    const list = library.filter((a) => {
      if (filter === 'favorite' && !a.favorite) return false
      if (filter === 'background' && !a.isBackground) return false
      if ((filter === 'image' || filter === 'video' || filter === 'audio') && a.kind !== filter) return false
      if (tagFilter && !a.tags.includes(tagFilter)) return false
      if (q && !a.name.toLowerCase().includes(q) && !a.tags.some((t) => t.toLowerCase().includes(q))) return false
      return true
    })
    return list.sort((a, b) => (sort === 'name' ? a.name.localeCompare(b.name) : b.addedAt - a.addedAt))
  }, [library, filter, query, tagFilter, sort])

  const preview = library.find((a) => a.id === previewId) ?? null
  const activeList = playlists.find((p) => p.id === activeListId) ?? null

  const patchAsset = (id: string, patch: Partial<MediaAsset>) =>
    setData((d) => ({ ...d, mediaLibrary: (d.mediaLibrary ?? []).map((a) => (a.id === id ? { ...a, ...patch } : a)) }))

  const importFiles = async (files: File[]) => {
    const supported = files.filter((f) => kindOfFile(f))
    if (!supported.length) {
      setStatus('No se encontraron fotos, vídeos ni audios en lo soltado.')
      return
    }
    setProgress({ done: 0, total: supported.length })
    const known = new Set(library.map((a) => a.fingerprint).filter(Boolean))
    const added: MediaAsset[] = []
    let duplicates = 0
    for (const [index, file] of supported.entries()) {
      try {
        const fp = await fingerprint(file)
        if (known.has(fp)) {
          duplicates += 1
        } else {
          known.add(fp)
          added.push(await importFileToLibrary(file, fp))
        }
      } catch (error) {
        setStatus(`Error con ${file.name}: ${String(error)}`)
      }
      setProgress({ done: index + 1, total: supported.length })
    }
    if (added.length) setData((d) => ({ ...d, mediaLibrary: [...added, ...(d.mediaLibrary ?? [])] }))
    setProgress(null)
    setStatus(
      `${added.length} archivo(s) añadidos a la biblioteca.` +
        (duplicates ? ` ${duplicates} duplicado(s) omitidos.` : ''),
    )
  }

  const importPptx = async () => {
    const result = await importMedia('presentation').catch(() => null)
    if (result) onAdd(result.title, result.slides)
  }

  const toScreen = (asset: MediaAsset) => {
    onSend(assetToSlide(asset))
    setStatus(`Al aire: ${asset.name}`)
  }

  const asBackground = (asset: MediaAsset) => {
    if (asset.kind === 'audio') return
    setData((d) => {
      const existing = d.backgrounds.find((b) => b.value === asset.url)
      const bg: Background = existing ?? { id: uid('bg-'), name: asset.name, kind: asset.kind === 'video' ? 'video' : 'image', value: asset.url, thumb: asset.thumb }
      return {
        ...d,
        backgrounds: existing ? d.backgrounds : [bg, ...d.backgrounds],
        activeBackgroundId: bg.id,
        mediaLibrary: (d.mediaLibrary ?? []).map((a) => (a.id === asset.id ? { ...a, isBackground: true } : a)),
      }
    })
    setStatus(`Fondo global: ${asset.name}`)
  }

  const removeAsset = (asset: MediaAsset) => {
    if (!window.confirm(`¿Quitar “${asset.name}” de la biblioteca? El archivo no se borra del disco.`)) return
    setData((d) => ({
      ...d,
      mediaLibrary: (d.mediaLibrary ?? []).filter((a) => a.id !== asset.id),
      mediaPlaylists: (d.mediaPlaylists ?? []).map((p) => ({ ...p, assetIds: p.assetIds.filter((id) => id !== asset.id) })),
    }))
    if (previewId === asset.id) setPreviewId(null)
  }

  const createList = () => {
    const name = window.prompt('Nombre de la lista (p. ej. Domingo AM)')?.trim()
    if (!name) return
    const list: MediaPlaylist = { id: uid('pl-'), name, assetIds: [], updatedAt: Date.now() }
    setData((d) => ({ ...d, mediaPlaylists: [...(d.mediaPlaylists ?? []), list] }))
    setActiveListId(list.id)
  }

  const patchList = (id: string, assetIds: string[]) =>
    setData((d) => ({
      ...d,
      mediaPlaylists: (d.mediaPlaylists ?? []).map((p) => (p.id === id ? { ...p, assetIds, updatedAt: Date.now() } : p)),
    }))

  const addToList = (listId: string, assetId: string) => {
    const list = playlists.find((p) => p.id === listId)
    if (list && !list.assetIds.includes(assetId)) patchList(listId, [...list.assetIds, assetId])
  }

  const moveInList = (list: MediaPlaylist, index: number, delta: number) => {
    const next = [...list.assetIds]
    const target = index + delta
    if (target < 0 || target >= next.length) return
    ;[next[index], next[target]] = [next[target], next[index]]
    patchList(list.id, next)
  }

  const projectList = (list: MediaPlaylist) => {
    const slides = list.assetIds
      .map((id) => library.find((a) => a.id === id))
      .filter((a): a is MediaAsset => Boolean(a))
      .map(assetToSlide)
    if (slides.length) onAdd(list.name, slides)
  }

  return (
    <div
      className={cx('flex h-full min-h-0 flex-col gap-2 p-2', dragOver && 'ring-2 ring-inset ring-accent-400')}
      onDragOver={(e) => { e.preventDefault(); setDragOver(true) }}
      onDragLeave={() => setDragOver(false)}
      onDrop={(e) => {
        e.preventDefault()
        setDragOver(false)
        const assetId = e.dataTransfer.getData('text/churchmedia-asset')
        if (!assetId) void filesFromDrop(e.dataTransfer).then(importFiles)
      }}
    >
      <div className="flex flex-wrap items-center gap-1.5">
        <span className="text-[11px] font-bold uppercase tracking-wide text-slate-300">Biblioteca multimedia</span>
        <span className="text-[11px] text-slate-400">Arrastra archivos o carpetas aquí para importar</span>
        <div className="ml-auto flex gap-1.5">
          <Btn onClick={() => fileInput.current?.click()}><Upload size={13} /> Importar</Btn>
          <Btn onClick={() => void importPptx()}><MonitorPlay size={13} /> PowerPoint</Btn>
          <Btn onClick={createList}><FolderPlus size={13} /> Nueva lista</Btn>
        </div>
        <input
          ref={fileInput}
          type="file"
          multiple
          accept="image/*,video/*,audio/*"
          className="hidden"
          onChange={(e) => { void importFiles([...(e.target.files ?? [])]); e.target.value = '' }}
        />
      </div>

      {progress && (
        <div className="rounded border border-cab-700 bg-cab-900 px-2 py-1.5 text-[11px] text-slate-300">
          Importando {progress.done} de {progress.total}…
          <div className="mt-1 h-1.5 overflow-hidden rounded bg-cab-950">
            <div className="h-full bg-accent-500 transition-all" style={{ width: `${(progress.done / progress.total) * 100}%` }} />
          </div>
        </div>
      )}

      <div className="flex flex-wrap items-center gap-1.5">
        <label className="flex min-w-[180px] flex-1 items-center gap-1.5 rounded bg-cab-950/80 px-2 ring-1 ring-white/10">
          <Search size={13} className="text-slate-400" />
          <input
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Buscar por nombre o etiqueta…"
            className="h-9 w-full bg-transparent text-xs text-slate-100 outline-none"
          />
        </label>
        {FILTERS.map((f) => (
          <Btn key={f.id} active={filter === f.id} onClick={() => setFilter(f.id)}>{f.label}</Btn>
        ))}
        <select
          value={sort}
          onChange={(e) => setSort(e.target.value as 'recent' | 'name')}
          className="h-9 rounded bg-cab-950/80 px-2 text-xs text-slate-100 ring-1 ring-white/10"
          aria-label="Ordenar"
        >
          <option value="recent">Recientes</option>
          <option value="name">Nombre</option>
        </select>
      </div>

      {allTags.length > 0 && (
        <div className="flex flex-wrap gap-1">
          {allTags.map((tag) => (
            <button
              key={tag}
              type="button"
              onClick={() => setTagFilter(tagFilter === tag ? '' : tag)}
              className={cx(
                'min-h-9 rounded-full px-2.5 text-[11px] font-semibold ring-1',
                tagFilter === tag ? 'bg-accent-500 text-cab-950 ring-accent-400' : 'bg-cab-800 text-slate-300 ring-white/10',
              )}
            >
              {tag}
            </button>
          ))}
        </div>
      )}

      <div className="flex min-h-0 flex-1 gap-2">
        <div className="min-w-0 flex-1 overflow-auto">
          {visible.length === 0 ? (
            <div className="flex h-full flex-col items-center justify-center gap-2 rounded border border-dashed border-cab-700 p-6 text-center">
              <ImagePlus size={28} className="text-slate-500" />
              <p className="text-xs text-slate-400">
                {library.length === 0
                  ? 'Tu biblioteca está vacía. Arrastra fotos, vídeos o audios aquí, o pulsa Importar.'
                  : 'Nada coincide con la búsqueda o el filtro.'}
              </p>
            </div>
          ) : (
            <div className="grid grid-cols-2 gap-2 content-start sm:grid-cols-3 xl:grid-cols-4">
              {visible.map((asset) => (
                <AssetCard
                  key={asset.id}
                  asset={asset}
                  selected={previewId === asset.id}
                  onSelect={() => setPreviewId(asset.id)}
                  onFavorite={() => patchAsset(asset.id, { favorite: !asset.favorite })}
                />
              ))}
            </div>
          )}
        </div>

        <aside className="flex w-56 shrink-0 flex-col gap-2 overflow-auto">
          {preview && (
            <section className="rounded border border-cab-700 bg-cab-900 p-2">
              <div className="overflow-hidden rounded bg-black">
                {preview.kind === 'image' && <img src={mediaSrc(preview.url)} alt="" className="aspect-video w-full object-contain" />}
                {preview.kind === 'video' && (
                  <video src={mediaSrc(preview.url)} controls muted loop playsInline className="aspect-video w-full" />
                )}
                {preview.kind === 'audio' && (
                  <div className="flex aspect-video flex-col items-center justify-center gap-2 p-2">
                    <Music2 size={28} className="text-accent-400" />
                    <audio src={mediaSrc(preview.url)} controls className="w-full" />
                  </div>
                )}
              </div>
              <div className="mt-1.5 truncate text-xs font-semibold text-slate-100" title={preview.name}>{preview.name}</div>
              <div className="text-[11px] text-slate-400">
                {[formatDuration(preview.durationMs), formatSize(preview.size)].filter(Boolean).join(' · ')}
              </div>
              <div className="mt-2 grid grid-cols-2 gap-1.5">
                <Btn variant="primary" onClick={() => toScreen(preview)}><Play size={13} /> A pantalla</Btn>
                <Btn disabled={preview.kind === 'audio'} onClick={() => asBackground(preview)}>Como fondo</Btn>
                <Btn disabled={!activeList} onClick={() => activeList && addToList(activeList.id, preview.id)}>
                  <Plus size={13} /> A la lista
                </Btn>
                <Btn variant="danger" onClick={() => removeAsset(preview)}><Trash2 size={13} /> Quitar</Btn>
              </div>
              <div className="mt-2 flex flex-wrap gap-1">
                {preview.tags.map((tag) => (
                  <button
                    key={tag}
                    type="button"
                    title="Quitar etiqueta"
                    onClick={() => patchAsset(preview.id, { tags: preview.tags.filter((t) => t !== tag) })}
                    className="flex min-h-9 items-center gap-1 rounded-full bg-cab-800 px-2.5 text-[11px] text-slate-200 ring-1 ring-white/10"
                  >
                    {tag} <X size={11} />
                  </button>
                ))}
              </div>
              <form
                className="mt-1.5 flex gap-1.5"
                onSubmit={(e) => {
                  e.preventDefault()
                  const tag = tagDraft.trim()
                  if (tag && !preview.tags.includes(tag)) patchAsset(preview.id, { tags: [...preview.tags, tag] })
                  setTagDraft('')
                }}
              >
                <input
                  value={tagDraft}
                  onChange={(e) => setTagDraft(e.target.value)}
                  placeholder="Etiqueta: Adoración, Navidad…"
                  className="h-9 min-w-0 flex-1 rounded bg-cab-950/80 px-2 text-xs text-slate-100 ring-1 ring-white/10 outline-none"
                />
                <Btn type="submit">Añadir</Btn>
              </form>
            </section>
          )}

          <section className="rounded border border-cab-700 bg-cab-900 p-2">
            <div className="mb-1.5 flex items-center gap-1.5 text-[11px] font-bold uppercase tracking-wide text-slate-300">
              <ListMusic size={13} /> Listas del culto
            </div>
            {playlists.length === 0 && (
              <p className="text-[11px] leading-relaxed text-slate-400">
                Crea una lista y arrastra multimedia sobre ella para proyectar en secuencia.
              </p>
            )}
            <div className="space-y-1.5">
              {playlists.map((list) => (
                <div
                  key={list.id}
                  onDragOver={(e) => e.preventDefault()}
                  onDrop={(e) => {
                    e.preventDefault()
                    e.stopPropagation()
                    const assetId = e.dataTransfer.getData('text/churchmedia-asset')
                    if (assetId) addToList(list.id, assetId)
                  }}
                  className={cx('rounded border p-1.5', activeListId === list.id ? 'border-accent-500 bg-cab-800' : 'border-cab-700 bg-cab-950/60')}
                >
                  <button type="button" className="flex min-h-9 w-full items-center gap-1.5 text-left" onClick={() => setActiveListId(list.id)}>
                    <span className="min-w-0 flex-1 truncate text-xs font-semibold text-slate-100">{list.name}</span>
                    <span className="text-[11px] text-slate-400">{list.assetIds.length}</span>
                  </button>
                  {activeListId === list.id && (
                    <>
                      <div className="space-y-1">
                        {list.assetIds.map((id, index) => {
                          const asset = library.find((a) => a.id === id)
                          if (!asset) return null
                          return (
                            <div key={id} className="flex items-center gap-1 rounded bg-cab-900 px-1.5 py-1">
                              <span className="min-w-0 flex-1 truncate text-[11px] text-slate-200">{index + 1}. {asset.name}</span>
                              <button type="button" aria-label="Subir" className="flex h-9 w-7 items-center justify-center text-slate-400" onClick={() => moveInList(list, index, -1)}><ArrowUp size={12} /></button>
                              <button type="button" aria-label="Bajar" className="flex h-9 w-7 items-center justify-center text-slate-400" onClick={() => moveInList(list, index, 1)}><ArrowDown size={12} /></button>
                              <button
                                type="button"
                                aria-label="Quitar de la lista"
                                className="flex h-9 w-7 items-center justify-center text-slate-400"
                                onClick={() => patchList(list.id, list.assetIds.filter((x) => x !== id))}
                              >
                                <X size={12} />
                              </button>
                            </div>
                          )
                        })}
                        {list.assetIds.length === 0 && (
                          <p className="text-[11px] text-slate-500">Arrastra multimedia aquí.</p>
                        )}
                      </div>
                      <div className="mt-1.5 flex gap-1.5">
                        <Btn variant="primary" className="flex-1" disabled={!list.assetIds.length} onClick={() => projectList(list)}>
                          <Play size={13} /> Proyectar lista
                        </Btn>
                        <Btn
                          variant="danger"
                          title="Eliminar lista"
                          onClick={() => {
                            if (!window.confirm(`¿Eliminar la lista “${list.name}”?`)) return
                            setData((d) => ({ ...d, mediaPlaylists: (d.mediaPlaylists ?? []).filter((p) => p.id !== list.id) }))
                            setActiveListId(null)
                          }}
                        >
                          <Trash2 size={13} />
                        </Btn>
                      </div>
                    </>
                  )}
                </div>
              ))}
            </div>
          </section>
        </aside>
      </div>

      {status && <div className="text-[11px] text-accent-400">{status}</div>}
    </div>
  )
}

function AssetCard({
  asset, selected, onSelect, onFavorite,
}: {
  asset: MediaAsset
  selected: boolean
  onSelect: () => void
  onFavorite: () => void
}) {
  const [hover, setHover] = useState(false)
  return (
    <div
      draggable
      onDragStart={(e) => e.dataTransfer.setData('text/churchmedia-asset', asset.id)}
      onMouseEnter={() => setHover(true)}
      onMouseLeave={() => setHover(false)}
      className={cx('overflow-hidden rounded border bg-cab-900', selected ? 'border-accent-500' : 'border-cab-700')}
    >
      <button type="button" onClick={onSelect} className="relative block aspect-video w-full bg-black text-left">
        {asset.kind === 'image' && <img src={mediaSrc(asset.url)} alt="" loading="lazy" className="h-full w-full object-cover" />}
        {asset.kind === 'video' && (hover ? (
          <video src={mediaSrc(asset.url)} autoPlay muted loop playsInline className="h-full w-full object-cover" />
        ) : asset.thumb ? (
          <img src={asset.thumb} alt="" className="h-full w-full object-cover" />
        ) : (
          <span className="flex h-full items-center justify-center"><Video size={26} className="text-slate-500" /></span>
        ))}
        {asset.kind === 'audio' && (
          <span className="flex h-full items-center justify-center"><Music2 size={26} className="text-accent-400" /></span>
        )}
        <span className="absolute bottom-1 left-1 rounded bg-black/75 px-1.5 py-0.5 text-[11px] font-semibold text-slate-100">
          {[formatDuration(asset.durationMs), formatSize(asset.size)].filter(Boolean).join(' · ') || asset.kind}
        </span>
        {asset.isBackground && (
          <span className="absolute left-1 top-1 rounded bg-accent-500 px-1.5 py-0.5 text-[11px] font-bold text-cab-950">FONDO</span>
        )}
      </button>
      <div className="flex items-center gap-1 p-1.5">
        <span className="min-w-0 flex-1 truncate text-[11px] font-semibold text-slate-200" title={asset.name}>{asset.name}</span>
        <button
          type="button"
          aria-label={asset.favorite ? 'Quitar de favoritos' : 'Marcar favorito'}
          onClick={onFavorite}
          className={cx('flex h-9 w-9 shrink-0 items-center justify-center rounded', asset.favorite ? 'text-amber-400' : 'text-slate-500')}
        >
          {asset.favorite ? <Star size={15} fill="currentColor" /> : <Heart size={15} />}
        </button>
      </div>
      {asset.tags.length > 0 && (
        <div className="flex flex-wrap gap-1 px-1.5 pb-1.5">
          {asset.tags.map((tag) => (
            <span key={tag} className="rounded-full bg-cab-800 px-2 py-0.5 text-[11px] text-slate-300">{tag}</span>
          ))}
        </div>
      )}
    </div>
  )
}
