import { useCallback, useEffect, useState } from 'react'
import type { StageMessage } from '../../shared/types'
import { askRemotePin, remotePinHeaders } from '../remotePin'

const EMPTY: StageMessage = { text: '', visible: false, updatedAt: 0 }

/**
 * Mensaje privado a la tarima. Canal separado del estado en vivo: solo lo
 * usan la cabina y el monitor de escenario. En web, la escritura exige el
 * PIN del control remoto (igual que POST /live).
 */
export function useStageMessage() {
  const [message, setMessage] = useState<StageMessage>(EMPTY)

  useEffect(() => {
    let mounted = true
    if (window.electronAPI) {
      void window.electronAPI.stageMessageGet().then((current) => {
        if (mounted) setMessage(current)
      })
      const unsubscribe = window.electronAPI.onStageMessage((next) => setMessage(next))
      return () => {
        mounted = false
        unsubscribe()
      }
    }
    const source = new EventSource('/stage-message')
    source.onmessage = (event) => {
      if (!mounted) return
      try {
        setMessage(JSON.parse(event.data) as StageMessage)
      } catch {
        // Ignorar mensajes no válidos.
      }
    }
    return () => {
      mounted = false
      source.close()
    }
  }, [])

  const updateStageMessage = useCallback((patch: Partial<StageMessage>) => {
    if (window.electronAPI) {
      void window.electronAPI.stageMessageSet(patch).then(setMessage)
      return
    }
    const send = () =>
      fetch('/stage-message', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', ...remotePinHeaders() },
        body: JSON.stringify(patch),
      })
    void send()
      .then(async (response) => {
        if (response.status === 401 && askRemotePin()) await send()
      })
      .catch(() => {
        // Sin conexión: se ignora.
      })
  }, [])

  return { message, updateStageMessage }
}
