import type { CSSProperties, ReactNode } from 'react'
import type {
  LiveState,
  LyricsLineEffect,
  LyricsMotion,
  LyricsTransition,
  Settings,
} from '../../shared/types'
import { cx } from './ui'

/** Ajustes de animación que comparten la salida, la vista previa y los ajustes. */
export interface LyricsAnimationConfig {
  transition: LyricsTransition
  lineEffect: LyricsLineEffect
  motion: LyricsMotion
  transitionMs: number
  staggerMs: number
}

export const DEFAULT_LYRICS_ANIMATION: LyricsAnimationConfig = {
  transition: 'fade',
  lineEffect: 'rise',
  motion: 'none',
  transitionMs: 600,
  staggerMs: 90,
}

export function lyricsAnimationFrom(state: LiveState): LyricsAnimationConfig {
  return {
    transition: state.lyricsTransition ?? DEFAULT_LYRICS_ANIMATION.transition,
    lineEffect: state.lyricsLineEffect ?? DEFAULT_LYRICS_ANIMATION.lineEffect,
    motion: state.lyricsMotion ?? DEFAULT_LYRICS_ANIMATION.motion,
    transitionMs: state.lyricsTransitionMs ?? DEFAULT_LYRICS_ANIMATION.transitionMs,
    staggerMs: state.lyricsStaggerMs ?? DEFAULT_LYRICS_ANIMATION.staggerMs,
  }
}

export function lyricsAnimationFromSettings(settings: Settings): LyricsAnimationConfig {
  return {
    transition: settings.lyricsTransition ?? DEFAULT_LYRICS_ANIMATION.transition,
    lineEffect: settings.lyricsLineEffect ?? DEFAULT_LYRICS_ANIMATION.lineEffect,
    motion: settings.lyricsMotion ?? DEFAULT_LYRICS_ANIMATION.motion,
    transitionMs: settings.lyricsTransitionMs ?? DEFAULT_LYRICS_ANIMATION.transitionMs,
    staggerMs: settings.lyricsStaggerMs ?? DEFAULT_LYRICS_ANIMATION.staggerMs,
  }
}

export const TRANSITION_OPTIONS: Array<{ id: LyricsTransition; label: string }> = [
  { id: 'none', label: 'Sin transición' },
  { id: 'fade', label: 'Fundido' },
  { id: 'slide-up', label: 'Subir' },
  { id: 'slide-left', label: 'Deslizar' },
  { id: 'zoom', label: 'Zoom' },
  { id: 'blur', label: 'Desenfoque' },
  { id: 'wipe', label: 'Cortinilla' },
  { id: 'flip', label: 'Voltear' },
]

export const LINE_EFFECT_OPTIONS: Array<{ id: LyricsLineEffect; label: string }> = [
  { id: 'none', label: 'Sin efecto' },
  { id: 'rise', label: 'Elevar' },
  { id: 'drop', label: 'Caer' },
  { id: 'blur', label: 'Desenfoque' },
  { id: 'scale', label: 'Escala' },
  { id: 'typewriter', label: 'Máquina de escribir' },
  { id: 'words', label: 'Palabra por palabra' },
]

export const MOTION_OPTIONS: Array<{ id: LyricsMotion; label: string }> = [
  { id: 'none', label: 'Quieto' },
  { id: 'breathe', label: 'Respirar' },
  { id: 'float', label: 'Flotar' },
  { id: 'glow', label: 'Brillo' },
]

export interface LyricsPreset {
  id: string
  label: string
  hint: string
  config: LyricsAnimationConfig
}

/** Combinaciones listas para usar; el operador puede ajustar los tiempos después. */
export const LYRICS_PRESETS: LyricsPreset[] = [
  {
    id: 'none',
    label: 'Sin animación',
    hint: 'Corte directo',
    config: { transition: 'none', lineEffect: 'none', motion: 'none', transitionMs: 300, staggerMs: 0 },
  },
  {
    id: 'soft',
    label: 'Suave',
    hint: 'Fundido + líneas que suben',
    config: { transition: 'fade', lineEffect: 'rise', motion: 'none', transitionMs: 600, staggerMs: 90 },
  },
  {
    id: 'impact',
    label: 'Impacto',
    hint: 'Zoom + escala',
    config: { transition: 'zoom', lineEffect: 'scale', motion: 'none', transitionMs: 450, staggerMs: 55 },
  },
  {
    id: 'cinema',
    label: 'Cinemático',
    hint: 'Desenfoque + respiración',
    config: { transition: 'blur', lineEffect: 'blur', motion: 'breathe', transitionMs: 900, staggerMs: 140 },
  },
  {
    id: 'joy',
    label: 'Alegre',
    hint: 'Deslizar + palabra por palabra',
    config: { transition: 'slide-up', lineEffect: 'words', motion: 'float', transitionMs: 550, staggerMs: 70 },
  },
  {
    id: 'typewriter',
    label: 'Máquina de escribir',
    hint: 'Cortinilla + letra a letra',
    config: { transition: 'wipe', lineEffect: 'typewriter', motion: 'none', transitionMs: 700, staggerMs: 120 },
  },
]

export function matchesPreset(config: LyricsAnimationConfig, preset: LyricsPreset): boolean {
  return (
    config.transition === preset.config.transition &&
    config.lineEffect === preset.config.lineEffect &&
    config.motion === preset.config.motion
  )
}

export function lyricTransitionClass(transition: LyricsTransition): string {
  return transition === 'none' ? '' : `cps-t-${transition}`
}

export function lyricMotionClass(motion: LyricsMotion): string {
  return motion === 'none' ? '' : `cps-m-${motion}`
}

function lineEffectClass(effect: LyricsLineEffect): string {
  return effect === 'none' || effect === 'words' ? '' : `cps-l-${effect}`
}

interface Props {
  lines: string[]
  caption?: string
  animation: LyricsAnimationConfig
  className?: string
  captionClassName?: string
  captionStyle?: CSSProperties
  lineClassName?: string
  lineStyle?: CSSProperties
}

/**
 * Pinta la letra con las animaciones elegidas. La usan la salida real, la
 * vista previa del operador, OBS/vMix y el probador de apariencia.
 */
export function AnimatedLyricLines({
  lines,
  caption,
  animation,
  className,
  captionClassName,
  captionStyle,
  lineClassName,
  lineStyle,
}: Props) {
  const hasIntro = animation.transition !== 'none'
  const baseDelay = hasIntro ? Math.min(200, Math.round(animation.transitionMs * 0.28)) : 0
  const lineMs = Math.max(180, Math.round(animation.transitionMs * 0.85))
  const captionDelay = baseDelay
  const usingWords = animation.lineEffect === 'words'
  const lineDelay = (index: number) => baseDelay + index * Math.max(0, animation.staggerMs)

  const renderLine = (line: string, index: number): ReactNode => {
    if (!usingWords) return line || '\u00A0'
    if (!line) return '\u00A0'
    let wordIndex = 0
    return line.split(/(\s+)/).map((token, tokenIndex) => {
      if (!token) return null
      if (/^\s+$/.test(token)) return token
      const delay = lineDelay(index) + wordIndex * 45
      wordIndex += 1
      return (
        <span
          key={`${tokenIndex}-${token}`}
          className="cps-word"
          style={{
            animationDelay: `${delay}ms`,
            animationDuration: `${Math.max(160, Math.round(lineMs * 0.7))}ms`,
          }}
        >
          {token}
        </span>
      )
    })
  }

  return (
    <div className={cx('cps-lyrics', lyricMotionClass(animation.motion), className)}>
      {caption ? (
        <div
          className={cx(
            'cps-caption',
            animation.lineEffect === 'none' ? '' : 'cps-l-rise',
            captionClassName,
          )}
          style={{
            ...captionStyle,
            animationDelay: animation.lineEffect === 'none' ? undefined : `${captionDelay}ms`,
            animationDuration: `${Math.max(160, Math.round(lineMs * 0.8))}ms`,
          }}
        >
          {caption}
        </div>
      ) : null}

      {lines.map((line, index) => {
        const delay = lineDelay(index)
        const animate = animation.lineEffect !== 'none' && !usingWords
        return (
          <p
            key={`${index}-${line}`}
            className={cx('cps-lyric-line', lineEffectClass(animation.lineEffect), lineClassName)}
            style={{
              ...lineStyle,
              animationDelay: animate || usingWords ? `${delay}ms` : undefined,
              animationDuration: animate ? `${lineMs}ms` : undefined,
              animationTimingFunction:
                animation.lineEffect === 'typewriter'
                  ? `steps(${Math.max(2, line.length)}, end)`
                  : undefined,
            }}
          >
            {renderLine(line, index)}
          </p>
        )
      })}
    </div>
  )
}
