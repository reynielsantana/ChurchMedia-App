import { useEffect, useState } from 'react'
import { Download, RefreshCw, X } from 'lucide-react'
import type { UpdateInfo } from '../../shared/types'
import { Btn } from './ui'

const DISMISSED_KEY = 'cps-update-dismissed'

/**
 * Aviso discreto de actualización en la cabina. En Windows ofrece actualizar
 * desde el programa (descarga con progreso y reinicio para instalar); en Mac
 * y ante cualquier fallo, descarga manual desde la página. Si el operador lo
 * cierra, no se repite para esa versión (una más nueva sí avisa).
 */
export function UpdateBanner() {
  const [update, setUpdate] = useState<UpdateInfo | null>(null)

  useEffect(() => {
    const show = (info: UpdateInfo | null) => {
      if (!info) return
      // El cierre solo silencia el aviso inicial; si ya está descargando o
      // lista para reiniciar, el estado se muestra siempre.
      if (info.phase === 'available' && localStorage.getItem(DISMISSED_KEY) === info.version) return
      setUpdate(info)
    }
    const unsubscribe = window.electronAPI.onUpdateAvailable(show)
    // Por si el aviso llegó antes de que la cabina montara.
    void window.electronAPI.updateGet().then(show).catch(() => undefined)
    return unsubscribe
  }, [])

  if (!update) return null

  const dismiss = () => {
    localStorage.setItem(DISMISSED_KEY, update.version)
    setUpdate(null)
  }

  const manualButton = (
    <Btn
      variant="primary"
      className="h-8 px-3"
      onClick={() => void window.electronAPI.openExternal(update.url)}
    >
      <Download size={13} /> Descargar
    </Btn>
  )

  return (
    <div className="flex shrink-0 flex-wrap items-center gap-x-3 gap-y-1.5 border-b border-accent-500/40 bg-cab-900 px-3 py-2 text-xs text-slate-200">
      <span>
        {update.phase === 'downloading' ? (
          <span className="font-semibold text-slate-100">
            Descargando ChurchMedia {update.version}… {update.percent ?? 0}%
          </span>
        ) : update.phase === 'ready' ? (
          <span className="font-semibold text-slate-100">
            ChurchMedia {update.version} ya se descargó. Reinicia para instalarla.
          </span>
        ) : update.phase === 'error' ? (
          <span className="font-semibold text-slate-100">{update.error}</span>
        ) : (
          <>
            <span className="font-semibold text-slate-100">
              Hay una actualización disponible: ChurchMedia {update.version}
            </span>
            {update.notas ? <span className="text-slate-400"> — {update.notas}</span> : null}
          </>
        )}
      </span>
      {update.phase === 'downloading' ? (
        <span className="h-1.5 w-40 overflow-hidden rounded bg-cab-700" aria-hidden="true">
          <span
            className="block h-full bg-accent-500 transition-[width]"
            style={{ width: `${update.percent ?? 0}%` }}
          />
        </span>
      ) : null}
      <span className="ml-auto flex items-center gap-1.5">
        {update.phase === 'available' && update.auto ? (
          <Btn
            variant="primary"
            className="h-8 px-3"
            onClick={() => void window.electronAPI.updateDownload()}
          >
            <Download size={13} /> Actualizar ahora
          </Btn>
        ) : update.phase === 'ready' ? (
          <Btn
            variant="primary"
            className="h-8 px-3"
            onClick={() => void window.electronAPI.updateInstall()}
          >
            <RefreshCw size={13} /> Reiniciar e instalar
          </Btn>
        ) : update.phase === 'downloading' ? null : (
          manualButton
        )}
        {update.phase === 'downloading' ? null : (
          <Btn variant="subtle" className="h-8 px-2" title="Cerrar aviso" onClick={dismiss}>
            <X size={14} />
          </Btn>
        )}
      </span>
    </div>
  )
}
