import { useEffect, useState } from 'react'

/** Versión real de la app (app.getVersion en el proceso principal). Vacía fuera de Electron. */
export function useAppVersion(): string {
  const [version, setVersion] = useState('')
  useEffect(() => {
    if (!window.electronAPI?.appVersion) return
    let alive = true
    window.electronAPI.appVersion()
      .then((v) => { if (alive && v) setVersion(v) })
      .catch(() => { /* sin versión visible si IPC falla */ })
    return () => { alive = false }
  }, [])
  return version
}
