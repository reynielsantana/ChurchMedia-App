import { useCallback, useEffect, useRef, useState } from 'react'
import { CheckCircle2, Download, Loader2 } from 'lucide-react'
import type { WhisperProgress } from '../../shared/types'
import { Btn } from './ui'

export type EngineState = 'checking' | 'unsupported' | 'missing' | 'downloading' | 'ready' | 'error'

/**
 * Estado del motor de voz compartido por «Detectar letras» y «Seguir
 * lectura»: al abrir la función se comprueba si el motor está descargado y,
 * si falta, se ofrece la descarga única con botón y progreso visible.
 * Al completar la descarga llama a onReady para continuar el flujo solo.
 */
export function useWhisperEngine(onReady?: () => void) {
  const [state, setState] = useState<EngineState>('checking')
  const [progress, setProgress] = useState<WhisperProgress | null>(null)
  const [message, setMessage] = useState<string | null>(null)
  const onReadyRef = useRef(onReady)
  onReadyRef.current = onReady
  const readyFired = useRef(false)

  const markReady = useCallback(() => {
    setState('ready')
    setProgress(null)
    setMessage(null)
    if (!readyFired.current) {
      readyFired.current = true
      onReadyRef.current?.()
    }
  }, [])

  useEffect(() => {
    let cancelled = false
    const off = window.electronAPI.onWhisperProgress((p) => {
      if (cancelled) return
      if (p.phase === 'done') {
        markReady()
      } else if (p.phase === 'error') {
        setState('error')
        setMessage(p.message)
        setProgress(null)
      } else {
        setState('downloading')
        setProgress(p)
      }
    })
    window.electronAPI
      .whisperStatus()
      .then((status) => {
        if (cancelled) return
        if (!status.supported) {
          setState('unsupported')
          setMessage(status.message ?? 'Las funciones inteligentes no están disponibles en esta computadora.')
        } else if (status.ready) {
          // Ya estaba descargado: listo sin disparar la continuación automática.
          readyFired.current = true
          setState('ready')
        } else if (status.downloading) {
          setState('downloading')
        } else {
          setState('missing')
        }
      })
      .catch(() => {
        if (!cancelled) {
          setState('error')
          setMessage('No se pudo comprobar el motor de voz. Inténtalo de nuevo.')
        }
      })
    return () => {
      cancelled = true
      off()
    }
  }, [markReady])

  const download = useCallback(async () => {
    readyFired.current = false
    setState('downloading')
    setMessage(null)
    setProgress({ phase: 'binary', percent: 0, message: 'Descargando el motor de voz…' })
    try {
      const ensured = await window.electronAPI.whisperEnsure()
      if (ensured.ready) markReady()
      else {
        setState('error')
        setMessage(ensured.message ?? 'No se pudo descargar el motor de voz. Revisa tu conexión.')
        setProgress(null)
      }
    } catch {
      setState('error')
      setMessage('No se pudo descargar el motor de voz. Revisa tu conexión e inténtalo de nuevo.')
      setProgress(null)
    }
  }, [markReady])

  return { state, progress, message, download }
}

interface GateProps {
  engine: ReturnType<typeof useWhisperEngine>
  /** Qué pasará al terminar la descarga, p. ej. «y la detección empezará sola». */
  continueHint: string
}

/** Bloque visible del motor: explicación, tamaño, botón y progreso. */
export function WhisperEngineGate({ engine, continueHint }: GateProps) {
  const { state, progress, message, download } = engine
  if (state === 'ready') {
    return (
      <p className="flex items-center gap-1.5 text-[11px] text-emerald-300">
        <CheckCircle2 size={12} /> Motor de voz listo: trabaja sin internet.
      </p>
    )
  }
  return (
    <div className="flex flex-col gap-2 rounded-lg border border-cab-600 bg-cab-950 px-3 py-2.5">
      <p className="text-xs font-bold text-slate-100">Motor de voz</p>
      {state === 'checking' && (
        <p className="flex items-center gap-2 text-xs text-slate-300">
          <Loader2 size={13} className="animate-spin text-accent-400" /> Comprobando el motor de voz…
        </p>
      )}
      {state === 'unsupported' && <p className="text-xs leading-relaxed text-amber-300">{message}</p>}
      {(state === 'missing' || state === 'error') && (
        <>
          <p className="text-xs leading-relaxed text-slate-300">
            Para escuchar la voz, ChurchMedia descarga el motor una sola vez (unos 475 MB: el programa de
            reconocimiento y el modelo en español). Después trabaja 100% sin internet {continueHint}
          </p>
          {state === 'error' && message && <p className="text-xs leading-relaxed text-red-300">{message}</p>}
          <Btn variant="primary" className="h-9 text-xs" onClick={() => void download()}>
            <Download size={13} /> {state === 'error' ? 'Reintentar descarga del motor de voz' : 'Descargar motor de voz'}
          </Btn>
        </>
      )}
      {state === 'downloading' && (
        <>
          <p className="flex items-center gap-2 text-xs text-slate-200">
            <Loader2 size={13} className="animate-spin text-accent-400" />
            <span>{progress?.message ?? 'Descargando el motor de voz…'}</span>
          </p>
          <div className="h-2 overflow-hidden rounded bg-cab-800">
            <div
              className="h-full bg-accent-500 transition-all"
              style={{ width: `${Math.round((progress?.percent ?? 0) * 100)}%` }}
            />
          </div>
          <p className="text-[11px] text-slate-400">
            {Math.round((progress?.percent ?? 0) * 100)}% · descarga única de unos 475 MB, no cierres ChurchMedia.
          </p>
        </>
      )}
    </div>
  )
}
