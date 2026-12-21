import type { CSSProperties } from 'react'
import type { TitleAlign, TitleDesign, TitleLine } from '../../shared/types'
import { mediaSrc } from '../media'

interface Props {
  design: TitleDesign
  logoUrl?: string | null
}

const ANIMATED = ['aurora', 'rays', 'ocean', 'ember', 'galaxy', 'bokeh']

/** Estilo tipográfico de una línea del afiche (compartido por salida y editor). */
export function titleLineStyle(line: TitleLine, align: TitleAlign): CSSProperties {
  return {
    fontSize: `${line.fontSize}cqw`,
    fontFamily: line.fontFamily,
    color: line.color,
    fontWeight: line.bold ? 800 : 400,
    fontStyle: line.italic ? 'italic' : 'normal',
    textTransform: line.uppercase ? 'uppercase' : 'none',
    letterSpacing: `${line.letterSpacing}em`,
    lineHeight: 1.14,
    textAlign: align,
    textShadow: '0 0.28cqw 1cqw rgba(0,0,0,0.55)',
    whiteSpace: 'pre-wrap',
    wordBreak: 'break-word',
    width: '100%',
  }
}

/**
 * Caja de una línea en el lienzo (porcentajes 0-100). Si el diseño aún no
 * tiene posición guardada se calcula una columna centrada razonable.
 */
export function titleLineBox(
  design: TitleDesign,
  line: TitleLine,
  index: number,
  total: number,
): { x: number; y: number; width: number } {
  const width = clamp(line.width ?? 80, 10, 100)
  const x =
    line.x ??
    (design.align === 'right' ? 100 - width - 4 : design.align === 'center' ? (100 - width) / 2 : 4)
  const step = total > 4 ? 9 : total > 3 ? 11 : 14
  const y = line.y ?? Math.min(78, 22 + index * step)
  return { x: clamp(x, 0, 100 - 10), y: clamp(y, 0, 92), width }
}

export function titleLogoBox(design: TitleDesign): { x: number; y: number; size: number } {
  return {
    x: clamp(design.logoX ?? 50, 0, 100),
    y: clamp(design.logoY ?? 4, 0, 92),
    size: clamp(design.logoSize ?? 9, 2, 40),
  }
}

function clamp(value: number, min: number, max: number): number {
  return Math.min(max, Math.max(min, value))
}

/**
 * Dibuja un diseño del creador de títulos sobre el fondo actual de la salida.
 * Usa unidades cqw para que el afiche escale igual en la proyección y en la vista previa.
 */
export function TitleDesignView({ design, logoUrl }: Props) {
  const lines = design.lines.filter((line) => line.text.trim().length > 0)
  const showLogo = design.logoEnabled && Boolean(logoUrl)
  const logo = titleLogoBox(design)

  if (design.canvas) {
    return (
      <div className="absolute inset-0 overflow-hidden [container-type:inline-size]">
        {design.scrim > 0 && (
          <div className="absolute inset-0 bg-black" style={{ opacity: Math.min(0.9, Math.max(0, design.scrim)) }} />
        )}

        {showLogo && (
          <img
            src={mediaSrc(logoUrl)}
            alt="Logo"
            className="absolute max-w-[70%] -translate-x-1/2 object-contain drop-shadow-[0_0.3cqw_0.8cqw_rgba(0,0,0,0.6)]"
            style={{ left: `${logo.x}%`, top: `${logo.y}%`, maxHeight: `${logo.size}cqw` }}
          />
        )}

        {lines.map((line, index) => {
          const box = titleLineBox(design, line, index, lines.length)
          return (
            <div
              key={line.id}
              style={{ position: 'absolute', left: `${box.x}%`, top: `${box.y}%`, width: `${box.width}%` }}
            >
              <div style={titleLineStyle(line, design.align)}>{line.text}</div>
            </div>
          )
        })}
      </div>
    )
  }

  const extraTop = showLogo && design.valign === 'top' ? 11 : 0

  return (
    <div className="absolute inset-0 overflow-hidden [container-type:inline-size]">
      {design.scrim > 0 && (
        <div className="absolute inset-0 bg-black" style={{ opacity: Math.min(0.9, Math.max(0, design.scrim)) }} />
      )}

      {showLogo && (
        <img
          src={mediaSrc(logoUrl)}
          alt="Logo"
          className="absolute left-1/2 top-[4cqw] max-h-[9cqw] max-w-[26cqw] -translate-x-1/2 object-contain drop-shadow-[0_0.3cqw_0.8cqw_rgba(0,0,0,0.6)]"
        />
      )}

      <div
        className="absolute inset-0 flex flex-col"
        style={{
          padding: `${design.padding + extraTop}cqw ${design.padding}cqw ${design.padding}cqw`,
          justifyContent:
            design.valign === 'top' ? 'flex-start' : design.valign === 'bottom' ? 'flex-end' : 'center',
          gap: '1.4cqw',
        }}
      >
        {lines.map((line) => (
          <div key={line.id} style={titleLineStyle(line, design.align)}>
            {line.text}
          </div>
        ))}
      </div>
    </div>
  )
}

/** Fondo de un diseño de título (gradiente, animado, imagen o vídeo). */
export function TitleBackground({ background }: { background: { kind: string; value: string } | null }) {
  if (!background) return <div className="absolute inset-0 bg-black" />
  if (background.kind === 'gradient') {
    return <div className="absolute inset-0" style={{ background: background.value }} />
  }
  if (background.kind === 'animated') {
    const name = ANIMATED.includes(background.value) ? background.value : 'aurora'
    return <div className={`cps-animated-bg cps-bg-${name} absolute inset-0`} />
  }
  if (background.kind === 'image') {
    return <img src={mediaSrc(background.value)} alt="" className="absolute inset-0 h-full w-full object-cover" />
  }
  if (background.kind === 'video') {
    return (
      <video
        src={mediaSrc(background.value)}
        autoPlay
        loop
        muted
        playsInline
        className="absolute inset-0 h-full w-full object-cover"
      />
    )
  }
  return <div className="absolute inset-0 bg-black" />
}
