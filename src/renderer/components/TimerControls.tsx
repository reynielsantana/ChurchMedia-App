import { ImagePlus, Pause, Play, RotateCcw, Sparkles, Timer } from 'lucide-react'
import type { LiveTimer, TimerEndAction, TimerEndType, TimerPosition } from '../../shared/types'
import { timerSnapshot } from '../../shared/timer'
import { useApp } from '../context/AppContext'
import { useNow } from '../hooks/useNow'
import { Btn, Field, inputClass } from './ui'

interface Props {
  timer: LiveTimer
  updateLive: (patch: { timer: LiveTimer }) => void
}

const POSITIONS: Array<{ id: TimerPosition; label: string }> = [
  { id: 'top-left', label: 'Arriba izq.' },
  { id: 'top-right', label: 'Arriba der.' },
  { id: 'bottom-left', label: 'Abajo izq.' },
  { id: 'bottom-right', label: 'Abajo der.' },
]

const PRESETS = [1, 5, 10, 15, 30, 60]

export function TimerControls({ timer, updateLive }: Props) {
  const { data, setData } = useApp()
  const now = useNow(250)
  const snapshot = timerSnapshot(timer, now)
  const running = timer.startedAt !== null
  const timerEnd = data.settings.timerEnd ?? { type: 'none' as TimerEndType }

  const patch = (change: Partial<LiveTimer>) => updateLive({ timer: { ...timer, ...change } })

  const patchEnd = (change: Partial<TimerEndAction>) =>
    setData((current) => ({
      ...current,
      settings: {
        ...current.settings,
        timerEnd: { ...(current.settings.timerEnd ?? { type: 'none' }), ...change },
      },
    }))

  const pickEndImage = async () => {
    if (!window.electronAPI) return
    const media = await window.electronAPI.mediaPick('image')
    if (media) patchEnd({ type: 'image', mediaUrl: media.url, mediaName: media.name })
  }

  const startPause = () => {
    if (running) {
      const elapsed = timer.elapsedMs + Math.max(0, Date.now() - (timer.startedAt ?? Date.now()))
      const finished = timer.mode === 'countdown' && elapsed >= timer.durationSec * 1000
      patch({ startedAt: null, elapsedMs: elapsed, finished, visible: true })
      return
    }
    const elapsed = timer.mode === 'countdown' && timer.elapsedMs >= timer.durationSec * 1000 ? 0 : timer.elapsedMs
    patch({ startedAt: Date.now(), elapsedMs: elapsed, finished: false, visible: true })
  }

  const reset = () => patch({ startedAt: null, elapsedMs: 0, finished: false })

  const adjustDuration = (deltaSeconds: number) => {
    const durationSec = Math.max(1, Math.min(3600, timer.durationSec + deltaSeconds))
    const finished = timer.mode === 'countdown' && timer.elapsedMs >= durationSec * 1000
    patch({ durationSec, finished })
  }

  return (
    <div className="space-y-4 p-3">
      <div className="rounded-2xl border border-cab-700 bg-cab-950/80 p-4 text-center">
        <div className="mb-1 text-[10px] font-bold uppercase tracking-[0.25em] text-slate-500">
          {snapshot.finished ? 'Finalizado' : running ? 'En marcha' : 'Listo'}
        </div>
        <div
          className={`font-mono text-5xl font-black tracking-tight ${
            timer.mode === 'countdown' && snapshot.finished ? 'text-red-400' : 'text-white'
          }`}
          style={{ fontVariantNumeric: 'tabular-nums' }}
        >
          {snapshot.display}
        </div>
        <div className="mt-1 text-[10px] text-slate-500">
          {timer.mode === 'countdown' ? 'Cuenta regresiva' : 'Cronómetro'} · {timer.visible ? 'visible en salida' : 'oculto'}
        </div>
      </div>

      <div className="grid grid-cols-3 gap-2">
        <Btn variant="primary" className="h-11" onClick={startPause}>
          {running ? <Pause size={15} /> : <Play size={15} />}
          {running ? 'Pausar' : 'Iniciar'}
        </Btn>
        <Btn className="h-11" onClick={reset}><RotateCcw size={15} /> Reiniciar</Btn>
        <Btn className="h-11" active={timer.visible} onClick={() => patch({ visible: !timer.visible })}>
          <Timer size={15} /> {timer.visible ? 'Ocultar' : 'Mostrar'}
        </Btn>
      </div>

      <div className="grid grid-cols-2 gap-2">
        <Field label="Modo">
          <select
            className={inputClass}
            value={timer.mode}
            onChange={(e) => patch({ mode: e.target.value as LiveTimer['mode'], finished: false })}
          >
            <option value="countdown">Cuenta regresiva</option>
            <option value="countup">Cronómetro</option>
          </select>
        </Field>
        <Field label="Posición en pantalla">
          <select
            className={inputClass}
            value={timer.position}
            onChange={(e) => patch({ position: e.target.value as TimerPosition })}
          >
            {POSITIONS.map((position) => (
              <option key={position.id} value={position.id}>{position.label}</option>
            ))}
          </select>
        </Field>
      </div>

      <Field label="Etiqueta (opcional)">
        <input
          className={inputClass}
          value={timer.label}
          placeholder="Comenzamos en"
          onChange={(e) => patch({ label: e.target.value })}
        />
      </Field>

      {timer.mode === 'countdown' && (
        <div className="space-y-2">
          <div className="grid grid-cols-2 gap-2">
            <Field label="Minutos">
              <input
                type="number"
                min={0}
                max={60}
                className={inputClass}
                value={Math.floor(timer.durationSec / 60)}
                onChange={(e) => {
                  const minutes = Math.max(0, Math.min(60, Number(e.target.value) || 0))
                  const seconds = timer.durationSec % 60
                  patch({ durationSec: Math.max(1, minutes * 60 + seconds), finished: false })
                }}
              />
            </Field>
            <Field label="Segundos">
              <input
                type="number"
                min={0}
                max={59}
                className={inputClass}
                value={timer.durationSec % 60}
                onChange={(e) => {
                  const seconds = Math.max(0, Math.min(59, Number(e.target.value) || 0))
                  const minutes = Math.floor(timer.durationSec / 60)
                  patch({ durationSec: minutes * 60 + seconds, finished: false })
                }}
              />
            </Field>
          </div>
          <div className="flex flex-wrap gap-1.5">
            <Btn className="h-8 px-2 text-[10px]" onClick={() => adjustDuration(-60)}>−1 min</Btn>
            <Btn className="h-8 px-2 text-[10px]" onClick={() => adjustDuration(60)}>+1 min</Btn>
            {PRESETS.map((minutes) => (
              <Btn
                key={minutes}
                className="h-8 px-2 text-[10px]"
                active={timer.durationSec === minutes * 60}
                onClick={() => patch({ durationSec: minutes * 60, finished: false })}
              >
                {minutes} min
              </Btn>
            ))}
          </div>
        </div>
      )}

      <div className="space-y-2 rounded-xl border border-cab-700 bg-cab-900/50 p-3">
        <div className="flex items-center gap-1.5 text-[10px] font-bold uppercase tracking-wide text-slate-400">
          <Sparkles size={12} className="text-accent-400" /> Al terminar la cuenta
        </div>

        <Field label="Qué proyectar automáticamente">
          <select
            className={inputClass}
            value={timerEnd.type}
            onChange={(e) => patchEnd({ type: e.target.value as TimerEndType })}
          >
            <option value="none">No hacer nada</option>
            <option value="image">Una imagen</option>
            <option value="text">Un texto</option>
            <option value="title">Un título / afiche</option>
            <option value="slide">Una diapositiva del show</option>
            <option value="background">Solo un tema / fondo</option>
          </select>
        </Field>

        {timerEnd.type === 'image' && (
          <div className="space-y-1.5">
            <Btn className="h-9 w-full" onClick={() => void pickEndImage()}>
              <ImagePlus size={13} /> {timerEnd.mediaName ? 'Cambiar imagen' : 'Elegir imagen'}
            </Btn>
            {timerEnd.mediaName && (
              <div className="truncate text-[10px] text-slate-400">{timerEnd.mediaName}</div>
            )}
          </div>
        )}

        {timerEnd.type === 'text' && (
          <>
            <Field label="Texto">
              <textarea
                className={`${inputClass} min-h-[70px] resize-y`}
                value={timerEnd.text ?? ''}
                placeholder="El culto comienza en unos minutos…"
                onChange={(e) => patchEnd({ text: e.target.value })}
              />
            </Field>
            <Field label="Título o referencia (opcional)">
              <input
                className={inputClass}
                value={timerEnd.caption ?? ''}
                placeholder="Bienvenidos"
                onChange={(e) => patchEnd({ caption: e.target.value })}
              />
            </Field>
          </>
        )}

        {timerEnd.type === 'title' && (
          <Field label="Título / afiche">
            <select
              className={inputClass}
              value={timerEnd.titleDesignId ?? ''}
              onChange={(e) => patchEnd({ titleDesignId: e.target.value || undefined })}
            >
              <option value="">Elige un título…</option>
              {data.titleDesigns.map((design) => (
                <option key={design.id} value={design.id}>{design.name}</option>
              ))}
            </select>
          </Field>
        )}

        {timerEnd.type === 'slide' && (
          <Field label="Diapositiva del show">
            <select
              className={inputClass}
              value={timerEnd.slideId ?? ''}
              onChange={(e) => patchEnd({ slideId: e.target.value || undefined })}
            >
              <option value="">Elige una diapositiva…</option>
              {data.service.map((item, index) => (
                <optgroup key={item.id} label={`${index + 1}. ${item.title}`}>
                  {item.slides.map((slide, slideIndex) => (
                    <option key={slide.id} value={slide.id}>
                      {slideIndex + 1}. {slide.caption || slide.title}
                    </option>
                  ))}
                </optgroup>
              ))}
            </select>
          </Field>
        )}

        {timerEnd.type === 'background' && (
          <Field label="Tema / fondo">
            <select
              className={inputClass}
              value={timerEnd.backgroundId ?? ''}
              onChange={(e) => patchEnd({ backgroundId: e.target.value || undefined })}
            >
              <option value="">Fondo actual</option>
              {data.backgrounds.map((background) => (
                <option key={background.id} value={background.id}>{background.name}</option>
              ))}
            </select>
          </Field>
        )}

        <p className="text-[10px] leading-relaxed text-slate-500">
          Se aplica al llegar a cero en la cuenta regresiva. El reloj se oculta para dejar ver el contenido.
        </p>
      </div>

      <div className="rounded-lg border border-cab-700/70 bg-cab-900/50 p-2 text-[10px] leading-relaxed text-slate-500">
        Atajo: pulsa <span className="font-bold text-slate-300">T</span> en la cabina para iniciar o pausar la cuenta.
        La cuenta aparece sobre la proyección y en el monitor de escenario.
      </div>
    </div>
  )
}
