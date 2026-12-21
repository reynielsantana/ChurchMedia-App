import { useEffect, useState } from 'react'
import { Download, X } from 'lucide-react'
import type { UpdateInfo } from '../../shared/types'
import { Btn } from './ui'

const DISMISSED_KEY = 'cps-update-dismissed'

/**
 * Aviso discreto de actualización en la cabina. El proceso principal consulta
 * la página al arrancar y avisa por IPC si hay una versión más nueva; si el
 * operador lo cierra, no se repite para esa versión (una más nueva sí avisa).
 */
export function UpdateBanner() {
  const [update, setUpdate] = useState<UpdateInfo | null>(null)

  useEffect(() => {
    const show = (info: UpdateInfo | null) => {
      if (!info) return
      if (localStorage.getItem(DISMISSED_KEY) === info.version) return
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

  return (
    <div className="flex shrink-0 flex-wrap items-center gap-x-3 gap-y-1.5 border-b border-accent-500/40 bg-cab-900 px-3 py-2 text-xs text-slate-200">
      <span>
        <span className="font-semibold text-slate-100">
          Hay una actualización disponible: ChurchMedia {update.version}
        </span>
        {update.notas ? <span className="text-slate-400"> — {update.notas}</span> : null}
      </span>
      <span className="ml-auto flex items-center gap-1.5">
        <Btn
          variant="primary"
          className="h-8 px-3"
          onClick={() => void window.electronAPI.openExternal(update.url)}
        >
          <Download size={13} /> Descargar
        </Btn>
        <Btn variant="subtle" className="h-8 px-2" title="Cerrar aviso" onClick={dismiss}>
          <X size={14} />
        </Btn>
      </span>
    </div>
  )
}
