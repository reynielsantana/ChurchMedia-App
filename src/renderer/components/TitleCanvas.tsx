import { useEffect, useRef, useState } from 'react'
import type { CSSProperties, PointerEvent as ReactPointerEvent } from 'react'
import { Move, Plus, RotateCcw, Trash2, Type } from 'lucide-react'
import type { Background, TitleDesign, TitleLine } from '../../shared/types'
import { mediaSrc } from '../media'
import { Btn, cx } from './ui'
import { TitleBackground, titleLineBox, titleLineStyle, titleLogoBox } from './TitleDesignView'

interface Props {
  design: TitleDesign
  background: Background | null
  logoUrl: string | null
  selected: string | null
  onSelect: (id: string | null) => void
  onPatchLine: (lineId: string, patch: Partial<TitleLine>) => void
  onPatchDesign: (patch: Partial<TitleDesign>) => void
  onAddLine: () => void
  onRemoveLine: (lineId: string) => void
}

interface DragState {
  kind: 'move' | 'resize'
  target: string
  startX: number
  startY: number
  originX: number
  originY: number
  originWidth: number
  rect: DOMRect
}

const clamp = (value: number, min: number, max: number) => Math.min(max, Math.max(min, value))

/** Editor de afiches tipo lienzo: arrastrar, redimensionar y editar en el sitio. */
export function TitleCanvas({
  design,
  background,
  logoUrl,
  selected,
  onSelect,
  onPatchLine,
  onPatchDesign,
  onAddLine,
  onRemoveLine,
}: Props) {
  const canvasRef = useRef<HTMLDivElement>(null)
  const dragRef = useRef<DragState | null>(null)
  const [guides, setGuides] = useState<{ x: number | null; y: number | null }>({ x: null, y: null })
  const [editing, setEditing] = useState<string | null>(null)
  const [dragging, setDragging] = useState(false)

  useEffect(() => {
    if (!editing) return
    if (!design.lines.some((line) => line.id === editing)) setEditing(null)
  }, [design.lines, editing])

  const lines = design.lines
  const logo = titleLogoBox(design)
  const showLogo = design.logoEnabled && Boolean(logoUrl)
  const selectedIndex = selected ? lines.findIndex((line) => line.id === selected) : -1
  const selectedBox = selectedIndex >= 0 ? titleLineBox(design, lines[selectedIndex], selectedIndex, lines.length) : null

  const beginDrag = (event: ReactPointerEvent, state: Omit<DragState, 'startX' | 'startY' | 'rect'>) => {
    const rect = canvasRef.current?.getBoundingClientRect()
    if (!rect) return
    event.stopPropagation()
    canvasRef.current?.focus({ preventScroll: true })
    try {
      ;(event.currentTarget as HTMLElement).setPointerCapture(event.pointerId)
    } catch {
      // Punteros sintéticos (pruebas) pueden no ser capturables.
    }
    dragRef.current = { ...state, startX: event.clientX, startY: event.clientY, rect }
    setDragging(true)
  }

  const moveLine = (event: ReactPointerEvent, line: TitleLine, index: number) => {
    const drag = dragRef.current
    if (!drag || drag.target !== line.id) return
    const box = titleLineBox(design, line, index, lines.length)
    const dx = ((event.clientX - drag.startX) / drag.rect.width) * 100
    const dy = ((event.clientY - drag.startY) / drag.rect.height) * 100
    let x = clamp(drag.originX + dx, 0, 100 - box.width)
    let y = clamp(drag.originY + dy, 0, 92)

    let guideX: number | null = null
    let guideY: number | null = null

    // Imán al centro horizontal y a los márgenes verticales del lienzo.
    const center = 50 - box.width / 2
    if (Math.abs(x - center) < 1.4) {
      x = center
      guideX = 50
    }
    if (Math.abs(y - 4) < 1.4) {
      y = 4
      guideY = 4
    } else if (Math.abs(y - 88) < 1.4) {
      y = 88
      guideY = 88
    }

    setGuides({ x: guideX, y: guideY })
    onPatchLine(line.id, { x, y })
  }

  const resizeLine = (event: ReactPointerEvent, line: TitleLine, index: number) => {
    const drag = dragRef.current
    if (!drag || drag.target !== line.id) return
    const box = titleLineBox(design, line, index, lines.length)
    const dx = ((event.clientX - drag.startX) / drag.rect.width) * 100
    onPatchLine(line.id, { width: clamp(drag.originWidth + dx, 12, 100 - box.x) })
  }

  const moveLogo = (event: ReactPointerEvent) => {
    const drag = dragRef.current
    if (!drag || drag.target !== 'logo') return
    const dx = ((event.clientX - drag.startX) / drag.rect.width) * 100
    const dy = ((event.clientY - drag.startY) / drag.rect.height) * 100
    const x = clamp(drag.originX + dx, 0, 100)
    const y = clamp(drag.originY + dy, 0, 92)
    onPatchDesign({ logoX: x, logoY: y })
  }

  const resizeLogo = (event: ReactPointerEvent) => {
    const drag = dragRef.current
    if (!drag || drag.target !== 'logo') return
    const dy = ((event.clientY - drag.startY) / drag.rect.height) * 100
    const next = clamp(drag.originWidth + dy * 0.9, 3, 40)
    onPatchDesign({ logoSize: next })
  }

  const endDrag = () => {
    dragRef.current = null
    setDragging(false)
    setGuides({ x: null, y: null })
  }

  const onKeyDown = (event: React.KeyboardEvent) => {
    if (!selected || editing) return
    const step = event.shiftKey ? 2 : 0.5
    const directions: Record<string, [number, number]> = {
      ArrowLeft: [-step, 0],
      ArrowRight: [step, 0],
      ArrowUp: [0, -step],
      ArrowDown: [0, step],
    }
    const delta = directions[event.key]
    if (!delta) {
      if (event.key === 'Escape') onSelect(null)
      return
    }
    event.preventDefault()
    event.stopPropagation()
    if (selected === 'logo') {
      onPatchDesign({
        logoX: clamp(logo.x + delta[0], 0, 100),
        logoY: clamp(logo.y + delta[1], 0, 92),
      })
      return
    }
    const index = design.lines.findIndex((line) => line.id === selected)
    const line = design.lines[index]
    if (!line) return
    const box = titleLineBox(design, line, index, lines.length)
    onPatchLine(line.id, {
      x: clamp(box.x + delta[0], 0, 100 - box.width),
      y: clamp(box.y + delta[1], 0, 92),
    })
  }

  return (
    <div className="space-y-1.5">
      <div className="flex flex-wrap items-center gap-1.5">
        <Btn className="h-7 px-2 text-[10px]" onClick={onAddLine}>
          <Plus size={11} /> Añadir texto
        </Btn>
        {selected && selected !== 'logo' && (
          <Btn
            className="h-7 px-2 text-[10px]"
            variant="danger"
            disabled={design.lines.length <= 1}
            onClick={() => {
              onRemoveLine(selected)
              onSelect(null)
            }}
          >
            <Trash2 size={11} /> Quitar
          </Btn>
        )}
        {selected && (
          <Btn
            className="h-7 px-2 text-[10px]"
            onClick={() => {
              if (selected === 'logo') {
                onPatchDesign({ logoX: 50, logoY: 4 })
              } else {
                const index = design.lines.findIndex((line) => line.id === selected)
                const line = design.lines[index]
                if (line) {
                  onPatchLine(line.id, {
                    x: (100 - titleLineBox(design, line, index, lines.length).width) / 2,
                  })
                }
              }
            }}
          >
            <RotateCcw size={11} /> Centrar
          </Btn>
        )}
        <span className="ml-auto flex items-center gap-1 text-[9px] text-slate-500">
          <Move size={10} /> Arrastra · doble clic para escribir · flechas para ajustar
        </span>
      </div>

      <div
        ref={canvasRef}
        tabIndex={0}
        data-title-canvas
        data-title-selected={selected ?? ''}
        data-title-editing={editing ?? ''}
        onKeyDown={onKeyDown}
        onPointerMove={(event) => {
          const drag = dragRef.current
          if (!drag) return
          if (drag.kind === 'resize') {
            if (drag.target === 'logo') resizeLogo(event)
            else {
              const index = design.lines.findIndex((line) => line.id === drag.target)
              const line = design.lines[index]
              if (line) resizeLine(event, line, index)
            }
            return
          }
          if (drag.target === 'logo') {
            moveLogo(event)
            return
          }
          const index = design.lines.findIndex((line) => line.id === drag.target)
          const line = design.lines[index]
          if (line) moveLine(event, line, index)
        }}
        onPointerUp={endDrag}
        onPointerCancel={endDrag}
        onPointerDown={(event) => {
          if (event.target === event.currentTarget) {
            onSelect(null)
            setEditing(null)
          }
          canvasRef.current?.focus()
        }}
        className={cx(
          'relative aspect-video overflow-hidden rounded-xl border bg-black shadow-2xl outline-none transition-colors',
          dragging ? 'border-accent-500' : 'border-cab-700 focus:border-accent-600',
        )}
      >
        <TitleBackground background={background} />

        <div className="absolute inset-0 [container-type:inline-size]">
          {design.scrim > 0 && (
            <div className="absolute inset-0 bg-black" style={{ opacity: Math.min(0.9, design.scrim) }} />
          )}

          {showLogo && (
            <div
              style={{ left: `${logo.x}%`, top: `${logo.y}%`, maxHeight: `${logo.size}cqw` }}
              data-title-element="logo"
              className={cx(
                'absolute -translate-x-1/2 cursor-move touch-none',
                selected === 'logo' && 'ring-1 ring-accent-400 ring-offset-2 ring-offset-transparent',
              )}
              onPointerDown={(event) => {
                onSelect('logo')
                beginDrag(event, { kind: 'move', target: 'logo', originX: logo.x, originY: logo.y, originWidth: logo.size })
              }}
            >
              <img
                src={mediaSrc(logoUrl)}
                alt="Logo"
                draggable={false}
                className="pointer-events-none max-w-[70%] object-contain drop-shadow-[0_0.3cqw_0.8cqw_rgba(0,0,0,0.6)]"
                style={{ maxHeight: `${logo.size}cqw` }}
              />
              {selected === 'logo' && (
                <span
                  onPointerDown={(event) => {
                    event.stopPropagation()
                    beginDrag(event, {
                      kind: 'resize',
                      target: 'logo',
                      originX: logo.x,
                      originY: logo.y,
                      originWidth: logo.size,
                    })
                  }}
                  className="absolute -bottom-1.5 -right-1.5 h-3.5 w-3.5 cursor-ns-resize rounded-sm border border-cab-950 bg-accent-400"
                />
              )}
            </div>
          )}

          {lines.map((line, index) => {
            const box = titleLineBox(design, line, index, lines.length)
            const isSelected = selected === line.id
            const isEditing = editing === line.id
            const style: CSSProperties = {
              position: 'absolute',
              left: `${box.x}%`,
              top: `${box.y}%`,
              width: `${box.width}%`,
            }
            return (
              <div
                key={line.id}
                style={style}
                data-title-element={line.id}
                onPointerDown={(event) => {
                  if (isEditing) return
                  onSelect(line.id)
                  beginDrag(event, {
                    kind: 'move',
                    target: line.id,
                    originX: box.x,
                    originY: box.y,
                    originWidth: box.width,
                  })
                }}
                onDoubleClick={(event) => {
                  event.stopPropagation()
                  setEditing(line.id)
                }}
                className={cx(
                  'group cursor-move touch-none rounded-sm',
                  isSelected && 'ring-1 ring-accent-400/80',
                  isEditing && 'ring-2 ring-accent-400',
                )}
              >
                {isEditing ? (
                  <EditableLine
                    line={line}
                    align={design.align}
                    onInput={(text) => onPatchLine(line.id, { text })}
                    onDone={() => setEditing(null)}
                  />
                ) : (
                  <div
                    style={titleLineStyle(line, design.align)}
                    className={cx(!line.text.trim() && 'opacity-50')}
                  >
                    {line.text || 'Escribe aquí'}
                  </div>
                )}
                {isSelected && !isEditing && (
                  <span
                    onPointerDown={(event) => {
                      event.stopPropagation()
                      beginDrag(event, {
                        kind: 'resize',
                        target: line.id,
                        originX: box.x,
                        originY: box.y,
                        originWidth: box.width,
                      })
                    }}
                    data-title-handle
                    className="absolute -right-1 top-1/2 h-5 w-2 -translate-y-1/2 cursor-ew-resize rounded-full bg-accent-400"
                    title="Cambiar ancho"
                  />
                )}
              </div>
            )
          })}

          {guides.x !== null && (
            <div className="pointer-events-none absolute inset-y-0 w-px bg-accent-400/80" style={{ left: `${guides.x}%` }} />
          )}
          {guides.y !== null && (
            <div className="pointer-events-none absolute inset-x-0 h-px bg-accent-400/80" style={{ top: `${guides.y}%` }} />
          )}
        </div>
      </div>

      <div className="flex flex-wrap items-center gap-2 rounded-lg border border-cab-700 bg-cab-900/70 px-2 py-1.5 text-[10px] text-slate-500">
        <span className="flex items-center gap-1 font-semibold text-slate-400">
          <Type size={11} /> {lines.length} elemento{lines.length === 1 ? '' : 's'} en el lienzo
        </span>
        {selectedBox && selected !== 'logo' && (
          <span className="font-mono text-[9px] text-slate-500">
            x {Math.round(selectedBox.x)}% · y {Math.round(selectedBox.y)}% · ancho {Math.round(selectedBox.width)}%
          </span>
        )}
        <span className="ml-auto text-[9px]">
          Doble clic en el lienzo para escribir · Esc para deseleccionar
        </span>
      </div>
    </div>
  )
}

function EditableLine({
  line,
  align,
  onInput,
  onDone,
}: {
  line: TitleLine
  align: TitleDesign['align']
  onInput: (text: string) => void
  onDone: () => void
}) {
  const ref = useRef<HTMLDivElement>(null)

  useEffect(() => {
    const element = ref.current
    if (!element) return
    element.textContent = line.text
    element.focus()
    const range = document.createRange()
    range.selectNodeContents(element)
    const selection = window.getSelection()
    selection?.removeAllRanges()
    selection?.addRange(range)
    // Solo al entrar en edición.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  return (
    <div
      ref={ref}
      contentEditable
      suppressContentEditableWarning
      spellCheck={false}
      style={titleLineStyle(line, align)}
      className="cursor-text outline-none"
      onPointerDown={(event) => event.stopPropagation()}
      onInput={(event) => onInput(event.currentTarget.textContent ?? '')}
      onBlur={onDone}
      onKeyDown={(event) => {
        event.stopPropagation()
        if (event.key === 'Escape' || (event.key === 'Enter' && !event.shiftKey)) {
          event.preventDefault()
          onDone()
        }
      }}
    />
  )
}
