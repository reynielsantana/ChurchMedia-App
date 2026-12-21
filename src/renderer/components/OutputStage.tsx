import type { CSSProperties } from 'react'
import { Music2 } from 'lucide-react'
import type { LiveState, OverlayStyle } from '../../shared/types'
import { resolveSlideStyle } from '../../shared/themes'
import { useNow } from '../hooks/useNow'
import { mediaSrc } from '../media'
import { AnimatedLyricLines, lyricTransitionClass, lyricsAnimationFrom } from './LyricsAnimation'
import { PptxSlide } from './PptxSlide'
import { TimerBadge } from './TimerBadge'
import { TitleDesignView } from './TitleDesignView'
import { cx } from './ui'

interface Props {
  state: LiveState
  preview?: boolean
}

const ANIMATED_THEMES = ['aurora', 'rays', 'ocean', 'ember', 'galaxy', 'bokeh']

function animatedClass(value: string): string {
  return `cps-bg-${ANIMATED_THEMES.includes(value) ? value : 'aurora'}`
}

function overlayClasses(style: OverlayStyle): string {
  if (style === 'box') return 'rounded-[1.4cqw] bg-black/60 px-[3cqw] py-[2cqw] backdrop-blur-[0.3cqw]'
  if (style === 'outline') return ''
  return ''
}

function lineClasses(style: OverlayStyle): string {
  if (style === 'outline') {
    return 'text-white [-webkit-text-stroke:0.12cqw_#000] [paint-order:stroke_fill]'
  }
  return 'text-white [text-shadow:0_0.3cqw_1.1cqw_rgba(0,0,0,0.95)]'
}

function TextColumn({
  lines,
  caption,
  state,
  animation,
}: {
  lines: string[]
  caption: string
  state: LiveState
  animation: ReturnType<typeof lyricsAnimationFrom>
}) {
  // Ajuste automático: los versículos largos reducen el tamaño para caber completos.
  const totalChars = lines.reduce((sum, line) => sum + line.length, 0)
  const fitted = 85 / Math.sqrt(Math.max(80, totalChars))
  const size = Math.max(1.7, Math.min(state.fontSize, fitted))

  return (
    <div className={overlayClasses(state.overlayStyle)}>
      <AnimatedLyricLines
        lines={lines}
        caption={caption}
        animation={animation}
        className="flex flex-col items-center justify-center gap-[1.6cqw]"
        captionClassName="max-w-full truncate font-bold uppercase tracking-[0.28em] text-accent-400"
        captionStyle={{ fontSize: `${Math.min(state.fontSize * 0.38, size * 0.55)}cqw` }}
        lineClassName={`max-w-full whitespace-pre-wrap text-center font-bold leading-[1.3] ${lineClasses(state.overlayStyle)}`}
        lineStyle={{ fontSize: `${size}cqw` }}
      />
    </div>
  )
}

/**
 * Escenario de salida. Se usa TANTO en la ventana de proyección como en la vista
 * previa del operador, por lo que la vista previa es exactamente lo que se ve.
 */
export function OutputStage({ state, preview = false }: Props) {
  const bg = state.background
  const slide = state.slide
  const now = useNow(250, state.timer.visible)
  const mediaUrl = mediaSrc(slide?.mediaUrl)
  const style = resolveSlideStyle(state, slide)
  const { fontSize, overlayStyle, fontFamily } = style
  const stageStyle: CSSProperties = bg?.kind === 'gradient' ? { background: bg.value } : {}
  const hasMediaContent = Boolean(slide && mediaUrl && ['image', 'video', 'audio', 'presentation'].includes(slide.kind))
  const canRenderText = !state.blackout && state.textVisible && !!slide && !hasMediaContent && slide.kind !== 'title'
  const showIdleLogo = !state.blackout && !slide && state.idleLogoEnabled && Boolean(state.logoUrl)
  const effectiveState = { ...state, fontSize, overlayStyle, fontFamily }
  const animation = lyricsAnimationFrom(state)
  const textTransition = lyricTransitionClass(animation.transition)

  return (
    <div
      data-lyrics-transition={animation.transition}
      data-lyrics-line={animation.lineEffect}
      data-lyrics-motion={animation.motion}
      className={`relative h-full w-full overflow-hidden [container-type:inline-size] ${preview ? 'bg-cab-950' : ''}`}
      style={stageStyle}
    >
      {bg?.kind === 'animated' && (
        <div key={bg.value} className={`cps-animated-bg ${animatedClass(bg.value)}`} />
      )}

      {bg?.kind === 'image' && (
        <img key={bg.value} src={bg.value} alt="" className="absolute inset-0 h-full w-full object-cover" />
      )}

      {bg?.kind === 'video' && (
        <video
          key={bg.value}
          src={bg.value}
          autoPlay
          loop
          muted
          playsInline
          preload="auto"
          disablePictureInPicture
          className="absolute inset-0 h-full w-full object-cover"
        />
      )}

      <div
        key={state.slide?.id ?? (showIdleLogo ? 'idle' : 'blank')}
        className={cx('cps-slide-layer absolute inset-0', canRenderText ? textTransition : 'cps-slide-in')}
        style={canRenderText ? { animationDuration: `${Math.max(120, animation.transitionMs)}ms` } : undefined}
      >
      {slide?.kind === 'image' && mediaUrl && (
        <div className="absolute inset-0 flex items-center justify-center bg-black/90 p-[2cqw]">
          <img src={mediaUrl} alt={slide.mediaName ?? slide.title} className="max-h-full max-w-full object-contain" />
          {slide.caption && (
            <div className="absolute inset-x-0 bottom-0 truncate bg-black/70 px-[2cqw] py-[1cqw] text-center text-[1.8cqw] font-bold text-slate-200">
              {slide.caption}
            </div>
          )}
        </div>
      )}

      {slide?.kind === 'video' && mediaUrl && (
        <video
          key={mediaUrl}
          src={mediaUrl}
          autoPlay
          playsInline
          preload="auto"
          disablePictureInPicture
          className="absolute inset-0 h-full w-full bg-black object-contain"
        />
      )}

      {slide?.kind === 'audio' && mediaUrl && (
        <div className="absolute inset-0 flex flex-col items-center justify-center gap-[2cqw] text-white">
          <Music2 size={12} className="text-accent-400" style={{ width: '10cqw', height: '10cqw' }} />
          <div className="max-w-[80%] truncate text-center text-[3.4cqw] font-bold">{slide.caption || slide.title}</div>
          <div className="text-[1.8cqw] uppercase tracking-[0.25em] text-slate-400">Audio en reproducción</div>
          <audio key={mediaUrl} src={mediaUrl} autoPlay preload="auto" />
        </div>
      )}

      {slide?.kind === 'presentation' && slide.layout && <PptxSlide slide={slide} />}

      {slide?.kind === 'title' && slide.titleDesign && (
        <TitleDesignView design={slide.titleDesign} logoUrl={state.logoUrl} />
      )}

      {slide?.kind === 'presentation' && !slide.layout && mediaUrl && (
        <div className="absolute inset-0 flex flex-col">
          <img
            src={mediaUrl}
            alt={slide.mediaName ?? slide.title}
            className="min-h-0 w-full flex-1 bg-black object-contain p-[2cqw]"
          />
          {slide.lines.length > 0 && (
            <div className="max-h-[28%] overflow-hidden bg-black/80 px-[3cqw] py-[1.4cqw] text-center text-[2cqw] leading-snug text-white">
              {slide.lines.join(' · ')}
            </div>
          )}
        </div>
      )}

      {showIdleLogo && (
        <div className="absolute inset-0 flex items-center justify-center p-[6cqw]">
          <div className="cps-idle-logo flex max-h-[70%] max-w-[82%] items-center justify-center">
            <img
              src={state.logoUrl!}
              alt="Logo de la iglesia"
              className="max-h-[56cqw] max-w-[74cqw] object-contain"
            />
          </div>
        </div>
      )}

      {canRenderText && (
        <div className="absolute inset-0 flex items-center justify-center p-[3cqw]" style={{ fontFamily }}>
          {state.dualVersion ? (
            <div className="grid h-full w-full grid-cols-[1fr_auto_1fr] items-center gap-[3cqw]">
              <TextColumn
                lines={state.slide!.lines}
                caption={state.slide!.caption || state.slide!.title}
                state={effectiveState}
                animation={animation}
              />
              <div className="h-[60%] w-px justify-self-center bg-white/20" />
              <TextColumn
                lines={state.slide!.secondaryLines?.length ? state.slide!.secondaryLines : state.slide!.lines}
                caption={`${state.slide!.caption || state.slide!.title} · 2ª versión`}
                state={effectiveState}
                animation={animation}
              />
            </div>
          ) : (
            <TextColumn
              lines={state.slide!.lines}
              caption={state.slide!.caption || state.slide!.title}
              state={effectiveState}
              animation={animation}
            />
          )}
        </div>
      )}

      </div>

      <TimerBadge timer={state.timer} now={now} />

      {state.blackout && <div className="absolute inset-0 bg-black" />}

      {state.logoVisible && state.logoUrl && !showIdleLogo && (
        <img
          src={state.logoUrl}
          alt="Logo de la iglesia"
          className="absolute bottom-[3cqw] right-[3cqw] max-h-[18cqw] max-w-[24cqw] object-contain opacity-95"
        />
      )}
    </div>
  )
}
