import { useEffect } from 'react'
import { AnimatedLyricLines, lyricTransitionClass, lyricsAnimationFrom } from './components/LyricsAnimation'
import { useLiveState } from './hooks/useLiveState'
import { useNow } from './hooks/useNow'
import { TimerBadge } from './components/TimerBadge'

/**
 * Vista transparente para OBS/vMix (Browser Source). Muestra solo la letra
 * al aire, sin fondo, para superponerla sobre la cámara.
 */
export function OverlayApp() {
  const { live } = useLiveState()
  const now = useNow(250, live.timer.visible)
  const params = new URLSearchParams(window.location.search)
  const mode = params.get('style') === 'full' ? 'full' : 'lower'
  const slide = live.slide
  const lines = slide?.lines.filter((line) => line.trim().length > 0) ?? []
  const isTextSlide = Boolean(slide && ['lyrics', 'bible', 'text'].includes(slide.kind))
  const visible = Boolean(isTextSlide && lines.length && !live.blackout && live.textVisible)
  const animation = lyricsAnimationFrom(live)

  useEffect(() => {
    document.body.style.overflow = 'hidden'
    document.body.style.background = 'transparent'
    document.documentElement.style.background = 'transparent'
    document.title = 'ChurchMedia — Superposición'
  }, [])

  return (
    <div
      className={`relative flex h-full w-full [container-type:inline-size] ${
        mode === 'full' ? 'items-center justify-center p-[4cqw]' : 'items-end justify-center p-[3cqw]'
      }`}
    >
      {visible && (
        <div
          key={slide?.id ?? 'overlay'}
          className={`cps-slide-layer w-full max-w-[92%] rounded-[1.4cqw] border border-white/15 bg-black/70 px-[3cqw] py-[2cqw] text-center shadow-[0_1cqw_3cqw_rgba(0,0,0,0.5)] backdrop-blur-[0.4cqw] ${
            mode === 'full' ? 'max-w-[80%]' : ''
          } ${lyricTransitionClass(animation.transition)}`}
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
            captionClassName="mb-[1cqw] text-[1.4cqw] font-bold uppercase tracking-[0.28em] text-accent-400"
            lineClassName="font-bold leading-[1.25] text-white [text-shadow:0_0.2cqw_0.8cqw_rgba(0,0,0,0.85)]"
            lineStyle={{ fontSize: `${mode === 'full' ? 4 : 3}cqw` }}
          />
        </div>
      )}

      <TimerBadge timer={live.timer} now={now} />
    </div>
  )
}
