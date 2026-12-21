import { AlertTriangle, Check, ExternalLink, RefreshCw, Settings2, Volume2, X } from 'lucide-react'
import type { AsioInfo } from '../../shared/types'
import type { AudioOutputOption } from '../multitrack/audioOutput'
import { Btn, cx } from './ui'

interface Props {
  open: boolean
  devices: AudioOutputOption[]
  selectedId: string
  selectedLabel: string
  supported: boolean
  busy: boolean
  error: string | null
  asio: AsioInfo | null
  onClose: () => void
  onRefresh: () => void
  onSelect: (deviceId: string) => void
  onOpenAsioPanel: () => void
}

/**
 * Selector de tarjeta de audio del multitrack. Se abre como modal desde la
 * barra de transporte para no romper el layout de la mezcladora.
 */
export function AudioOutputDialog({
  open,
  devices,
  selectedId,
  selectedLabel,
  supported,
  busy,
  error,
  asio,
  onClose,
  onRefresh,
  onSelect,
  onOpenAsioPanel,
}: Props) {
  if (!open) return null

  const missing = selectedId !== 'default' && devices.length > 0 && !devices.some((device) => device.deviceId === selectedId)

  return (
    <div className="fixed inset-0 z-[60] flex items-center justify-center bg-black/80 p-3" onClick={onClose}>
      <div
        className="flex max-h-[86vh] w-full max-w-lg flex-col overflow-hidden rounded-xl border border-cab-600 bg-cab-900 shadow-2xl"
        onClick={(event) => event.stopPropagation()}
      >
        <header className="flex shrink-0 items-center gap-2 border-b border-cab-700 bg-cab-950 px-4 py-3">
          <Volume2 size={16} className="text-accent-400" />
          <div className="min-w-0 flex-1">
            <div className="text-sm font-bold text-white">Tarjeta de audio de salida</div>
            <div className="truncate text-[11px] text-slate-400">{selectedLabel}</div>
          </div>
          <Btn className="h-8 px-2" onClick={onClose} title="Cerrar">
            <X size={14} />
          </Btn>
        </header>

        <div className="flex shrink-0 items-center gap-2 border-b border-cab-700/70 px-4 py-2">
          <span className="text-[10px] font-bold uppercase tracking-wider text-slate-500">
            {devices.length} {devices.length === 1 ? 'salida detectada' : 'salidas detectadas'}
          </span>
          <Btn
            className="ml-auto h-7 px-2 text-[11px]"
            variant="subtle"
            onClick={onRefresh}
            disabled={busy}
            title="Volver a buscar tarjetas conectadas"
          >
            <RefreshCw size={12} className={busy ? 'animate-spin' : undefined} /> Refrescar
          </Btn>
        </div>

        <div className="min-h-0 flex-1 overflow-y-auto p-2">
          {!supported ? (
            <div className="m-2 rounded-lg border border-amber-500/30 bg-amber-500/10 p-3 text-[11px] leading-relaxed text-amber-200">
              Esta versión de Chromium no permite dirigir el audio a una tarjeta concreta. Actualiza ChurchMedia para
              elegir la salida del multitrack.
            </div>
          ) : null}

          {missing ? (
            <div className="m-2 flex items-start gap-2 rounded-lg border border-amber-500/30 bg-amber-500/10 p-3 text-[11px] leading-relaxed text-amber-200">
              <AlertTriangle size={14} className="mt-0.5 shrink-0" />
              <span>
                La tarjeta guardada ya no está conectada. Se está usando la salida predeterminada de Windows hasta que
                elijas otra.
              </span>
            </div>
          ) : null}

          {error ? (
            <div className="m-2 flex items-start gap-2 rounded-lg border border-red-500/30 bg-red-500/10 p-3 text-[11px] leading-relaxed text-red-200">
              <AlertTriangle size={14} className="mt-0.5 shrink-0" />
              <span>{error}</span>
            </div>
          ) : null}

          <div className="flex flex-col gap-1">
            {devices.map((device) => {
              const active = device.deviceId === selectedId
              return (
                <button
                  key={`${device.deviceId}-${device.label}`}
                  type="button"
                  data-testid="mt-audio-device"
                  data-device-id={device.deviceId}
                  onClick={() => onSelect(device.deviceId)}
                  className={cx(
                    'flex min-w-0 items-center gap-2 rounded-lg border px-3 py-2 text-left transition',
                    active
                      ? 'border-accent-500/50 bg-accent-500/15 text-white'
                      : 'border-white/5 bg-cab-850/60 text-slate-300 hover:border-white/15 hover:bg-cab-800',
                  )}
                >
                  <Volume2 size={14} className={active ? 'text-accent-300' : 'text-slate-500'} />
                  <span className="min-w-0 flex-1">
                    <span className="block truncate text-xs font-semibold">{device.label}</span>
                    {device.deviceId === 'default' ? (
                      <span className="block text-[10px] text-slate-500">Salida predeterminada de Windows</span>
                    ) : device.deviceId === 'communications' ? (
                      <span className="block text-[10px] text-slate-500">Dispositivo de comunicaciones</span>
                    ) : null}
                  </span>
                  {active ? <Check size={15} className="shrink-0 text-accent-300" /> : null}
                </button>
              )
            })}
            {!devices.length && supported ? (
              <div className="p-4 text-center text-[11px] text-slate-500">
                No se detectaron salidas de audio. Conecta la tarjeta y pulsa «Refrescar».
              </div>
            ) : null}
          </div>
        </div>

        <footer className="shrink-0 space-y-2 border-t border-cab-700 bg-cab-950/70 px-4 py-3 text-[11px] leading-relaxed text-slate-400">
          <p>
            ChurchMedia reproduce por <strong className="text-slate-200">WASAPI</strong> (el audio estándar de
            Windows). La tarjeta elegida se usa solo para el multitrack; el resto de la aplicación sigue en la salida
            del sistema.
          </p>
          {asio?.installed ? (
            <div className="flex items-start gap-2 rounded-lg border border-sky-500/25 bg-sky-500/10 p-2.5 text-sky-200">
              <Settings2 size={14} className="mt-0.5 shrink-0" />
              <div className="min-w-0 flex-1">
                <p>
                  <strong>ASIO4ALL v2 detectado.</strong> ASIO4ALL es un driver ASIO, no una tarjeta de Windows, así que
                  no aparece en esta lista. Elige aquí la <strong>misma tarjeta física</strong> que ASIO4ALL controla
                  para reproducir por ella.
                </p>
                {asio.panelPath ? (
                  <button
                    type="button"
                    onClick={onOpenAsioPanel}
                    className="mt-1 inline-flex items-center gap-1 font-semibold text-sky-300 hover:text-sky-100"
                  >
                    <ExternalLink size={11} /> Abrir panel de ASIO4ALL
                  </button>
                ) : null}
              </div>
            </div>
          ) : (
            <p className="text-slate-500">
              ¿Usas ASIO4ALL? Configúralo en tu interfaz y elige aquí la tarjeta física correspondiente. Chromium no
              reproduce directamente por drivers ASIO.
            </p>
          )}
        </footer>
      </div>
    </div>
  )
}
