import { useEffect, useState } from 'react'
import { TriangleAlert, X } from 'lucide-react'
import type { DataRecoveryInfo } from '../../shared/types'

/**
 * Aviso visible en la cabina cuando al arrancar el archivo de datos estaba
 * dañado: o se restauró un respaldo automático, o el archivo se conservó
 * renombrado para rescate. Nunca en silencio.
 */
export function DataRecoveryBanner() {
  const [recovery, setRecovery] = useState<DataRecoveryInfo | null>(null)

  useEffect(() => {
    void window.electronAPI
      .storeRecovery()
      .then(setRecovery)
      .catch(() => undefined)
  }, [])

  if (!recovery) return null

  return (
    <div className="flex shrink-0 flex-wrap items-center gap-x-3 gap-y-1.5 border-b border-amber-500/40 bg-cab-900 px-3 py-2 text-xs text-slate-200">
      <TriangleAlert size={15} className="shrink-0 text-amber-400" />
      <span>
        {recovery.kind === 'restored' ? (
          <>
            <span className="font-semibold text-slate-100">Se restauraron tus datos desde un respaldo automático.</span>{' '}
            El archivo principal estaba dañado; se recuperó la copia {recovery.backupName}. Revisa que no falte lo último que agregaste.
          </>
        ) : (
          <>
            <span className="font-semibold text-slate-100">El archivo de datos estaba dañado y no había respaldo válido.</span>{' '}
            Se conservó como {recovery.preservedName ?? 'archivo renombrado'} en la carpeta de datos para intentar rescatarlo, y el programa arrancó con datos nuevos.
          </>
        )}
      </span>
      <button
        type="button"
        aria-label="Cerrar aviso"
        title="Cerrar aviso"
        onClick={() => setRecovery(null)}
        className="ml-auto flex min-h-9 min-w-9 items-center justify-center rounded-lg text-slate-400 hover:bg-cab-800 hover:text-slate-100"
      >
        <X size={15} />
      </button>
    </div>
  )
}
