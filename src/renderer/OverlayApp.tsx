import { useEffect } from 'react'
import { AnimatedLyricLines, lyricTransitionClass, lyricsAnimationFrom } from './components/LyricsAnimation'
import { useLiveState } from './hooks/useLiveState'
import { useNow } from './hooks/useNow'
import { mediaSrc } from './media'
import { TimerBadge } from './components/TimerBadge'

/**
 * Salida transparente (alpha) para OBS/vMix: fuente Navegador / Web Browser
 * o ventana capturable. Muestra SOLO letra, logo o imagen con transparencia,
 * sin fondo. Parámetros: style=lower|full, box=0 sin caja oscura (solo
 * letra), logo=0 para no mostrar el logo en espera/esquina.
 * El mensaje privado a la tarima nunca llega a esta vista.
 */
export function OverlayApp() {
  const { live } = useLiveState()
  const now = useNow(250, live.timer.visible)
  const params = new URLSearchParams(window.location.search)
  const mode = params.get('style') === 'full' ? 'full' : 'lower'
  const withBox = params.get('box') !== '0'
  const withLogo = params.get('logo') !== '0'
  const slide = live.slide
  const lines = slide?.lines.filter((line) => line.trim().length > 0) ?? []
  const isTextSlide = Boolean(slide && ['lyrics', 'bible', 'text', 'title'].includes(slide.kind))
  const visible = Boolean(isTextSlide && lines.length && !live.blackout && live.textVisible)
  const imageUrl = slide?.kind === 'image' && !live.blackout ? mediaSrc(slide.mediaUrl) : undefined
  const logoUrl = withLogo && !live.blackout ? mediaSrc(live.logoUrl) : undefined
  const idleLogo = Boolean(logoUrl && !slide && live.idleLogoEnabled)
  const cornerLogo = Boolean(logoUrl && live.logoVisible && slide)
  const animation = lyricsAnimationFrom(live)

  useEffect(() => {
    document.body.style.overflow = 'hidden'
    document.body.style.background = 'transparent'
    document.documentElement.style.background = 'transparent'
    document.title = 'ChurchMedia — Salida transparente (OBS/vMix)'
  }, [])

  return (
    <div
      className={`relative flex h-full w-full [container-type:inline-size] ${
        mode === 'full' ? 'items-center justify-center p-[4cqw]' : 'items-end justify-center p-[3cqw]'
      }`}
    >
      {imageUrl && (
        <img
          src={imageUrl}
          alt={slide?.mediaName ?? slide?.title ?? ''}
          className="absolute inset-0 m-auto max-h-[92%] max-w-[92%] object-contain"
        />
      )}

      {idleLogo && !imageUrl && (
        <img
          src={logoUrl}
          alt="Logo de la iglesia"
          className="absolute inset-0 m-auto max-h-[56cqw] max-w-[74cqw] object-contain"
        />
      )}

      {visible && (
        <div
          key={slide?.id ?? 'overlay'}
          className={`cps-slide-layer w-full max-w-[92%] text-center ${
            withBox
              ? 'rounded-[1.4cqw] border border-white/15 bg-black/70 px-[3cqw] py-[2cqw] shadow-[0_1cqw_3cqw_rgba(0,0,0,0.5)] backdrop-blur-[0.4cqw]'
              : 'px-[3cqw] py-[1cqw]'
          } ${mode === 'full' ? 'max-w-[80%]' : ''} ${lyricTransitionClass(animation.transition)}`}
          style={{
            fontFamily: slide?.fontFamily ?? live.fontFamily ?? 'Inter, system-ui, sans-serif',
            animationDuration: `${Math.max(120, animation.transitionMs)}ms`,
          }}
        >
          <AnimatedLyricLines
            lines={lines}
            caption={slide?.caption || slide?.title}
            animation={animation}
            className="w-full"
            captionClassName="mb-[1cqw] text-[1.4cqw] font-bold uppercase tracking-[0.28em] text-accent-400 [text-shadow:0_0.2cqw_0.8cqw_rgba(0,0,0,0.9)]"
            lineClassName="font-bold leading-[1.25] text-white [text-shadow:0_0.2cqw_0.8cqw_rgba(0,0,0,0.9),0_0_0.4cqw_rgba(0,0,0,0.9)]"
            lineStyle={{ fontSize: `${mode === 'full' ? 4 : 3}cqw` }}
          />
        </div>
      )}

      {cornerLogo && (
        <img
          src={logoUrl}
          alt="Logo de la iglesia"
          className="absolute bottom-[3cqw] right-[3cqw] max-h-[18cqw] max-w-[24cqw] object-contain opacity-95"
        />
      )}

      <TimerBadge timer={live.timer} now={now} />
    </div>
  )
}
