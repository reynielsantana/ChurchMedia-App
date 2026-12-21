import { Play, Sparkles } from 'lucide-react'
import { useState } from 'react'
import type { LyricsLineEffect, LyricsMotion, LyricsTransition } from '../../shared/types'
import { useApp } from '../context/AppContext'
import {
  AnimatedLyricLines,
  LINE_EFFECT_OPTIONS,
  LYRICS_PRESETS,
  MOTION_OPTIONS,
  TRANSITION_OPTIONS,
  lyricTransitionClass,
  lyricsAnimationFromSettings,
  matchesPreset,
} from './LyricsAnimation'
import { Btn, Field, cx, inputClass } from './ui'

/** Pestaña "Animación": presets, muestra en vivo y ajustes finos de la letra. */
export function LyricsAnimationPanel() {
  const { data, setData } = useApp()
  const [replay, setReplay] = useState(0)

  const patchSettings = (patch: Partial<typeof data.settings>) =>
    setData((d) => ({ ...d, settings: { ...d.settings, ...patch } }))

  const animation = lyricsAnimationFromSettings(data.settings)
  const previewKey = [
    animation.transition,
    animation.lineEffect,
    animation.motion,
    animation.transitionMs,
    animation.staggerMs,
    replay,
  ].join('|')

  return (
    <div className="space-y-3 p-3" data-testid="lyrics-animation-panel">
      <div className="flex min-w-0 items-center gap-2">
        <Sparkles size={16} className="shrink-0 text-accent-400" />
        <div className="min-w-0 flex-1">
          <div className="text-[11px] font-bold uppercase tracking-wide text-slate-200">Letras animadas</div>
          <div className="truncate text-[11px] text-slate-400">
            Transición de diapositiva, entrada de líneas y movimiento continuo.
          </div>
        </div>
        <Btn
          className="h-7 shrink-0 px-2 text-[11px]"
          onClick={() => setReplay((value) => value + 1)}
          title="Reproducir otra vez la animación de muestra"
        >
          <Play size={10} /> Probar
        </Btn>
      </div>

      <div className="grid grid-cols-3 gap-1">
        {LYRICS_PRESETS.map((preset) => {
          const active = matchesPreset(animation, preset)
          return (
            <button
              key={preset.id}
              type="button"
              onClick={() =>
                patchSettings({
                  lyricsTransition: preset.config.transition,
                  lyricsLineEffect: preset.config.lineEffect,
                  lyricsMotion: preset.config.motion,
                  lyricsTransitionMs: preset.config.transitionMs,
                  lyricsStaggerMs: preset.config.staggerMs,
                })
              }
              title={preset.hint}
              className={cx(
                'rounded-lg border px-2 py-1.5 text-left transition',
                active
                  ? 'border-accent-500/60 bg-accent-500/15 text-white'
                  : 'border-cab-700 bg-cab-900 text-slate-300 hover:border-cab-500 hover:bg-cab-800',
              )}
            >
              <span className="block truncate text-[11px] font-bold leading-tight">{preset.label}</span>
              <span className="mt-0.5 block truncate text-[11px] leading-tight text-slate-400">{preset.hint}</span>
            </button>
          )
        })}
      </div>

      <div className="mx-auto h-[232px] w-full max-w-[412px] overflow-hidden rounded-lg border border-cab-700 bg-black [container-type:inline-size] sm:h-[252px] sm:max-w-[448px]">
        <div
          key={`layer-${previewKey}`}
          data-testid="lyrics-preview"
          className={cx(
            'cps-slide-layer flex h-full w-full items-center justify-center p-[2cqw]',
            lyricTransitionClass(animation.transition),
          )}
          style={{ animationDuration: `${Math.max(120, animation.transitionMs)}ms` }}
        >
          <AnimatedLyricLines
            key={previewKey}
            lines={['Santo, santo, santo', 'Señor Dios Todopoderoso', 'Toda la tierra está llena', 'de tu gloria']}
            caption="Coro · Apocalipsis 4:8"
            animation={animation}
            className="flex flex-col items-center justify-center gap-[1.1cqw] text-center"
            captionClassName="max-w-full truncate text-[1.5cqw] font-bold uppercase tracking-[0.28em] text-accent-400"
            lineClassName="max-w-full whitespace-pre-wrap font-bold leading-[1.25] text-white [text-shadow:0_0.3cqw_1.1cqw_rgba(0,0,0,0.95)]"
            lineStyle={{ fontSize: '4.2cqw' }}
          />
        </div>
      </div>

      <div className="grid gap-2 sm:grid-cols-3">
        <Field label="Transición">
          <select
            className={inputClass}
            value={animation.transition}
            onChange={(event) => patchSettings({ lyricsTransition: event.target.value as LyricsTransition })}
          >
            {TRANSITION_OPTIONS.map((option) => (
              <option key={option.id} value={option.id}>{option.label}</option>
            ))}
          </select>
        </Field>
        <Field label="Entrada de líneas">
          <select
            className={inputClass}
            value={animation.lineEffect}
            onChange={(event) => patchSettings({ lyricsLineEffect: event.target.value as LyricsLineEffect })}
          >
            {LINE_EFFECT_OPTIONS.map((option) => (
              <option key={option.id} value={option.id}>{option.label}</option>
            ))}
          </select>
        </Field>
        <Field label="Movimiento">
          <select
            className={inputClass}
            value={animation.motion}
            onChange={(event) => patchSettings({ lyricsMotion: event.target.value as LyricsMotion })}
          >
            {MOTION_OPTIONS.map((option) => (
              <option key={option.id} value={option.id}>{option.label}</option>
            ))}
          </select>
        </Field>
      </div>

      <div className="grid gap-2 sm:grid-cols-2">
        <Field label={`Duración: ${animation.transitionMs} ms`}>
          <input
            type="range"
            min={200}
            max={1500}
            step={50}
            value={animation.transitionMs}
            onChange={(event) => patchSettings({ lyricsTransitionMs: Number(event.target.value) })}
          />
        </Field>
        <Field label={`Retardo entre líneas: ${animation.staggerMs} ms`}>
          <input
            type="range"
            min={0}
            max={300}
            step={10}
            value={animation.staggerMs}
            onChange={(event) => patchSettings({ lyricsStaggerMs: Number(event.target.value) })}
          />
        </Field>
      </div>
    </div>
  )
}
