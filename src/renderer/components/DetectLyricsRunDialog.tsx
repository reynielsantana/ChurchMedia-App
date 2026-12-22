import { useEffect, useMemo, useRef, useState } from 'react'
import { CheckCircle2, Loader2, Sparkles, Undo2, X } from 'lucide-react'
import { alignLyrics } from '../../shared/align'
import type { LyricCue, MultitrackProject, Song, WhisperProgress } from '../../shared/types'
import { uid } from '../../shared/utils'
import { stemToWav16k } from '../whisperAudio'
import { Btn, inputClass } from './ui'
import { useWhisperEngine, WhisperEngineGate } from './WhisperEngineGate'

interface Props {
  open: boolean
  project: MultitrackProject | null
  /** Canción vinculada al proyecto (project.songId), si existe en la biblioteca. */
  song: Song | null
  /** Biblioteca completa, para elegir la canción sin salir del diálogo. */
  songs: Song[]
  /** Canción elegida en el selector lateral «Nuevo desde canción»: ese selector
   *  solo actúa al crear el proyecto, así que un proyecto existente puede no
   *  tener songId aunque el usuario ya haya elegido la canción ahí. */
  suggestedSongId?: string
  /** Vincula la canción elegida al proyecto (songId; letra si no tenía cues). */
  onLinkSong?: (song: Song) => void
  onClose: () => void
  /** Aplica los cues detectados; devuelve función para deshacer. */
  onApply: (cues: LyricCue[]) => void
}

type Phase = 'choose' | 'working' | 'confirm' | 'done' | 'error'

/**
 * «Detectar letras»: escucha el stem de voz con Whisper local, alinea la
 * transcripción contra la letra de la biblioteca y coloca los cues.
 * La primera vez descarga el motor de voz (una sola vez, con progreso).
 */
export function DetectLyricsRunDialog({ open, project, song, songs, suggestedSongId, onLinkSong, onClose, onApply }: Props) {
  const [phase, setPhase] = useState<Phase>('choose')
  const [stemId, setStemId] = useState('')
  const [songId, setSongId] = useState('')
  const [progress, setProgress] = useState<WhisperProgress | null>(null)
  const [step, setStep] = useState('')
  const [error, setError] = useState<string | null>(null)
  const [result, setResult] = useState<{ placed: number; review: number; total: number } | null>(null)
  const pendingCues = useRef<LyricCue[] | null>(null)
  const previousCues = useRef<LyricCue[] | null>(null)
  const cancelled = useRef(false)
  const runRef = useRef<() => void>(() => {})
  const engine = useWhisperEngine(() => runRef.current())

  const stems = project?.stems ?? []
  const defaultStem = useMemo(
    () =>
      stems.find((s) => s.role === 'vocals') ??
      stems.find((s) => s.role === 'guide') ??
      stems.find((s) => /voz|vocal|guia|guía|lead/i.test(s.name)) ??
      stems[0],
    [stems],
  )

  const chosenSong = songs.find((item) => item.id === songId) ?? song

  useEffect(() => {
    if (!open) return
    cancelled.current = false
    setPhase('choose')
    setError(null)
    setResult(null)
    setProgress(null)
    setStep('')
    setStemId(defaultStem?.id ?? '')
    // Reconoce la canción vinculada o la elegida en el selector lateral.
    setSongId(song?.id ?? (songs.some((item) => item.id === suggestedSongId) ? suggestedSongId! : ''))
    // Solo al abrir.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open])

  if (!open) return null

  const existingTimes = project?.cues.filter((cue) => cue.startMs >= 0).length ?? 0

  const run = async () => {
    if (!project || !chosenSong) return
    if (project.songId !== chosenSong.id) onLinkSong?.(chosenSong)
    const stem = stems.find((s) => s.id === stemId) ?? defaultStem
    if (!stem) {
      setError('Carga primero los stems de la secuencia.')
      setPhase('error')
      return
    }
    setPhase('working')
    setError(null)
    const offProgress = window.electronAPI.onWhisperProgress((p) => {
      if (!cancelled.current) setProgress(p)
    })
    try {
      const status = await window.electronAPI.whisperStatus()
      if (!status.supported) throw new Error(status.message ?? 'Motor de voz no disponible.')
      if (!status.ready) {
        setStep('Preparando el motor de voz (descarga única)…')
        const ensured = await window.electronAPI.whisperEnsure()
        if (!ensured.ready) throw new Error(ensured.message ?? 'No se pudo preparar el motor de voz.')
      }
      if (cancelled.current) return
      setProgress(null)
      setStep(`Escuchando la pista «${stem.name}»… Esto puede tardar unos minutos según la computadora.`)
      const wav = await stemToWav16k(stem.url)
      const prompt = chosenSong.sections.flatMap((s) => s.lines).join(' ').slice(0, 500)
      const transcribed = await window.electronAPI.whisperTranscribe({ wav, prompt, wordTimes: true })
      if (!transcribed.ok) throw new Error(transcribed.error ?? 'No se pudo analizar el audio.')
      if (cancelled.current) return
      setStep('Colocando las letras en la secuencia…')
      // Sin cues en el proyecto, la letra sale de la canción elegida.
      const baseCues: LyricCue[] = project.cues.length
        ? project.cues
        : chosenSong.sections.flatMap((section) =>
            section.lines
              .map((line) => line.trim())
              .filter(Boolean)
              .map((text) => ({ id: uid('cue-'), lineIndex: 0, text, sectionLabel: section.label, startMs: -1 })),
          ).map((cue, index) => ({ ...cue, lineIndex: index }))
      previousCues.current = baseCues
      const lines = baseCues.map((cue) => cue.text)
      const aligned = alignLyrics(lines, transcribed.words)
      const cues = baseCues.map((cue, index) => {
        const found = aligned[index]
        return found && found.startMs !== null
          ? { ...cue, startMs: found.startMs, endMs: undefined }
          : { ...cue, startMs: -1, endMs: undefined }
      })
      const placed = aligned.filter((a) => a.startMs !== null).length
      pendingCues.current = cues
      setResult({ placed, review: lines.length - placed, total: lines.length })
      if (existingTimes > 0) {
        setPhase('confirm')
      } else {
        apply()
      }
    } catch (err) {
      if (cancelled.current) return
      setError(err instanceof Error ? err.message : 'Algo salió mal al detectar las letras.')
      setPhase('error')
    } finally {
      offProgress()
    }
  }

  runRef.current = () => {
    if (open && chosenSong && stems.length > 0) void run()
  }

  const apply = () => {
    if (!project || !pendingCues.current) return
    if (!previousCues.current) previousCues.current = project.cues
    onApply(pendingCues.current)
    setPhase('done')
  }

  const undo = () => {
    if (previousCues.current) onApply(previousCues.current)
    onClose()
  }

  const close = () => {
    cancelled.current = true
    onClose()
  }

  return (
    <div className="fixed inset-0 z-[60] flex items-center justify-center bg-black/80 p-3" onClick={close}>
      <div
        className="flex w-full max-w-md flex-col overflow-hidden rounded-xl border border-cab-600 bg-cab-900 shadow-2xl"
        onClick={(event) => event.stopPropagation()}
      >
        <header className="flex shrink-0 items-center gap-2 border-b border-cab-700 bg-cab-950 px-4 py-3">
          <Sparkles size={16} className="text-accent-400" />
          <div className="min-w-0 flex-1">
            <div className="text-sm font-bold text-white">Detectar letras</div>
            <div className="truncate text-xs text-slate-400">
              {chosenSong ? `${chosenSong.title} · ` : ''}los tiempos se colocan solos, tú los revisas
            </div>
          </div>
          <Btn className="h-8 px-2" onClick={close} title="Cerrar">
            <X size={14} />
          </Btn>
        </header>

        <div className="flex flex-col gap-3 p-4">
          {phase === 'choose' && (
            <>
              <label className="flex flex-col gap-1 text-xs text-slate-300">
                Canción de la biblioteca (su letra)
                <select
                  className={inputClass}
                  value={chosenSong?.id ?? ''}
                  onChange={(event) => {
                    setSongId(event.target.value)
                    const picked = songs.find((item) => item.id === event.target.value)
                    if (picked) onLinkSong?.(picked)
                  }}
                >
                  <option value="">Elige la canción…</option>
                  {songs.map((item) => (
                    <option key={item.id} value={item.id}>
                      {item.title}
                    </option>
                  ))}
                </select>
              </label>
              {!chosenSong && (
                <p className="text-xs leading-relaxed text-amber-300">
                  {songs.length
                    ? 'Elige la canción de la biblioteca para este proyecto: la detección usa su letra.'
                    : 'La biblioteca no tiene canciones todavía: agrega primero la canción con su letra.'}
                </p>
              )}
              {stems.length === 0 && (
                <p className="text-xs leading-relaxed text-amber-300">Carga primero los stems de la secuencia.</p>
              )}
              <label className="flex flex-col gap-1 text-xs text-slate-300">
                Pista donde se escucha la voz
                <select
                  className={inputClass}
                  value={stemId}
                  onChange={(event) => setStemId(event.target.value)}
                >
                  {stems.map((stem) => (
                    <option key={stem.id} value={stem.id}>
                      {stem.name}
                      {stem.role === 'vocals' ? ' (voz)' : stem.role === 'guide' ? ' (guía)' : ''}
                    </option>
                  ))}
                </select>
              </label>
              <p className="text-xs leading-relaxed text-slate-400">
                Con la pista de voz sola el resultado es mucho mejor que con la mezcla completa.
              </p>
              <WhisperEngineGate engine={engine} continueHint="y la detección empezará sola." />
              <Btn
                variant="primary"
                className="h-9 text-xs"
                title={engine.state === 'ready' ? undefined : 'Primero descarga el motor de voz'}
                disabled={!chosenSong || stems.length === 0 || engine.state !== 'ready'}
                onClick={() => void run()}
              >
                <Sparkles size={13} /> Detectar letras
              </Btn>
            </>
          )}

          {phase === 'working' && (
            <>
              <div className="flex items-center gap-2 text-xs text-slate-200">
                <Loader2 size={14} className="animate-spin text-accent-400" />
                <span>{progress?.message ?? step}</span>
              </div>
              {progress && progress.phase !== 'done' && (
                <div className="h-2 overflow-hidden rounded bg-cab-800">
                  <div
                    className="h-full bg-accent-500 transition-all"
                    style={{ width: `${Math.round(progress.percent * 100)}%` }}
                  />
                </div>
              )}
              {progress && <div className="text-[11px] text-slate-400">{Math.round(progress.percent * 100)}%</div>}
              <p className="text-[11px] leading-relaxed text-slate-500">
                Puedes seguir usando el programa; no cierres ChurchMedia mientras analiza.
              </p>
            </>
          )}

          {phase === 'confirm' && result && (
            <>
              <p className="text-xs leading-relaxed text-slate-200">
                Se localizaron <strong className="text-white">{result.placed} de {result.total} líneas</strong>.
                Este proyecto ya tiene {existingTimes} tiempos colocados: al aplicar se reemplazan (podrás deshacer).
              </p>
              <div className="flex gap-2">
                <Btn variant="primary" className="h-9 flex-1 text-xs" onClick={apply}>
                  Aplicar tiempos
                </Btn>
                <Btn className="h-9 flex-1 text-xs" onClick={close}>
                  Cancelar
                </Btn>
              </div>
            </>
          )}

          {phase === 'done' && result && (
            <>
              <div className="flex items-start gap-2 text-xs leading-relaxed text-slate-200">
                <CheckCircle2 size={15} className="mt-0.5 shrink-0 text-emerald-400" />
                <span>
                  Listo: <strong className="text-white">{result.placed} de {result.total} líneas</strong> quedaron
                  colocadas en la secuencia
                  {result.review > 0
                    ? ` y ${result.review} quedaron sin tiempo para que las revises y las marques a mano.`
                    : '.'}{' '}
                  Reproduce la secuencia y ajusta lo que haga falta.
                </span>
              </div>
              <div className="flex gap-2">
                <Btn variant="primary" className="h-9 flex-1 text-xs" onClick={close}>
                  Revisar en la secuencia
                </Btn>
                <Btn className="h-9 text-xs" onClick={undo} title="Volver a los tiempos anteriores">
                  <Undo2 size={13} /> Deshacer
                </Btn>
              </div>
            </>
          )}

          {phase === 'error' && (
            <>
              <p className="text-xs leading-relaxed text-red-300">{error}</p>
              <div className="flex gap-2">
                <Btn variant="primary" className="h-9 flex-1 text-xs" onClick={() => setPhase('choose')}>
                  Intentar de nuevo
                </Btn>
                <Btn className="h-9 flex-1 text-xs" onClick={close}>
                  Cerrar
                </Btn>
              </div>
            </>
          )}
        </div>
      </div>
    </div>
  )
}
