import { useState } from 'react'
import {
  AlignCenter,
  AlignHorizontalJustifyCenter,
  AlignVerticalJustifyCenter,
  Copy,
  Layers,
  ListPlus,
  Move,
  Palette,
  Play,
  Plus,
  Trash2,
  Type,
} from 'lucide-react'
import type { Background, Slide, TitleDesign, TitleLine } from '../../shared/types'
import { uid } from '../../shared/utils'
import { useApp } from '../context/AppContext'
import { TitleBackground, TitleDesignView, titleLineBox } from './TitleDesignView'
import { TitleCanvas } from './TitleCanvas'
import { Btn, cx, Field, inputClass } from './ui'

interface Props {
  onSend: (slide: Slide) => void
  onAdd: (title: string, slides: Slide[], sourceId?: string, backgroundId?: string) => void
}

const FONTS = [
  { value: 'Inter, system-ui, sans-serif', label: 'Inter (moderna)' },
  { value: 'Georgia, serif', label: 'Georgia (clásica)' },
  { value: "'Times New Roman', serif", label: 'Times New Roman' },
  { value: 'Arial, sans-serif', label: 'Arial' },
  { value: "'Trebuchet MS', sans-serif", label: 'Trebuchet' },
  { value: "'Courier New', monospace", label: 'Courier' },
]

const PALETTE = ['#FFFFFF', '#F8FAFC', '#E2E8F0', '#5EEAD4', '#67E8F9', '#FDE68A', '#FCA5A5', '#C4B5FD', '#0F172A']

function makeLine(text: string, overrides: Partial<TitleLine> = {}): TitleLine {
  return {
    id: uid('tl-'),
    text,
    fontSize: 3,
    fontFamily: 'Inter, system-ui, sans-serif',
    color: '#FFFFFF',
    bold: false,
    italic: false,
    uppercase: false,
    letterSpacing: 0.02,
    ...overrides,
  }
}

function makeDesign(backgroundId: string | null): TitleDesign {
  return {
    id: uid('title-'),
    name: 'Nuevo título',
    backgroundId,
    align: 'center',
    valign: 'center',
    padding: 8,
    scrim: 0.3,
    logoEnabled: false,
    canvas: true,
    logoX: 50,
    logoY: 4,
    logoSize: 9,
    updatedAt: Date.now(),
    lines: [
      makeLine('TÍTULO DEL SERVICIO', {
        fontSize: 6.6,
        bold: true,
        uppercase: true,
        letterSpacing: 0.09,
        x: 8,
        y: 24,
        width: 84,
      }),
      makeLine('Subtítulo o versículo del tema', {
        fontSize: 3,
        fontFamily: 'Georgia, serif',
        italic: true,
        color: '#E2E8F0',
        x: 12,
        y: 45,
        width: 76,
      }),
      makeLine('Domingo · 10:00 AM', {
        fontSize: 2.2,
        color: '#5EEAD4',
        bold: true,
        uppercase: true,
        letterSpacing: 0.2,
        x: 12,
        y: 57,
        width: 76,
      }),
    ],
  }
}

function designToSlide(design: TitleDesign): Slide {
  return {
    id: uid('s-'),
    kind: 'title',
    title: design.name,
    caption: design.name,
    lines: design.lines.map((line) => line.text).filter((text) => text.trim().length > 0),
    backgroundId: design.backgroundId ?? undefined,
    titleDesign: {
      ...design,
      lines: design.lines.map((line) => ({ ...line })),
    },
  }
}

/** Creador de títulos: afiches del tema del servicio con lienzo libre. */
export function TitlesTab({ onSend, onAdd }: Props) {
  const { data, setData } = useApp()
  const [selectedId, setSelectedId] = useState<string | null>(data.titleDesigns[0]?.id ?? null)
  const [selected, setSelected] = useState<string | null>(null)

  const design = data.titleDesigns.find((item) => item.id === selectedId) ?? data.titleDesigns[0] ?? null
  const background: Background | null =
    data.backgrounds.find((bg) => bg.id === design?.backgroundId) ?? null

  const patchDesign = (patch: Partial<TitleDesign>) => {
    if (!design) return
    setData((d) => ({
      ...d,
      titleDesigns: d.titleDesigns.map((item) =>
        item.id === design.id ? { ...item, ...patch, updatedAt: Date.now() } : item,
      ),
    }))
  }

  const patchLine = (lineId: string, patch: Partial<TitleLine>) => {
    if (!design) return
    patchDesign({ lines: design.lines.map((line) => (line.id === lineId ? { ...line, ...patch } : line)) })
  }

  const createDesign = () => {
    const next = makeDesign(data.backgrounds[0]?.id ?? null)
    setData((d) => ({ ...d, titleDesigns: [next, ...d.titleDesigns] }))
    setSelectedId(next.id)
    setSelected(null)
  }

  const duplicateDesign = () => {
    if (!design) return
    const next: TitleDesign = {
      ...design,
      id: uid('title-'),
      name: `${design.name} (copia)`,
      updatedAt: Date.now(),
      lines: design.lines.map((line) => ({ ...line, id: uid('tl-') })),
    }
    setData((d) => ({ ...d, titleDesigns: [next, ...d.titleDesigns] }))
    setSelectedId(next.id)
    setSelected(null)
  }

  const removeDesign = () => {
    if (!design) return
    if (!window.confirm(`¿Eliminar el diseño “${design.name}”?`)) return
    const remaining = data.titleDesigns.filter((item) => item.id !== design.id)
    setData((d) => ({ ...d, titleDesigns: remaining }))
    setSelectedId(remaining[0]?.id ?? null)
    setSelected(null)
  }

  const addLine = () => {
    if (!design) return
    const index = design.lines.length
    const next = makeLine('Nueva línea', {
      x: 20,
      y: Math.min(80, 30 + index * 12),
      width: 60,
    })
    patchDesign({ lines: [...design.lines, next] })
    setSelected(next.id)
  }

  const removeLine = (lineId: string) => {
    if (!design || design.lines.length <= 1) return
    patchDesign({ lines: design.lines.filter((line) => line.id !== lineId) })
  }

  const moveLineOrder = (lineId: string, direction: -1 | 1) => {
    if (!design) return
    const index = design.lines.findIndex((line) => line.id === lineId)
    const target = index + direction
    if (index < 0 || target < 0 || target >= design.lines.length) return
    const lines = [...design.lines]
    ;[lines[index], lines[target]] = [lines[target], lines[index]]
    patchDesign({ lines })
  }

  /** Convierte un diseño de columna automática en lienzo libre. */
  const enableCanvas = () => {
    if (!design) return
    const total = design.lines.length
    patchDesign({
      canvas: true,
      logoX: design.logoX ?? 50,
      logoY: design.logoY ?? 4,
      logoSize: design.logoSize ?? 9,
      lines: design.lines.map((line, index) => {
        const box = titleLineBox(design, line, index, total)
        return { ...line, x: box.x, y: box.y, width: box.width }
      }),
    })
  }

  const project = () => {
    if (!design) return
    onSend(designToSlide(design))
  }

  const addToService = () => {
    if (!design) return
    onAdd(design.name, [designToSlide(design)], undefined, design.backgroundId ?? undefined)
  }

  const selectedLine = design?.lines.find((line) => line.id === selected) ?? null

  /** Alinea (o distribuye) la selección; sin selección, todo el afiche. */
  const alignInCanvas = (h: 'left' | 'center' | 'right', v: 'top' | 'middle' | 'bottom') => {
    if (!design) return
    const targets = selectedLine ? [selectedLine] : design.lines
    const count = targets.length
    const step = Math.min(14, 72 / Math.max(1, count - 1))
    const startY =
      v === 'top' ? 6 : v === 'bottom' ? Math.max(6, 88 - step * (count - 1)) : Math.max(6, 45 - (step * (count - 1)) / 2)

    const lines = design.lines.map((line) => {
      const index = targets.findIndex((target) => target.id === line.id)
      if (index < 0) return line
      const box = titleLineBox(design, line, design.lines.indexOf(line), design.lines.length)
      return {
        ...line,
        x: h === 'left' ? 4 : h === 'right' ? 96 - box.width : (100 - box.width) / 2,
        y: count === 1 && v === 'middle' ? 45 : startY + index * step,
      }
    })
    patchDesign({ lines })
  }

  const distributeColumn = () => {
    if (!design) return
    const count = design.lines.length
    const step = Math.min(16, 74 / Math.max(1, count - 1))
    const startY = Math.max(6, 50 - (step * (count - 1)) / 2)
    patchDesign({
      lines: design.lines.map((line, index) => {
        const box = titleLineBox(design, line, index, count)
        return { ...line, x: (100 - box.width) / 2, y: startY + index * step }
      }),
    })
  }

  const centerAll = () => {
    if (!design) return
    patchDesign({
      lines: design.lines.map((line, index) => {
        const box = titleLineBox(design, line, index, design.lines.length)
        return { ...line, x: (100 - box.width) / 2 }
      }),
    })
  }

  return (
    <div className="grid h-full min-h-0 grid-cols-1 gap-2 p-2 lg:grid-cols-[220px_minmax(0,1fr)]">
      {/* Lista de diseños */}
      <aside className="flex min-h-0 flex-col gap-2">
        <Btn variant="primary" className="h-9 shrink-0" onClick={createDesign}>
          <Plus size={14} /> Nuevo título
        </Btn>
        <div className="min-h-0 flex-1 space-y-1.5 overflow-auto pr-0.5">
          {data.titleDesigns.map((item) => (
            <button
              key={item.id}
              type="button"
              onClick={() => {
                setSelectedId(item.id)
                setSelected(null)
              }}
              className={cx(
                'w-full rounded-lg border px-2.5 py-2 text-left transition-colors',
                item.id === design?.id
                  ? 'border-accent-500 bg-accent-500/10 text-white'
                  : 'border-cab-700 bg-cab-900 text-slate-300 hover:border-cab-600 hover:text-white',
              )}
            >
              <div className="flex items-center gap-1.5">
                <Type size={12} className="shrink-0 text-accent-400" />
                <span className="truncate text-[11px] font-bold">{item.name}</span>
              </div>
              <div className="mt-0.5 flex items-center gap-1 truncate text-[11px] text-slate-400">
                {item.canvas && <Move size={9} className="shrink-0 text-accent-400" />}
                {item.lines.length} elemento(s)
              </div>
            </button>
          ))}
          {!data.titleDesigns.length && (
            <div className="rounded-lg border border-dashed border-cab-700 p-3 text-center text-[11px] text-slate-400">
              Crea tu primer título para el tema del servicio.
            </div>
          )}
        </div>
      </aside>

      {/* Editor */}
      {design ? (
        <section className="flex min-h-0 flex-col gap-2 overflow-auto">
          <div className="flex flex-wrap items-center gap-1.5 rounded-lg border border-cab-700 bg-cab-900 p-2">
            <input
              className="min-w-[160px] flex-1 rounded bg-cab-950/80 px-2 py-1.5 text-xs font-bold text-slate-100 outline-none ring-1 ring-white/10 focus:ring-accent-500"
              value={design.name}
              onChange={(e) => patchDesign({ name: e.target.value })}
              placeholder="Nombre del tema"
            />
            <Btn
              className="h-8 px-2 text-[11px]"
              active={Boolean(design.canvas)}
              title="Editar arrastrando elementos en el lienzo"
              onClick={() => (design.canvas ? patchDesign({ canvas: false }) : enableCanvas())}
            >
              <Move size={12} /> Lienzo libre
            </Btn>
            <Btn className="h-8 px-2" title="Proyectar ahora" onClick={project}>
              <Play size={13} /> Proyectar
            </Btn>
            <Btn className="h-8 px-2" title="Añadir al show" onClick={addToService}>
              <ListPlus size={13} /> Al show
            </Btn>
            <Btn className="h-8 px-2" title="Duplicar" onClick={duplicateDesign}>
              <Copy size={13} />
            </Btn>
            <Btn className="h-8 px-2" variant="danger" title="Eliminar" onClick={removeDesign}>
              <Trash2 size={13} />
            </Btn>
          </div>

          <div className="grid gap-2 xl:grid-cols-[minmax(0,1fr)_340px]">
            {/* Lienzo / vista previa */}
            <div className="min-w-0 space-y-2">
              {design.canvas ? (
                <TitleCanvas
                  design={design}
                  background={background}
                  logoUrl={data.logoPath}
                  selected={selected}
                  onSelect={setSelected}
                  onPatchLine={patchLine}
                  onPatchDesign={patchDesign}
                  onAddLine={addLine}
                  onRemoveLine={removeLine}
                />
              ) : (
                <>
                  <div className="relative aspect-video overflow-hidden rounded-xl border border-cab-700 bg-black shadow-2xl">
                    <TitleBackground background={background} />
                    <TitleDesignView design={design} logoUrl={data.logoPath} />
                  </div>
                  <Btn className="h-8 px-2 text-[11px]" onClick={enableCanvas}>
                    <Move size={12} /> Convertir en lienzo libre
                  </Btn>
                </>
              )}
              <div className="rounded-lg border border-cab-700 bg-cab-900/70 p-2 text-[11px] leading-relaxed text-slate-400">
                Arrastra los textos y el logo para colocarlos donde quieras, ajusta el ancho con el tirador y haz doble
                clic para escribir directamente. El afiche se proyecta a pantalla completa y puede usarse en el show o
                al terminar la cuenta regresiva.
              </div>
            </div>

            {/* Controles */}
            <div className="space-y-2">
              <div className="grid grid-cols-2 gap-2 rounded-lg border border-cab-700 bg-cab-900/70 p-2">
                <Field label="Fondo / tema">
                  <select
                    className={inputClass}
                    value={design.backgroundId ?? ''}
                    onChange={(e) => patchDesign({ backgroundId: e.target.value || null })}
                  >
                    <option value="">Fondo actual de la salida</option>
                    {data.backgrounds.map((bg) => (
                      <option key={bg.id} value={bg.id}>{bg.name}</option>
                    ))}
                  </select>
                </Field>
                <Field label={`Oscurecer fondo: ${Math.round(design.scrim * 100)}%`}>
                  <input
                    type="range"
                    min={0}
                    max={0.85}
                    step={0.05}
                    value={design.scrim}
                    onChange={(e) => patchDesign({ scrim: Number(e.target.value) })}
                    className="mt-2"
                  />
                </Field>
                <Field label="Alineación del texto">
                  <div className="grid grid-cols-3 gap-1">
                    {(['left', 'center', 'right'] as const).map((align) => (
                      <Btn
                        key={align}
                        className="px-1 py-1 text-[11px]"
                        active={design.align === align}
                        onClick={() => patchDesign({ align })}
                      >
                        {align === 'left' ? 'Izq.' : align === 'center' ? 'Centro' : 'Der.'}
                      </Btn>
                    ))}
                  </div>
                </Field>
                <Field label="Logo de la iglesia">
                  <label className="mt-1 flex cursor-pointer items-center gap-2 text-[11px] font-normal normal-case tracking-normal text-slate-300">
                    <input
                      type="checkbox"
                      className="accent-accent-500"
                      checked={design.logoEnabled}
                      disabled={!data.logoPath}
                      onChange={(e) => patchDesign({ logoEnabled: e.target.checked })}
                    />
                    {data.logoPath ? 'Mostrar logo' : 'Elige un logo en Fondos'}
                  </label>
                </Field>
                {design.canvas && design.logoEnabled && data.logoPath && (
                  <Field label={`Tamaño del logo: ${Math.round(design.logoSize ?? 9)}`}>
                    <input
                      type="range"
                      min={2}
                      max={30}
                      step={0.5}
                      value={design.logoSize ?? 9}
                      onChange={(e) => patchDesign({ logoSize: Number(e.target.value) })}
                      className="mt-2"
                    />
                  </Field>
                )}
              </div>

              {design.canvas ? (
                <div className="rounded-lg border border-cab-700 bg-cab-900/70 p-2">
                  <div className="mb-1.5 flex items-center gap-1.5">
                    <AlignCenter size={12} className="text-accent-400" />
                    <span className="text-[11px] font-bold uppercase tracking-wide text-slate-400">
                      Alinear en el lienzo
                    </span>
                    <span className="ml-auto text-[11px] text-slate-400">
                      {selectedLine ? 'selección' : 'todo el afiche'}
                    </span>
                  </div>
                  <div className="grid grid-cols-3 gap-1">
                    {(['top', 'middle', 'bottom'] as const).map((v) =>
                      (['left', 'center', 'right'] as const).map((h) => (
                        <button
                          key={`${h}-${v}`}
                          type="button"
                          title={`Alinear ${h} · ${v}`}
                          onClick={() => alignInCanvas(h, v)}
                          className="flex h-7 items-center justify-center rounded border border-cab-700 bg-cab-950 text-slate-400 transition hover:border-accent-500 hover:text-accent-200"
                        >
                          <span
                            className="flex h-3.5 w-5 items-center rounded-[2px] border border-current/40 px-[2px]"
                            style={{
                              justifyContent: h === 'left' ? 'flex-start' : h === 'right' ? 'flex-end' : 'center',
                            }}
                          >
                            <span
                              className={cx(
                                'h-1.5 w-1.5 rounded-full bg-current',
                                v === 'top' && 'self-start',
                                v === 'bottom' && 'self-end',
                              )}
                            />
                          </span>
                        </button>
                      )),
                    )}
                  </div>
                  <div className="mt-1.5 grid grid-cols-2 gap-1">
                    <Btn className="h-7 px-1 text-[11px]" onClick={distributeColumn} title="Distribuir en columna centrada">
                      <AlignVerticalJustifyCenter size={11} /> Columna
                    </Btn>
                    <Btn className="h-7 px-1 text-[11px]" onClick={centerAll} title="Centrar todos los textos">
                      <AlignHorizontalJustifyCenter size={11} /> Centrar todo
                    </Btn>
                  </div>
                </div>
              ) : (
                <div className="grid grid-cols-2 gap-2 rounded-lg border border-cab-700 bg-cab-900/70 p-2">
                  <Field label="Posición vertical">
                    <div className="grid grid-cols-3 gap-1">
                      {(['top', 'center', 'bottom'] as const).map((valign) => (
                        <Btn
                          key={valign}
                          className="px-1 py-1 text-[11px]"
                          active={design.valign === valign}
                          onClick={() => patchDesign({ valign })}
                        >
                          {valign === 'top' ? 'Arriba' : valign === 'center' ? 'Centro' : 'Abajo'}
                        </Btn>
                      ))}
                    </div>
                  </Field>
                  <Field label={`Márgenes: ${design.padding}`}>
                    <input
                      type="range"
                      min={3}
                      max={14}
                      step={0.5}
                      value={design.padding}
                      onChange={(e) => patchDesign({ padding: Number(e.target.value) })}
                      className="mt-2"
                    />
                  </Field>
                </div>
              )}

              <div className="flex items-center gap-1.5">
                <Palette size={13} className="text-accent-400" />
                <span className="text-[11px] font-bold uppercase tracking-wide text-slate-400">Elementos</span>
                <Btn className="ml-auto h-7 px-2 text-[11px]" onClick={addLine}>
                  <Plus size={12} /> Añadir texto
                </Btn>
              </div>

              <div className="space-y-1.5">
                {design.lines.map((line, index) => (
                  <div
                    key={line.id}
                    onClick={() => setSelected(line.id)}
                    className={cx(
                      'cursor-pointer rounded-lg border bg-cab-950/60 p-2 transition-colors',
                      selected === line.id ? 'border-accent-500/70 ring-1 ring-accent-500/30' : 'border-cab-700',
                    )}
                  >
                    <div className="mb-1.5 flex items-center gap-1">
                      <span className="w-3 text-[11px] font-bold text-slate-400">{index + 1}</span>
                      <input
                        className="min-w-0 flex-1 rounded bg-cab-900 px-2 py-1 text-xs text-slate-100 outline-none ring-1 ring-white/10 focus:ring-accent-500"
                        value={line.text}
                        onChange={(e) => patchLine(line.id, { text: e.target.value })}
                        onFocus={() => setSelected(line.id)}
                        placeholder="Texto de la línea"
                      />
                      <Btn
                        className="h-7 w-6 p-0"
                        title="Subir capa"
                        disabled={index === 0}
                        onClick={(e) => {
                          e.stopPropagation()
                          moveLineOrder(line.id, -1)
                        }}
                      >
                        <Layers size={11} className="rotate-180" />
                      </Btn>
                      <Btn
                        className="h-7 w-6 p-0"
                        title="Bajar capa"
                        disabled={index === design.lines.length - 1}
                        onClick={(e) => {
                          e.stopPropagation()
                          moveLineOrder(line.id, 1)
                        }}
                      >
                        <Layers size={11} />
                      </Btn>
                      <Btn
                        className="h-7 w-7 p-0"
                        variant="danger"
                        disabled={design.lines.length <= 1}
                        title="Quitar línea"
                        onClick={(e) => {
                          e.stopPropagation()
                          removeLine(line.id)
                        }}
                      >
                        <Trash2 size={12} />
                      </Btn>
                    </div>

                    <div className="grid grid-cols-2 gap-1.5">
                      <Field label="Tamaño">
                        <input
                          type="number"
                          min={1}
                          max={18}
                          step={0.2}
                          className={inputClass}
                          value={line.fontSize}
                          onChange={(e) =>
                            patchLine(line.id, {
                              fontSize: Math.max(1, Math.min(18, Number(e.target.value) || 1)),
                            })
                          }
                        />
                      </Field>
                      <Field label="Fuente">
                        <select
                          className={inputClass}
                          value={line.fontFamily}
                          onChange={(e) => patchLine(line.id, { fontFamily: e.target.value })}
                        >
                          {FONTS.map((font) => (
                            <option key={font.value} value={font.value}>{font.label}</option>
                          ))}
                        </select>
                      </Field>
                      <Field label="Color">
                        <input
                          type="color"
                          className="h-8 w-full cursor-pointer rounded bg-cab-950 ring-1 ring-white/10"
                          value={line.color}
                          onChange={(e) => patchLine(line.id, { color: e.target.value })}
                        />
                      </Field>
                      <Field label={`Espaciado: ${line.letterSpacing.toFixed(2)}`}>
                        <input
                          type="range"
                          min={0}
                          max={0.4}
                          step={0.01}
                          value={line.letterSpacing}
                          onChange={(e) => patchLine(line.id, { letterSpacing: Number(e.target.value) })}
                          className="mt-2"
                        />
                      </Field>
                    </div>

                    <div className="mt-1.5 flex flex-wrap items-center gap-1">
                      <Btn
                        className="h-7 px-2 text-[11px] font-black"
                        active={line.bold}
                        onClick={() => patchLine(line.id, { bold: !line.bold })}
                      >
                        B
                      </Btn>
                      <Btn
                        className="h-7 px-2 text-[11px] italic"
                        active={line.italic}
                        onClick={() => patchLine(line.id, { italic: !line.italic })}
                      >
                        I
                      </Btn>
                      <Btn
                        className="h-7 px-2 text-[11px]"
                        active={line.uppercase}
                        onClick={() => patchLine(line.id, { uppercase: !line.uppercase })}
                      >
                        AA
                      </Btn>
                      <div className="ml-auto flex flex-wrap gap-1">                        {PALETTE.map((color) => (
                          <button
                            key={color}
                            type="button"
                            title={color}
                            onClick={() => patchLine(line.id, { color })}
                            className={cx(
                              'h-5 w-5 rounded-full border transition-transform',
                              line.color.toLowerCase() === color.toLowerCase()
                                ? 'border-white ring-1 ring-accent-400'
                                : 'border-white/20',
                            )}
                            style={{ background: color }}
                          />
                        ))}
                      </div>
                    </div>
                  </div>
                ))}
              </div>
            </div>
          </div>
        </section>
      ) : (
        <section className="flex items-center justify-center rounded-xl border border-dashed border-cab-700 text-center text-[11px] text-slate-400">
          <div>
            <Type size={22} className="mx-auto mb-2 text-slate-500" />
            Crea un título para el tema de tu culto.
            <div className="mt-2">
              <Btn variant="primary" onClick={createDesign}><Plus size={13} /> Nuevo título</Btn>
            </div>
          </div>
        </section>
      )}
    </div>
  )
}
