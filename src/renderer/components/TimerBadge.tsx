import type { LiveTimer } from '../../shared/types'
import { timerSnapshot } from '../../shared/timer'

const POSITION: Record<LiveTimer['position'], string> = {
  'top-left': 'left-[3cqw] top-[3cqw] items-start',
  'top-right': 'right-[3cqw] top-[3cqw] items-end',
  'bottom-left': 'left-[3cqw] bottom-[3cqw] items-start',
  'bottom-right': 'right-[3cqw] bottom-[3cqw] items-end',
}

/** Cuenta regresiva/cronómetro dibujado sobre la salida. */
export function TimerBadge({ timer, now }: { timer: LiveTimer; now: number }) {
  if (!timer.visible) return null
  const snapshot = timerSnapshot(timer, now)
  const finished = timer.mode === 'countdown' && snapshot.finished
  const warning = timer.mode === 'countdown' && !finished && snapshot.ms <= 30000

  return (
    <div className={`pointer-events-none absolute z-30 flex flex-col ${POSITION[timer.position]}`}>
      <div className="flex flex-col rounded-[1.2cqw] border border-white/15 bg-black/70 px-[2.2cqw] py-[1.2cqw] shadow-[0_0.8cqw_2.4cqw_rgba(0,0,0,0.55)] backdrop-blur-[0.3cqw]">
        {timer.label.trim() && (
          <div className="text-[1.5cqw] font-bold uppercase tracking-[0.22em] text-slate-300">{timer.label}</div>
        )}
        <div
          className={`font-mono font-black leading-none tracking-tight ${
            finished ? 'animate-pulse text-red-400' : warning ? 'text-amber-300' : 'text-white'
          }`}
          style={{ fontSize: '6cqw', fontVariantNumeric: 'tabular-nums' }}
        >
          {snapshot.display}
        </div>
      </div>
    </div>
  )
}
