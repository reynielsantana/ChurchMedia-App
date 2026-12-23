import { useState } from 'react'
import { Eye, EyeOff, Megaphone, MonitorUp, Send, Trash2 } from 'lucide-react'
import { useStageMessage } from '../hooks/useStageMessage'
import { Btn, Field, inputClass } from './ui'

const PRESETS = [
  'Termina en 2 minutos',
  'Última canción',
  'Sube el pastor',
  'Baja el volumen',
  'Repite el coro',
  'Prepárate para orar',
]

/**
 * Mensajes privados a la tarima: solo se ven en el monitor de escenario,
 * nunca en la salida a congregación ni en la superposición OBS/vMix.
 */
export function StageMessagePanel() {
  const { message, updateStageMessage } = useStageMessage()
  const [draft, setDraft] = useState('')

  const send = (text: string) => {
    const clean = text.trim()
    if (!clean) return
    updateStageMessage({ text: clean, visible: true })
    setDraft('')
  }

  return (
    <div className="space-y-4 p-3">
      <div className="rounded-xl border border-amber-400/40 bg-amber-400/10 p-3 text-[11px] leading-relaxed text-amber-100">
        <span className="font-bold">Solo tarima.</span> Este mensaje se ve únicamente en el monitor de
        escenario. No sale a la congregación ni a la transmisión (OBS/vMix).
      </div>

      <div>
        <div className="mb-1.5 text-[11px] font-bold uppercase tracking-wide text-slate-400">Mensajes rápidos</div>
        <div className="grid grid-cols-2 gap-1.5 sm:grid-cols-3">
          {PRESETS.map((preset) => (
            <Btn
              key={preset}
              className="min-h-9 px-2 text-[11px]"
              active={message.visible && message.text === preset}
              onClick={() => send(preset)}
            >
              <Megaphone size={12} /> {preset}
            </Btn>
          ))}
        </div>
      </div>

      <Field label="Mensaje libre">
        <div className="flex gap-1.5">
          <input
            className={inputClass}
            value={draft}
            maxLength={280}
            placeholder="Escribe el mensaje para la tarima…"
            onChange={(event) => setDraft(event.target.value)}
            onKeyDown={(event) => {
              if (event.key === 'Enter') send(draft)
            }}
          />
          <Btn variant="primary" className="min-h-9 shrink-0 px-3 text-[11px]" disabled={!draft.trim()} onClick={() => send(draft)}>
            <Send size={13} /> Enviar
          </Btn>
        </div>
      </Field>

      <div className="rounded-lg border border-cab-700 bg-cab-950/70 p-3">
        <div className="mb-1 text-[11px] font-bold uppercase tracking-wide text-slate-400">En la tarima ahora</div>
        {message.text ? (
          <div className={message.visible ? 'text-base font-bold text-amber-300' : 'text-base font-bold text-slate-500 line-through'}>
            {message.text}
          </div>
        ) : (
          <div className="text-[11px] text-slate-400">Sin mensaje.</div>
        )}
        <div className="mt-2.5 flex flex-wrap gap-1.5">
          {message.visible ? (
            <Btn className="min-h-9 px-3 text-[11px]" onClick={() => updateStageMessage({ visible: false })}>
              <EyeOff size={13} /> Ocultar
            </Btn>
          ) : (
            <Btn
              className="min-h-9 px-3 text-[11px]"
              disabled={!message.text}
              onClick={() => updateStageMessage({ text: message.text, visible: true })}
            >
              <Eye size={13} /> Mostrar
            </Btn>
          )}
          <Btn
            className="min-h-9 px-3 text-[11px]"
            disabled={!message.text}
            onClick={() => updateStageMessage({ text: '', visible: false })}
          >
            <Trash2 size={13} /> Limpiar
          </Btn>
          {window.electronAPI && (
            <Btn className="min-h-9 px-3 text-[11px]" onClick={() => void window.electronAPI.stageShow()}>
              <MonitorUp size={13} /> Abrir monitor de escenario
            </Btn>
          )}
        </div>
      </div>
    </div>
  )
}
