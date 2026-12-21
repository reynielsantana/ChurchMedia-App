import type { CSSProperties } from 'react'
import type { PptxShape, Slide } from '../../shared/types'
import { mediaSrc } from '../media'

interface Props {
  slide: Slide
}

/**
 * Reproduce una diapositiva de PowerPoint respetando posición, tamaño,
 * fuente, color y alineación de cada forma. Se dibuja en un SVG con `viewBox`
 * normalizado para que nunca se deforme y para no rasterizar medidas gigantes.
 */
export function PptxSlide({ slide }: Props) {
  const layout = slide.layout
  if (!layout) return null
  const urls = slide.mediaUrls?.length ? slide.mediaUrls : slide.mediaUrl ? [slide.mediaUrl] : []
  const { width, height } = layout
  // Se trabaja en un lienzo de 1000 unidades de ancho (proporcional al original).
  const scale = 1000 / Math.max(1, width)
  const canvasW = 1000
  const canvasH = height * scale

  const shapeStyle = (shape: PptxShape): CSSProperties => ({
    position: 'absolute',
    left: shape.x * canvasW,
    top: shape.y * canvasH,
    width: shape.w * canvasW,
    height: shape.h * canvasH,
    transform: shape.rotation ? `rotate(${shape.rotation}deg)` : undefined,
    transformOrigin: 'center center',
    boxSizing: 'border-box',
  })

  return (
    <div className="absolute inset-0 flex items-center justify-center bg-black">
      <svg
        viewBox={`0 0 ${canvasW} ${canvasH}`}
        preserveAspectRatio="xMidYMid meet"
        className="h-full w-full"
        style={{ display: 'block' }}
      >
        <foreignObject x={0} y={0} width={canvasW} height={canvasH}>
          <div
            // @ts-expect-error xmlns es válido en HTML dentro de foreignObject.
            xmlns="http://www.w3.org/1999/xhtml"
            style={{
              position: 'relative',
              width: canvasW,
              height: canvasH,
              overflow: 'hidden',
              background: layout.background ?? '#ffffff',
              fontFamily: 'Arial, Helvetica, sans-serif',
              lineHeight: 1.2,
            }}
          >
            {layout.shapes.map((shape, index) => {
              if (shape.kind === 'image') {
                const src = mediaSrc(urls[shape.imageIndex])
                if (!src) return null
                return (
                  <img
                    key={`img-${index}`}
                    src={src}
                    alt=""
                    draggable={false}
                    style={{ ...shapeStyle(shape), objectFit: 'cover', overflow: 'hidden' }}
                  />
                )
              }
              return (
                <div
                  key={`text-${index}`}
                  style={{
                    ...shapeStyle(shape),
                    background: shape.fill,
                    display: 'flex',
                    flexDirection: 'column',
                    justifyContent:
                      shape.valign === 'middle' ? 'center' : shape.valign === 'bottom' ? 'flex-end' : 'flex-start',
                  }}
                >
                  {shape.paragraphs.map((paragraph, pIndex) => (
                    <div
                      key={pIndex}
                      style={{
                        textAlign: paragraph.align,
                        whiteSpace: 'pre-wrap',
                        paddingLeft: paragraph.level ? `${paragraph.level * 1.4}em` : undefined,
                      }}
                    >
                      {paragraph.bullet && <span>• </span>}
                      {paragraph.runs.map((run, rIndex) => (
                        <span
                          key={rIndex}
                          style={{
                            fontWeight: run.bold ? 700 : undefined,
                            fontStyle: run.italic ? 'italic' : undefined,
                            textDecoration: run.underline ? 'underline' : undefined,
                            fontSize: Math.max(2, (run.sizePt ?? 24) * 12700 * scale),
                            color: run.color,
                            fontFamily: run.font ? `"${run.font}", Arial, Helvetica, sans-serif` : undefined,
                          }}
                        >
                          {run.text}
                        </span>
                      ))}
                    </div>
                  ))}
                </div>
              )
            })}
          </div>
        </foreignObject>
      </svg>
    </div>
  )
}
