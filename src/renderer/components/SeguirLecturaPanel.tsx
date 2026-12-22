import { useEffect, useRef, useState } from 'react'
import { Ear, Loader2, Mic, Square, X } from 'lucide-react'
import { matchPassage } from '../../shared/align'
import { encodeWav16k } from '../whisperAudio'
import { Btn, inputClass } from './ui'
import { useWhisperEngine, WhisperEngineGate } from './WhisperEngineGate'

interface Props {
  /** Textos de los versículos del capítulo abierto, en orden. */
  verseTexts: string[]
  /** Versículo actual (1-based). */
  currentVerse: number
  /** Avanza la selección y la proyección al versículo indicado (1-based). */
  onGoToVerse: (verse: number) => void
  /** Pasa al capítulo siguiente, versículo 1. */
  onNextChapter: () => void
  /** Cambia cuando el operador mueve algo a mano: pausa el seguimiento. */
  manualNonce: number
  onClose: () => void
}

const MIC_KEY = 'cps-seguir-lectura-mic'
const MANUAL_PAUSE_MS = 8000

/**
 * «Seguir lectura»: escucha la lectura bíblica con Whisper local y avanza el
 * versículo proyectado solo cuando la coincidencia es clara. El operador
 * siempre manda: cualquier movimiento manual pausa el seguimiento unos
 * segundos y el botón Detener lo apaga al instante.
 */
export function SeguirLecturaPanel({
  verseTexts,
  currentVerse,
  onGoToVerse,
  onNextChapter,
  manualNonce,
  onClose,
}: Props) {
  const [devices, setDevices] = useState<MediaDeviceInfo[]>([])
  const [deviceId, setDeviceId] = useState(() => localStorage.getItem(MIC_KEY) ?? '')
  const [listening, setListening] = useState(false)
  const [preparing, setPreparing] = useState(false)
  const [confidence, setConfidence] = useState<number | null>(null)
  const [heard, setHeard] = useState('')
  const [error, setError] = useState<string | null>(null)
  const [pausedUntil, setPausedUntil] = useState(0)

  const streamRef = useRef<MediaStream | null>(null)
  const ctxRef = useRef<AudioContext | null>(null)
  const bufferRef = useRef<Float32Array[]>([])
  const bufferedSamples = useRef(0)
  const speechSamples = useRef(0)
  const busyRef = useRef(false)
  const stoppedRef = useRef(true)
  const stateRef = useRef({ verseTexts, currentVerse, onGoToVerse, onNextChapter, pausedUntil })
  stateRef.current = { verseTexts, currentVerse, onGoToVerse, onNextChapter, pausedUntil }
  const lastChapterHits = useRef(0)
  const startRef = useRef<() => void>(() => {})
  const engine = useWhisperEngine(() => startRef.current())

  // Movimiento manual del operador: pausa el seguimiento unos segundos.
  const firstNonce = useRef(manualNonce)
  useEffect(() => {
    if (manualNonce === firstNonce.current) return
    setPausedUntil(Date.now() + MANUAL_PAUSE_MS)
  }, [manualNonce])

  useEffect(() => {
    let cancelled = false
    navigator.mediaDevices
      ?.enumerateDevices()
      .then((all) => {
        if (!cancelled) setDevices(all.filter((d) => d.kind === 'audioinput'))
      })
      .catch(() => {})
    return () => {
      cancelled = true
      stop()
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [])

  const stop = () => {
    stoppedRef.current = true
    streamRef.current?.getTracks().forEach((track) => track.stop())
    streamRef.current = null
    void ctxRef.current?.close().catch(() => {})
    ctxRef.current = null
    bufferRef.current = []
    bufferedSamples.current = 0
    speechSamples.current = 0
    setListening(false)
    setConfidence(null)
  }

  const flush = async () => {
    if (busyRef.current || bufferedSamples.current < 16000 * 1.5) return
    // Ventana de ~8 s con solape: se transcribe todo lo acumulado pero se
    // conservan los últimos ~4 s para la próxima ventana, así ninguna frase
    // queda partida en dos mitades ininteligibles (con ventanas de 4 s sin
    // solape la transcripción real salía cortada y no avanzaba).
    const chunks = bufferRef.current
    const total = bufferedSamples.current
    const keepSamples = Math.min(total, 16000 * 4)
    const kept: Float32Array[] = []
    let keptTotal = 0
    for (let i = chunks.length - 1; i >= 0 && keptTotal < keepSamples; i--) {
      kept.unshift(chunks[i])
      keptTotal += chunks[i].length
    }
    bufferRef.current = kept
    bufferedSamples.current = keptTotal
    speechSamples.current = 0
    const samples = new Float32Array(total)
    let offset = 0
    for (const chunk of chunks) {
      samples.set(chunk, offset)
      offset += chunk.length
    }
    busyRef.current = true
    try {
      const state0 = stateRef.current
      const prompt = state0.verseTexts
        .slice(state0.currentVerse - 1, state0.currentVerse + 2)
        .join(' ')
        .slice(0, 500)
      const result = await window.electronAPI.whisperTranscribe({ wav: encodeWav16k(samples), prompt })
      if (stoppedRef.current) return
      if (!result.ok) {
        setError(result.error ?? 'No se pudo analizar el audio.')
        return
      }
      const text = result.words.map((w) => w.text).join(' ').trim()
      if (!text) return
      setHeard(text)
      const state = stateRef.current
      if (Date.now() < state.pausedUntil) return // el operador mandó hace poco
      const match = matchPassage(state.verseTexts, text, state.currentVerse - 1)
      setConfidence(match ? match.confidence : 0)
      if (!match || match.confidence < 0.55) return // si duda, no avanza
      const targetVerse = match.verseIndex + 1
      if (targetVerse > state.currentVerse) {
        lastChapterHits.current = 0
        state.onGoToVerse(targetVerse)
      } else if (
        targetVerse === state.currentVerse &&
        state.currentVerse >= state.verseTexts.length &&
        match.confidence >= 0.75
      ) {
        // Ya va por el último versículo y sigue leyendo: al siguiente capítulo.
        lastChapterHits.current += 1
        if (lastChapterHits.current >= 2) {
          lastChapterHits.current = 0
          state.onNextChapter()
        }
      }
    } catch {
      if (!stoppedRef.current) setError('No se pudo analizar el audio. Revisa el micrófono.')
    } finally {
      busyRef.current = false
    }
  }

  const start = async () => {
    setError(null)
    setPreparing(true)
    try {
      const status = await window.electronAPI.whisperStatus()
      if (!status.supported) throw new Error(status.message ?? 'Motor de voz no disponible.')
      if (!status.ready) {
        const ensured = await window.electronAPI.whisperEnsure()
        if (!ensured.ready) throw new Error(ensured.message ?? 'No se pudo preparar el motor de voz.')
      }
      if (!navigator.mediaDevices?.getUserMedia) {
        throw new Error('Esta computadora no tiene micrófono disponible.')
      }
      const stream = await navigator.mediaDevices.getUserMedia({
        audio: deviceId
          ? { deviceId: { exact: deviceId }, echoCancellation: true, noiseSuppression: true, autoGainControl: true }
          : { echoCancellation: true, noiseSuppression: true, autoGainControl: true },
      })
      streamRef.current = stream
      // Tras el permiso ya se ven los nombres reales de las entradas.
      const all = await navigator.mediaDevices.enumerateDevices().catch(() => [])
      setDevices(all.filter((d) => d.kind === 'audioinput'))
      const ctx = new AudioContext({ sampleRate: 16000 })
      ctxRef.current = ctx
      const source = ctx.createMediaStreamSource(stream)
      const processor = ctx.createScriptProcessor(4096, 1, 1)
      processor.onaudioprocess = (event) => {
        if (stoppedRef.current) return
        const data = event.inputBuffer.getChannelData(0)
        bufferRef.current.push(new Float32Array(data))
        bufferedSamples.current += data.length
        let energy = 0
        for (let i = 0; i < data.length; i += 4) energy += data[i] * data[i]
        const rms = Math.sqrt(energy / (data.length / 4))
        if (rms > 0.012) speechSamples.current += data.length
        const seconds = bufferedSamples.current / 16000
        const speechSeconds = speechSamples.current / 16000
        // Transcribe cada ~4 s de voz nueva sobre una ventana de ~8 s.
        if ((speechSeconds >= 4 && seconds >= 6) || seconds >= 9) void flush()
        // Silencio largo sin voz: descarta para no acumular.
        if (seconds > 12 && speechSeconds < 0.5) {
          bufferRef.current = []
          bufferedSamples.current = 0
          speechSamples.current = 0
        }
      }
      source.connect(processor)
      processor.connect(ctx.destination)
      stoppedRef.current = false
      setListening(true)
    } catch (err) {
      stop()
      const name = err instanceof Error ? err.name : ''
      setError(
        name === 'NotAllowedError'
          ? 'Permiso de micrófono denegado. Actívalo para ChurchMedia e inténtalo de nuevo.'
          : name === 'NotFoundError'
            ? 'No se encontró micrófono. Conecta uno o elige la salida de la consola.'
            : err instanceof Error
              ? err.message
              : 'No se pudo iniciar la escucha.',
      )
    } finally {
      setPreparing(false)
    }
  }

  startRef.current = () => {
    if (!listening) void start()
  }

  const paused = Date.now() < pausedUntil

  return (
    <div className="flex shrink-0 flex-col gap-2 border-b border-cab-700 bg-cab-900 px-3 py-2">
      <div className="flex flex-wrap items-center gap-2">
        <Ear size={14} className={listening ? 'animate-pulse text-emerald-400' : 'text-accent-400'} />
        <span className="text-xs font-bold text-slate-100">Seguir lectura</span>
        <span className="text-[11px] text-slate-400">
          {listening
            ? paused
              ? 'En pausa: moviste algo a mano, retoma en unos segundos'
              : 'Escuchando… avanza solo si está seguro'
            : 'Escucha la lectura y avanza los versículos solo'}
        </span>
        <div className="ml-auto flex items-center gap-1.5">
          <select
            className={`${inputClass} h-8 w-[190px] text-[11px]`}
            value={deviceId}
            disabled={listening}
            onChange={(event) => {
              setDeviceId(event.target.value)
              localStorage.setItem(MIC_KEY, event.target.value)
            }}
            title="Entrada de audio: idealmente una salida de la consola de sonido"
          >
            <option value="">Micrófono predeterminado</option>
            {devices.map((device, index) => (
              <option key={device.deviceId} value={device.deviceId}>
                {device.label || `Entrada ${index + 1}`}
              </option>
            ))}
          </select>
          {listening ? (
            <Btn className="h-8 text-xs" onClick={stop} title="Detener el seguimiento">
              <Square size={12} /> Detener
            </Btn>
          ) : (
            <Btn
              variant="primary"
              className="h-8 text-xs"
              disabled={preparing || engine.state !== 'ready'}
              onClick={() => void start()}
              title={engine.state === 'ready' ? 'Empezar a escuchar la lectura' : 'Primero descarga el motor de voz'}
            >
              {preparing ? <Loader2 size={12} className="animate-spin" /> : <Mic size={12} />}
              {preparing ? 'Preparando…' : 'Escuchar'}
            </Btn>
          )}
          <Btn
            className="h-8 px-2"
            onClick={() => {
              stop()
              onClose()
            }}
            title="Cerrar Seguir lectura"
          >
            <X size={12} />
          </Btn>
        </div>
      </div>
      {listening && (
        <div className="flex items-center gap-2 text-[11px] text-slate-400">
          <span className="shrink-0">Confianza</span>
          <div className="h-1.5 w-32 overflow-hidden rounded bg-cab-800">
            <div
              className={`h-full transition-all ${(confidence ?? 0) >= 0.55 ? 'bg-emerald-400' : 'bg-amber-400'}`}
              style={{ width: `${Math.round((confidence ?? 0) * 100)}%` }}
            />
          </div>
          <span className="min-w-0 flex-1 truncate italic">{heard ? `“${heard}”` : 'Esperando la lectura…'}</span>
        </div>
      )}
      <WhisperEngineGate engine={engine} continueHint="y la escucha empezará sola." />
      {error && <p className="text-[11px] leading-relaxed text-red-300">{error}</p>}
      <p className="text-[11px] leading-relaxed text-slate-500">
        Funciona mejor con audio limpio de la consola de sonido que con el micrófono de la laptop. Si duda, no avanza:
        tú siempre mandas.
      </p>
    </div>
  )
}
