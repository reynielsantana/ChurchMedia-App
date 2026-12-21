import type { LiveTimer } from './types'

export const DEFAULT_TIMER: LiveTimer = {
  visible: false,
  mode: 'countdown',
  durationSec: 300,
  startedAt: null,
  elapsedMs: 0,
  label: 'Comenzamos en',
  position: 'top-right',
  finished: false,
}

export interface TimerSnapshot {
  /** Milisegundos que se muestran (restantes o transcurridos). */
  ms: number
  running: boolean
  finished: boolean
  /** Cadena formateada MM:SS (o H:MM:SS si supera una hora). */
  display: string
}

/** Calcula el valor actual del temporizador sin necesidad de guardar ticks. */
export function timerSnapshot(timer: LiveTimer, now: number = Date.now()): TimerSnapshot {
  const running = timer.startedAt !== null
  const elapsed = timer.elapsedMs + (timer.startedAt !== null ? Math.max(0, now - timer.startedAt) : 0)
  const totalMs = Math.max(0, timer.durationSec) * 1000

  if (timer.mode === 'countup') {
    return { ms: elapsed, running, finished: false, display: formatDuration(elapsed) }
  }

  const remain = Math.max(0, totalMs - elapsed)
  return {
    ms: remain,
    running,
    finished: remain <= 0,
    display: formatDuration(remain),
  }
}

/** Formatea milisegundos como MM:SS o H:MM:SS. */
export function formatDuration(ms: number): string {
  const totalSeconds = Math.max(0, Math.floor(ms / 1000))
  const seconds = totalSeconds % 60
  const minutes = Math.floor(totalSeconds / 60) % 60
  const hours = Math.floor(totalSeconds / 3600)
  const pad = (value: number) => String(value).padStart(2, '0')
  return hours > 0 ? `${hours}:${pad(minutes)}:${pad(seconds)}` : `${pad(minutes)}:${pad(seconds)}`
}

/** Ajusta el tiempo acumulado al cambiar de modo o duración sin perder la marcha. */
export function rebaseTimer(timer: LiveTimer, patch: Partial<LiveTimer>, now: number = Date.now()): LiveTimer {
  const next: LiveTimer = { ...timer, ...patch }
  if (timer.startedAt !== null && next.startedAt !== null && patch.durationSec === undefined && patch.mode === undefined) {
    return next
  }
  return next
}
