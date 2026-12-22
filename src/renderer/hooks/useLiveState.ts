import { useCallback, useEffect, useState } from 'react'
import { DEFAULT_TIMER } from '../../shared/timer'
import { DEFAULT_THEMES } from '../../shared/themes'
import type { LiveState } from '../../shared/types'
import { askRemotePin, remotePinHeaders } from '../remotePin'

const EMPTY: LiveState = {
  slide: null,
  background: null,
  textVisible: true,
  blackout: false,
  logoVisible: false,
  logoUrl: null,
  idleLogoEnabled: true,
  dualVersion: false,
  overlayStyle: 'shadow',
  fontSize: 4.6,
  fontFamily: 'Inter, system-ui, sans-serif',
  themes: {
    bible: { ...DEFAULT_THEMES.bible },
    lyrics: { ...DEFAULT_THEMES.lyrics },
    background: { ...DEFAULT_THEMES.background },
  },
  lyricsTransition: 'fade',
  lyricsLineEffect: 'rise',
  lyricsMotion: 'none',
  lyricsTransitionMs: 600,
  lyricsStaggerMs: 90,
  timer: { ...DEFAULT_TIMER },
  updatedAt: 0,
  revision: 0,
}

/** Se suscribe al estado emitido por el proceso principal (IPC en escritorio, SSE en web). */
export function useLiveState(screenId?: string) {
  const [live, setLive] = useState<LiveState>(EMPTY)
  const [ready, setReady] = useState(false)

  useEffect(() => {
    let mounted = true
    if (window.electronAPI) {
      void window.electronAPI.liveGet(screenId).then((state) => {
        if (mounted) {
          setLive(state)
          setReady(true)
        }
      })
      const unsubscribe = window.electronAPI.onLive((state) => {
        setLive(state)
        setReady(true)
      })
      return () => {
        mounted = false
        unsubscribe()
      }
    }
    // Control remoto / web: suscripción Server-Sent Events.
    const source = new EventSource('/live')
    source.onmessage = (event) => {
      if (!mounted) return
      try {
        setLive(JSON.parse(event.data) as LiveState)
        setReady(true)
      } catch {
        // Ignorar mensajes no válidos.
      }
    }
    source.onerror = () => {
      // EventSource reintenta automáticamente según la directiva "retry".
    }
    return () => {
      mounted = false
      source.close()
    }
  }, [screenId])

  const updateLive = useCallback((patch: Partial<LiveState>) => {
    if (window.electronAPI) {
      void window.electronAPI.liveSet(patch)
      return
    }
    // Control remoto / web: el estado viaja por el servidor local con el PIN
    // que trajo el QR. Si falta o cambió, se pide una vez y se reintenta.
    const send = () =>
      fetch('/live', {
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

  return { live, updateLive, ready }
}
