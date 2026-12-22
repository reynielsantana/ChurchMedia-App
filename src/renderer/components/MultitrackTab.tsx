import { useCallback, useEffect, useMemo, useRef, useState, useSyncExternalStore } from 'react'
import type { PointerEvent as ReactPointerEvent, ReactNode } from 'react'
import {
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  ChevronUp,
  Crosshair,
  Flag,
  FolderOpen,
  Grid3x3,
  ListMusic,
  Lock,
  Magnet,
  Music2,
  PanelBottom,
  PanelLeft,
  Pause,
  Play,
  Plus,
  RefreshCw,
  Ruler,
  SkipBack,
  SkipForward,
  SlidersHorizontal,
  Sparkles,
  Square,
  Timer,
  Trash2,
  Upload,
  Volume2,
  Wand2,
  Wifi,
  X,
  ZoomIn,
  ZoomOut,
} from 'lucide-react'
import { packSong } from '../../shared/slides'
import type {
  AsioInfo,
  LyricCue,
  MultitrackCue,
  MultitrackLink,
  MultitrackProject,
  MultitrackRole,
  MultitrackShow,
  MultitrackStem,
  Slide,
} from '../../shared/types'
import { uid } from '../../shared/utils'
import { useApp } from '../context/AppContext'
import { computeOnsets, computePeaksAsync, MultitrackEngine, snapToOnset } from '../multitrack/engine'
import { describeAudioOutputError, listAudioOutputs, supportsOutputRouting } from '../multitrack/audioOutput'
import type { AudioOutputOption } from '../multitrack/audioOutput'
import { AudioOutputDialog } from './AudioOutputDialog'
import { DetectarLetrasDialog } from './DetectarLetrasDialog'
import { DetectLyricsRunDialog } from './DetectLyricsRunDialog'
import { Btn, cx, Field, inputClass } from './ui'

interface Props {
  onSend: (slide: Slide) => void
  /** false cuando otra sección está visible: el audio sigue, pero sin atajos globales. */
  active?: boolean
}

type DockTab = 'mixer' | 'lyrics' | 'show'
type BrowserTab = 'projects' | 'shows' | 'network'

const DEFAULT_MULTITRACK_LINK: MultitrackLink = { enabled: false, url: '', token: '', localProjection: true }

interface CueLike {
  lineIndex: number
  text: string
  sectionLabel: string
  startMs: number
}

const ROLE: Record<MultitrackRole, { label: string; hex: string; chip: string }> = {
  music: { label: 'Música', hex: '#38bdf8', chip: 'border-sky-500/30 bg-sky-500/10 text-sky-300' },
  vocals: { label: 'Voz', hex: '#34d399', chip: 'border-emerald-500/30 bg-emerald-500/10 text-emerald-300' },
  click: { label: 'Click', hex: '#fbbf24', chip: 'border-amber-500/30 bg-amber-500/10 text-amber-300' },
  guide: { label: 'Guía', hex: '#e879f9', chip: 'border-fuchsia-500/30 bg-fuchsia-500/10 text-fuchsia-300' },
  other: { label: 'Otro', hex: '#94a3b8', chip: 'border-slate-500/30 bg-slate-500/10 text-slate-300' },
}

/** Datos antiguos o editados a mano pueden traer un rol desconocido. */
const roleOf = (role: MultitrackRole) => ROLE[role] ?? ROLE.other

const tbtn =
  'flex h-7 w-7 shrink-0 items-center justify-center rounded-[3px] border border-transparent text-slate-400 transition hover:border-white/10 hover:bg-white/10 hover:text-white disabled:opacity-30'
const ttbtn =
  'flex h-5 w-5 shrink-0 items-center justify-center rounded-[3px] border border-transparent text-slate-400 transition hover:border-white/10 hover:bg-white/10 hover:text-white disabled:opacity-30'
const miniInput =
  'h-5 rounded border border-black/50 bg-[#0d0f11] px-1 text-[11px] text-slate-200 outline-none focus:border-accent-500'

function guessRole(name: string): MultitrackRole {
  if (/click|metr[oó]nomo|metronome/i.test(name)) return 'click'
  if (/gu[ií]a|guide|referencia/i.test(name)) return 'guide'
  if (/voz|vocal|lead|coro|voice/i.test(name)) return 'vocals'
  if (/bater|drum|bajo|bass|guitar|guitarra|piano|keys|teclado|pad|synth/i.test(name)) return 'music'
  return 'other'
}

function formatTime(ms: number): string {
  if (!Number.isFinite(ms) || ms < 0) ms = 0
  const total = Math.floor(ms / 1000)
  const minutes = Math.floor(total / 60)
  const seconds = total % 60
  const tenths = Math.floor((ms % 1000) / 100)
  return `${minutes}:${String(seconds).padStart(2, '0')}.${tenths}`
}

function formatClock(ms: number): string {
  if (!Number.isFinite(ms) || ms < 0) ms = 0
  const total = Math.floor(ms / 1000)
  return `${Math.floor(total / 60)}:${String(total % 60).padStart(2, '0')}`
}

function formatBars(ms: number, bpm: number): string {
  const beats = Math.max(0, ms / 1000) * (Math.max(30, bpm) / 60)
  const bar = Math.floor(beats / 4) + 1
  const beat = Math.floor(beats % 4) + 1
  const tick = Math.floor((beats % 1) * 100)
  return `${bar}.${beat}.${String(tick).padStart(2, '0')}`
}

function dbLabel(gain: number): string {
  if (gain <= 0.0001) return '-∞'
  const db = 20 * Math.log10(gain)
  return `${db >= 0 ? '+' : ''}${db.toFixed(1)}`
}

function flattenSong(project: MultitrackProject, song: { sections: Array<{ label: string; lines: string[] }> }): LyricCue[] {
  const cues: LyricCue[] = []
  for (const section of song.sections) {
    for (const raw of section.lines) {
      const text = raw.trim()
      if (!text) continue
      cues.push({
        id: uid('cue-'),
        lineIndex: cues.length,
        text,
        sectionLabel: section.label,
        startMs: project.cues[cues.length]?.startMs ?? -1,
      })
    }
  }
  return cues
}

/* --------------------------- estado del transporte ------------------------ */

interface TransportSnapshot {
  positionMs: number
  meter: number
  stems: Record<string, number>
}

/**
 * Posición y niveles viven fuera de React: durante la reproducción cambian 20
 * veces por segundo y re-renderizar toda la mesa (con decenas de pistas) es lo
 * que trababa la interfaz. Solo se suscriben los medidores y el cursor.
 */
const transportStore = {
  snapshot: { positionMs: 0, meter: 0, stems: {} } as TransportSnapshot,
  listeners: new Set<() => void>(),
  set(patch: Partial<TransportSnapshot>) {
    transportStore.snapshot = { ...transportStore.snapshot, ...patch }
    for (const listener of transportStore.listeners) listener()
  },
  subscribe(listener: () => void) {
    transportStore.listeners.add(listener)
    return () => {
      transportStore.listeners.delete(listener)
    }
  },
}

const useTransportPosition = (): number =>
  useSyncExternalStore(transportStore.subscribe, () => transportStore.snapshot.positionMs)

const useMasterMeter = (): number =>
  useSyncExternalStore(transportStore.subscribe, () => transportStore.snapshot.meter)

const useStemMeter = (id: string): number =>
  useSyncExternalStore(transportStore.subscribe, () => transportStore.snapshot.stems[id] ?? 0)

/** Índice de la línea que corresponde a un instante de reproducción. */
function cueIndexAt(project: MultitrackProject | null, timeMs: number): number {
  if (!project) return -1
  let index = -1
  for (let i = 0; i < project.cues.length; i++) {
    const cue = project.cues[i]
    if (cue.startMs >= 0 && cue.startMs <= timeMs) index = i
    else if (cue.startMs > timeMs) break
  }
  return index
}

/* --------------------------- piezas de interfaz --------------------------- */

function WaveLane({ peaks, color, dimmed }: { peaks: Float32Array | null; color: string; dimmed?: boolean }) {
  const canvasRef = useRef<HTMLCanvasElement | null>(null)

  useEffect(() => {
    const canvas = canvasRef.current
    if (!canvas) return
    const context = canvas.getContext('2d')
    if (!context) return
    const width = (canvas.width = 1600)
    const height = (canvas.height = 120)
    context.clearRect(0, 0, width, height)
    context.fillStyle = 'rgba(255,255,255,0.05)'
    context.fillRect(0, Math.floor(height / 2), width, 1)
    if (!peaks || !peaks.length) return
    context.fillStyle = color
    const middle = height / 2
    for (let x = 0; x < width; x++) {
      const value = peaks[Math.min(peaks.length - 1, Math.floor((x / width) * peaks.length))] ?? 0
      const bar = Math.max(1, value * height * 0.86)
      context.fillRect(x, middle - bar / 2, 1, bar)
    }
  }, [peaks, color])

  return <canvas ref={canvasRef} className={cx('h-full w-full', dimmed ? 'opacity-25' : 'opacity-85')} />
}

function VU({ level, className }: { level: number; className?: string }) {
  const pct = Math.max(0, Math.min(1, level)) * 100
  return (
    <div className={cx('relative overflow-hidden rounded bg-black/70 ring-1 ring-white/5', className)}>
      <div
        className="absolute inset-0 bg-gradient-to-t from-emerald-500 via-emerald-400 to-red-400"
        style={{ clipPath: `inset(${100 - pct}% 0 0 0)` }}
      />
    </div>
  )
}

function HMeter({ level, className }: { level: number; className?: string }) {
  const pct = Math.max(0, Math.min(1, level)) * 100
  return (
    <div className={cx('relative h-1.5 overflow-hidden rounded bg-black/70 ring-1 ring-white/5', className)}>
      <div
        className="absolute inset-0 bg-gradient-to-r from-emerald-500 via-emerald-400 to-red-400"
        style={{ clipPath: `inset(0 ${100 - pct}% 0 0)` }}
      />
    </div>
  )
}

function MasterMeter({ className }: { className?: string }) {
  const level = useMasterMeter()
  return <HMeter level={level} className={className} />
}

function MasterLevelText({ className }: { className?: string }) {
  const level = useMasterMeter()
  return <span className={className}>{Math.round(level * 100)}</span>
}

function MasterVu() {
  const level = useMasterMeter()
  return (
    <div className="flex w-3 gap-px">
      <VU level={level} className="h-full flex-1" />
      <VU level={level} className="h-full flex-1 opacity-80" />
    </div>
  )
}

function TrackVu({ id, className }: { id: string; className?: string }) {
  const level = useStemMeter(id)
  return <VU level={level} className={className} />
}

function TimeReadout({
  durationMs,
  timeMode,
  bpm,
}: {
  durationMs: number
  timeMode: 'time' | 'bars'
  bpm: number
}) {
  const positionMs = useTransportPosition()
  return (
    <div
      data-testid="mt-position"
      className="font-mono text-[19px] font-semibold leading-none tabular-nums text-emerald-300"
      style={{ textShadow: '0 0 9px rgba(52,211,153,0.35)' }}
    >
      {timeMode === 'time' ? formatTime(positionMs) : formatBars(positionMs, bpm)}
    </div>
  )
}

function Playhead({ durationMs }: { durationMs: number }) {
  const positionMs = useTransportPosition()
  if (durationMs <= 0) return null
  const left = `${(Math.max(0, Math.min(durationMs, positionMs)) / durationMs) * 100}%`
  return (
    <div
      className="pointer-events-none absolute inset-y-0 z-10 w-px bg-emerald-300 shadow-[0_0_6px_rgba(52,211,153,0.6)]"
      style={{ left }}
    >
      <div className="absolute -left-[3px] top-0 h-0 w-0 border-l-[3.5px] border-r-[3.5px] border-t-[7px] border-l-transparent border-r-transparent border-t-emerald-300" />
      <div className="absolute inset-y-0 -left-[0.5px] w-[2px] bg-emerald-300/40" />
    </div>
  )
}

function MiniField({ label, children }: { label: string; children: ReactNode }) {
  return (
    <label className="flex flex-col gap-0.5 text-[11px] font-bold uppercase tracking-wider text-slate-400">
      {label}
      {children}
    </label>
  )
}

function DockTabButton({
  active,
  icon,
  label,
  onClick,
}: {
  active: boolean
  icon: ReactNode
  label: string
  onClick: () => void
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      className={cx(
        'flex h-full items-center gap-1.5 px-2.5 text-[11px] font-bold uppercase tracking-wide transition',
        active
          ? 'bg-[#2b2e34] text-accent-300 shadow-[inset_0_-2px_0_#2f9cf4]'
          : 'text-slate-400 hover:bg-white/5 hover:text-slate-300',
      )}
    >
      {icon}
      {label}
    </button>
  )
}

function panLabel(pan: number): string {
  if (Math.abs(pan) < 0.02) return 'C'
  return `${pan < 0 ? 'L' : 'R'}${Math.round(Math.abs(pan) * 100)}`
}

function FaderTicks() {
  return (
    <div className="pointer-events-none absolute inset-y-0.5 -right-0.5 flex flex-col justify-between">
      {[0, 1, 2, 3, 4].map((tick) => (
        <span key={tick} className={cx('h-px', tick === 0 || tick === 4 ? 'w-1.5 bg-white/25' : 'w-1 bg-white/15')} />
      ))}
    </div>
  )
}

function ChannelMeter({ id }: { id: string }) {
  const level = useStemMeter(id)
  const clip = level > 0.985
  return (
    <div className="relative flex w-2.5 flex-col items-stretch">
      <span
        className={cx(
          'absolute -top-0.5 left-1/2 z-[1] h-1 w-1 -translate-x-1/2 rounded-full',
          clip ? 'bg-red-500 shadow-[0_0_5px_rgba(239,68,68,0.9)]' : 'bg-black/70',
        )}
        title="Pico"
      />
      <VU level={level} className="h-full w-full" />
    </div>
  )
}

function ChannelStrip({
  stem,
  index,
  onPatch,
}: {
  stem: MultitrackStem
  index: number
  onPatch: (patch: Partial<MultitrackStem>) => void
}) {
  const [editing, setEditing] = useState(false)
  const [draft, setDraft] = useState(stem.name)
  const role = roleOf(stem.role)

  useEffect(() => {
    if (!editing) setDraft(stem.name)
  }, [stem.name, editing])

  const commitName = () => {
    const next = draft.trim()
    if (next && next !== stem.name) onPatch({ name: next })
    else setDraft(stem.name)
    setEditing(false)
  }

  return (
    <div
      data-testid="mt-channel"
      className="flex w-[94px] shrink-0 flex-col rounded-[3px] border border-black/60 bg-gradient-to-b from-[#2b2e34] to-[#202328] shadow-[inset_0_1px_0_rgba(255,255,255,0.05)]"
    >
      <div
        className="flex h-4 shrink-0 items-center justify-between rounded-t-[2px] px-1"
        style={{ background: `${role.hex}2e` }}
      >
        <span className="font-mono text-[11px] font-bold tabular-nums text-white/55">
          {String(index + 1).padStart(2, '0')}
        </span>
        <span className="text-[6.5px] font-black uppercase tracking-wide" style={{ color: role.hex }}>
          {role.label}
        </span>
      </div>

      <div className="h-4 shrink-0 px-1">
        {editing ? (
          <input
            autoFocus
            value={draft}
            onChange={(event) => setDraft(event.target.value)}
            onBlur={commitName}
            onKeyDown={(event) => {
              if (event.key === 'Enter') commitName()
              if (event.key === 'Escape') {
                setDraft(stem.name)
                setEditing(false)
              }
            }}
            className="h-4 w-full rounded-[2px] border border-accent-500/60 bg-black/60 px-1 text-[11px] font-bold text-white outline-none"
          />
        ) : (
          <button
            type="button"
            onDoubleClick={() => setEditing(true)}
            title={`${stem.name} · doble clic para renombrar`}
            className="block h-4 w-full truncate text-left text-[11px] font-bold leading-4 text-slate-100"
          >
            {stem.name}
          </button>
        )}
      </div>

      <div className="shrink-0 text-center text-[6.5px] font-bold uppercase tracking-wider text-slate-500">
        → Master
      </div>

      <div className="mt-0.5 shrink-0 px-1">
        <div className="flex items-center justify-between text-[6.5px] font-bold uppercase text-slate-400">
          <span>Pan</span>
          <span className="font-mono tabular-nums text-slate-400">{panLabel(stem.pan)}</span>
        </div>
        <input
          type="range"
          min={-1}
          max={1}
          step={0.02}
          value={stem.pan}
          onDoubleClick={() => onPatch({ pan: 0 })}
          onChange={(event) => onPatch({ pan: Number(event.target.value) })}
          className="h-1 w-full accent-sky-400"
          title={`Pan ${panLabel(stem.pan)} · doble clic centra`}
        />
      </div>

      <div className="flex min-h-0 flex-1 items-stretch justify-center gap-1 px-1 py-1">
        <div className="relative flex min-h-[52px] w-5 items-stretch">
          <input
            type="range"
            min={0}
            max={1.5}
            step={0.01}
            value={stem.gain}
            onDoubleClick={() => onPatch({ gain: 1 })}
            onChange={(event) => onPatch({ gain: Number(event.target.value) })}
            className="h-full w-5 accent-emerald-400 [-webkit-appearance:slider-vertical]"
            title={`Ganancia ${dbLabel(stem.gain)} dB · doble clic a 0 dB`}
          />
          <FaderTicks />
        </div>
        <ChannelMeter id={stem.id} />
      </div>

      <div className="shrink-0 text-center font-mono text-[11px] tabular-nums text-slate-400">
        {dbLabel(stem.gain)} dB
      </div>

      <div className="flex shrink-0 gap-1 px-1 pb-1 pt-0.5">
        <button
          type="button"
          onClick={() => onPatch({ muted: !stem.muted })}
          className={cx(
            'h-4 flex-1 rounded-[2px] border text-[11px] font-black transition',
            stem.muted
              ? 'border-red-400/60 bg-red-500 text-white'
              : 'border-black/60 bg-black/30 text-slate-400 hover:text-slate-100',
          )}
          title="Mute"
        >
          M
        </button>
        <button
          type="button"
          onClick={() => onPatch({ solo: !stem.solo })}
          className={cx(
            'h-4 flex-1 rounded-[2px] border text-[11px] font-black transition',
            stem.solo
              ? 'border-amber-300/60 bg-amber-400 text-black'
              : 'border-black/60 bg-black/30 text-slate-400 hover:text-slate-100',
          )}
          title="Solo"
        >
          S
        </button>
      </div>
    </div>
  )
}

function MasterStrip({
  gain,
  durationMs,
  onGain,
}: {
  gain: number
  durationMs: number
  onGain: (gain: number) => void
}) {
  return (
    <div className="sticky right-0 flex w-[100px] shrink-0 flex-col rounded-[3px] border border-accent-500/40 bg-gradient-to-b from-[#26313a] to-[#1d252b] shadow-[inset_0_1px_0_rgba(255,255,255,0.05)]">
      <div className="flex h-4 shrink-0 items-center justify-center rounded-t-[2px] bg-accent-500/25 text-[6.5px] font-black uppercase tracking-widest text-accent-200">
        Master
      </div>
      <div className="h-4 shrink-0 text-center text-[11px] font-bold leading-4 text-white">Salida</div>
      <div className="shrink-0 text-center font-mono text-[11px] text-slate-400">{formatClock(durationMs)}</div>
      <div className="flex min-h-0 flex-1 items-stretch justify-center gap-1 px-1 py-1">
        <div className="relative flex min-h-[52px] w-5 items-stretch">
          <input
            type="range"
            min={0}
            max={1.5}
            step={0.01}
            value={gain}
            onDoubleClick={() => onGain(1)}
            onChange={(event) => onGain(Number(event.target.value))}
            className="h-full w-5 accent-emerald-400 [-webkit-appearance:slider-vertical]"
            title={`Master ${dbLabel(gain)} dB · doble clic a 0 dB`}
          />
          <FaderTicks />
        </div>
        <MasterVu />
      </div>
      <div className="shrink-0 text-center font-mono text-[11px] tabular-nums text-slate-300">{dbLabel(gain)} dB</div>
      <div className="h-5 shrink-0" />
    </div>
  )
}

/* ================================ módulo ================================= */

export function MultitrackTab({ onSend, active = true }: Props) {
  const { data, setData } = useApp()

  const [selectedId, setSelectedId] = useState<string | null>(data.multitracks[0]?.id ?? null)
  const project = data.multitracks.find((item) => item.id === selectedId) ?? data.multitracks[0] ?? null
  const song = project?.songId ? data.songs.find((item) => item.id === project.songId) ?? null : null
  const remote = project?.remote ?? DEFAULT_MULTITRACK_LINK

  const engineRef = useRef<MultitrackEngine | null>(null)
  const stemsKey = project?.stems.map((stem) => stem.url).join('|') ?? ''

  const [remoteStatus, setRemoteStatus] = useState<{ ok: boolean; message: string } | null>(null)
  const [testingRemote, setTestingRemote] = useState(false)

  const [loading, setLoading] = useState(false)
  const [progress, setProgress] = useState({ loaded: 0, total: 0, name: '' })
  const [loadedKey, setLoadedKey] = useState('')
  const [playing, setPlaying] = useState(false)
  const [activeIndex, setActiveIndex] = useState(-1)
  const [durationMs, setDurationMs] = useState(0)
  const [peaks, setPeaks] = useState<Float32Array | null>(null)
  const [stemPeaks, setStemPeaks] = useState<Record<string, Float32Array>>({})
  const [onsets, setOnsets] = useState<number[]>([])
  const [refStemId, setRefStemId] = useState('')
  const [memoryMb, setMemoryMb] = useState(0)
  const [showId, setShowId] = useState<string | null>(null)
  const [playingProjectId, setPlayingProjectId] = useState<string | null>(null)
  const [syncMode, setSyncMode] = useState(false)
  const [syncIndex, setSyncIndex] = useState(0)

  // «Detectar letras»: función de apoyo activada con código firmado.
  const [detectarLetrasActive, setDetectarLetrasActive] = useState(false)
  const [detectarLetrasOpen, setDetectarLetrasOpen] = useState(false)
  const [detectarRunOpen, setDetectarRunOpen] = useState(false)

  useEffect(() => {
    let cancelled = false
    window.electronAPI
      .licenseStatus()
      .then((result) => {
        if (!cancelled) setDetectarLetrasActive(result.ok)
      })
      .catch(() => {})
    return () => {
      cancelled = true
    }
  }, [])

  const onDetectarLetras = useCallback(() => {
    if (!detectarLetrasActive) {
      setDetectarLetrasOpen(true)
      return
    }
    setDetectarRunOpen(true)
  }, [detectarLetrasActive])

  const onDetectarLetrasActivated = useCallback(
    (code: string) => {
      setDetectarLetrasActive(true)
      setData((current) => ({
        ...current,
        settings: { ...current.settings, licenseDetectarLetras: code },
      }))
    },
    [setData],
  )
  const [autoAdvance, setAutoAdvance] = useState(true)
  const [status, setStatus] = useState('Listo')
  const [newSongId, setNewSongId] = useState(data.songs[0]?.id ?? '')

  // Tarjeta de audio de salida del multitrack.
  const [audioDeviceId, setAudioDeviceId] = useState(data.settings.multitrackOutputDeviceId || 'default')
  const [audioDevices, setAudioDevices] = useState<AudioOutputOption[]>([])
  const [audioOpen, setAudioOpen] = useState(false)
  const [audioBusy, setAudioBusy] = useState(false)
  const [audioError, setAudioError] = useState<string | null>(null)
  const [audioApplied, setAudioApplied] = useState('default')
  const [asio, setAsio] = useState<AsioInfo | null>(null)
  const audioDeviceIdRef = useRef(audioDeviceId)
  const audioSupported = useMemo(() => supportsOutputRouting(), [])

  const [browserTab, setBrowserTab] = useState<BrowserTab>('projects')
  const [browserOpen, setBrowserOpen] = useState(true)
  const [dockTab, setDockTab] = useState<DockTab>('mixer')
  const [dockOpen, setDockOpen] = useState(true)
  const [dockHeight, setDockHeight] = useState(252)
  const [zoom, setZoom] = useState(1)
  const [follow, setFollow] = useState(true)
  const [snap, setSnap] = useState(true)
  const [showGrid, setShowGrid] = useState(true)
  const [timeMode, setTimeMode] = useState<'time' | 'bars'>('time')

  const lyricsRef = useRef<HTMLDivElement | null>(null)
  const lastSentRef = useRef(-1)
  const pendingPlayAfterLoadRef = useRef<string | null>(null)
  const endTimerRef = useRef<number | null>(null)
  const scrubbingRef = useRef(false)
  const laneScrollRef = useRef<HTMLDivElement | null>(null)
  const headerScrollRef = useRef<HTMLDivElement | null>(null)
  const scrollSyncRef = useRef(false)
  const projectRef = useRef<MultitrackProject | null>(project)
  const syncModeRef = useRef(syncMode)
  const syncIndexRef = useRef(syncIndex)
  const activeIndexRef = useRef(-1)

  useEffect(() => {
    projectRef.current = project
  }, [project])

  useEffect(() => {
    syncModeRef.current = syncMode
  }, [syncMode])

  useEffect(() => {
    syncIndexRef.current = syncIndex
  }, [syncIndex])

  /** Publica la posición (y opcionalmente niveles) en el store y recalcula la línea activa. */
  const publishPosition = useCallback(
    (position: number, extra?: { meter: number; stems: Record<string, number> }) => {
      transportStore.set(extra ? { positionMs: position, ...extra } : { positionMs: position })
      const current = projectRef.current
      const next = syncModeRef.current
        ? syncIndexRef.current
        : current
          ? cueIndexAt(current, position + current.offsetMs)
          : -1
      if (next !== activeIndexRef.current) {
        activeIndexRef.current = next
        setActiveIndex(next)
      }
    },
    [],
  )

  const activeShow = data.multitrackShows.find((item) => item.id === showId) ?? data.multitrackShows[0] ?? null

  const built = useMemo(() => {
    const map: number[] = []
    const slides = song ? packSong(song, data.settings, (_line, index) => map.push(index)) : []
    return { slides, map }
  }, [song, data.settings])

  /* ---------------------------- estado del proyecto ------------------------- */

  const setRemote = useCallback(
    (patch: Partial<MultitrackLink>) => {
      if (!project) return
      setData((current) => ({
        ...current,
        multitracks: current.multitracks.map((item) =>
          item.id === project.id
            ? { ...item, ...patch, updatedAt: Date.now(), remote: { ...(item.remote ?? DEFAULT_MULTITRACK_LINK), ...patch } }
            : item,
        ),
      }))
    },
    [project, setData],
  )

  const patchProject = useCallback(
    (patch: Partial<MultitrackProject>) => {
      if (!project) return
      setData((current) => ({
        ...current,
        multitracks: current.multitracks.map((item) =>
          item.id === project.id ? { ...item, ...patch, updatedAt: Date.now() } : item,
        ),
      }))
    },
    [project, setData],
  )

  const patchShow = useCallback(
    (id: string, patch: Partial<MultitrackShow>) => {
      setData((current) => ({
        ...current,
        multitrackShows: current.multitrackShows.map((show) => (show.id === id ? { ...show, ...patch } : show)),
      }))
    },
    [setData],
  )

  /* ------------------------------ enlace de red ----------------------------- */

  const testRemote = useCallback(async () => {
    const url = (project?.remote?.url ?? '').trim()
    if (!url) {
      setRemoteStatus({ ok: false, message: 'Pega la URL de la cabina antes de probar.' })
      return
    }
    if (!window.electronAPI) {
      setRemoteStatus({ ok: false, message: 'Solo en la aplicación de escritorio.' })
      return
    }
    setTestingRemote(true)
    const result = await window.electronAPI.multitrackSyncTest({ url, token: project?.remote?.token ?? '' })
    setTestingRemote(false)
    if (result?.ok) {
      setRemoteStatus({
        ok: true,
        message: `Conectado · recibir: ${result.receive} · token: ${result.tokenRequired ? 'requerido' : 'abierto'}`,
      })
    } else {
      setRemoteStatus({ ok: false, message: `Sin respuesta: ${result?.error ?? 'error de red'}` })
    }
  }, [project?.remote?.url, project?.remote?.token])

  const sendCueToCabina = useCallback(
    async (cue: CueLike, slide?: Slide): Promise<{ ok?: boolean; error?: string }> => {
      const link = remote
      if (!link || !link.enabled || !link.url.trim()) return { ok: false, error: 'Desactivado o sin URL' }
      if (!window.electronAPI) return { ok: false, error: 'Sin Electron' }
      const payload: MultitrackCue = {
        projectId: project?.id ?? '',
        projectName: project?.name ?? '',
        songId: project?.songId,
        songTitle: song?.title ?? project?.name ?? '',
        lineIndex: cue.lineIndex,
        text: cue.text,
        sectionLabel: cue.sectionLabel,
        positionMs: cue.startMs,
        playing: true,
        slide,
      }
      const result = await window.electronAPI.multitrackSendCue({ url: link.url, token: link.token, cue: payload })
      if (result?.ok) return { ok: true }
      return { ok: false, error: result?.error ?? 'error de red' }
    },
    [remote, project, song],
  )

  /* --------------------------- salida de audio ----------------------------- */

  useEffect(() => {
    const stored = data.settings.multitrackOutputDeviceId || 'default'
    setAudioDeviceId(stored)
  }, [data.settings.multitrackOutputDeviceId])

  useEffect(() => {
    audioDeviceIdRef.current = audioDeviceId
  }, [audioDeviceId])

  const refreshAudioDevices = useCallback(async () => {
    setAudioBusy(true)
    try {
      const list = await listAudioOutputs()
      setAudioDevices(list)
      setAudioError(null)
    } catch (error) {
      setAudioError(describeAudioOutputError(error))
    } finally {
      setAudioBusy(false)
    }
  }, [])

  useEffect(() => {
    void refreshAudioDevices()
    const media = typeof navigator !== 'undefined' ? navigator.mediaDevices : undefined
    if (!media?.addEventListener) return
    const handler = () => void refreshAudioDevices()
    media.addEventListener('devicechange', handler)
    return () => media.removeEventListener('devicechange', handler)
  }, [refreshAudioDevices])

  // Aplica la tarjeta elegida cuando el motor ya tiene AudioContext cargado.
  useEffect(() => {
    const engine = engineRef.current
    if (!engine || !audioSupported) return
    if (
      audioDeviceId !== 'default' &&
      audioDevices.length > 0 &&
      !audioDevices.some((device) => device.deviceId === audioDeviceId)
    ) {
      return
    }
    if (engine.outputDevice === audioDeviceId) return
    let cancelled = false
    engine
      .setOutputDevice(audioDeviceId)
      .then(() => {
        if (!cancelled) {
          setAudioError(null)
          setAudioApplied(engine.outputDevice)
        }
      })
      .catch((error) => {
        if (!cancelled) setAudioError(describeAudioOutputError(error))
      })
    return () => {
      cancelled = true
    }
  }, [audioDeviceId, audioDevices, loadedKey, audioSupported])

  const chooseAudioOutput = useCallback(
    (deviceId: string) => {
      const fallback =
        deviceId === 'default' ? 'Salida predeterminada de Windows' : 'Tarjeta de audio'
      const label = audioDevices.find((device) => device.deviceId === deviceId)?.label || fallback
      setAudioDeviceId(deviceId)
      setData((current) => ({
        ...current,
        settings: {
          ...current.settings,
          multitrackOutputDeviceId: deviceId,
          multitrackOutputDeviceLabel: label,
        },
      }))
      setAudioError(null)
      setStatus(`Salida de audio: ${label}`)
    },
    [audioDevices, setData],
  )

  const audioLabel = useMemo(() => {
    const found = audioDevices.find((device) => device.deviceId === audioDeviceId)
    if (found) return found.label
    if (audioDeviceId === 'default') return 'Salida predeterminada de Windows'
    return data.settings.multitrackOutputDeviceLabel || 'Tarjeta no encontrada'
  }, [audioDevices, audioDeviceId, data.settings.multitrackOutputDeviceLabel])

  const audioMissing =
    audioDeviceId !== 'default' &&
    audioDevices.length > 0 &&
    !audioDevices.some((device) => device.deviceId === audioDeviceId)

  const openAudioDialog = useCallback(() => {
    setAudioOpen(true)
    void refreshAudioDevices()
  }, [refreshAudioDevices])

  useEffect(() => {
    if (!audioOpen || !window.electronAPI?.asioInfo) return
    let cancelled = false
    void window.electronAPI
      .asioInfo()
      .then((info) => {
        if (!cancelled) setAsio(info)
      })
      .catch(() => {
        if (!cancelled) setAsio({ installed: false })
      })
    return () => {
      cancelled = true
    }
  }, [audioOpen])

  const openAsioPanel = useCallback(async () => {
    if (!window.electronAPI?.asioOpenPanel) return
    const ok = await window.electronAPI.asioOpenPanel().catch(() => false)
    if (!ok) setAudioError('No se pudo abrir el panel de ASIO4ALL.')
  }, [])

  /* ----------------------------- carga de audio ----------------------------- */

  useEffect(() => {
    const engine = new MultitrackEngine(audioDeviceIdRef.current)
    engineRef.current = engine
    setAudioApplied(engine.outputDevice)
    setPlaying(false)
    publishPosition(0)
    activeIndexRef.current = -1
    setActiveIndex(-1)
    transportStore.set({ meter: 0, stems: {} })
    setPeaks(null)
    setStemPeaks({})
    setOnsets([])
    setLoadedKey('')

    if (!project || !project.stems.length) {
      setDurationMs(0)
      setLoading(false)
      return () => {
        engine.dispose()
        engineRef.current = null
      }
    }

    let cancelled = false
    setLoading(true)
    setStatus('Cargando stems…')
    setProgress({ loaded: 0, total: project.stems.length, name: '' })

    engine
      .load(project.stems, (value) => {
        if (!cancelled) setProgress(value)
      })
      .then(async () => {
        if (cancelled) return
        const buffers = engine.getBuffers()
        setDurationMs(engine.durationMs)
        setAudioApplied(engine.outputDevice)
        setMemoryMb(
          Math.round(buffers.reduce((sum, buffer) => sum + buffer.length * buffer.numberOfChannels * 4, 0) / 1024 / 1024),
        )
        setLoadedKey(stemsKey)
        setLoading(false)
        setStatus(`${project.stems.length} pistas listas · analizando ondas…`)

        // Las formas de onda se calculan por tramos para no bloquear la interfaz.
        const perStem: Record<string, Float32Array> = {}
        for (const stem of project.stems) {
          if (cancelled) return
          const buffer = engine.getBuffer(stem.id)
          if (!buffer) continue
          perStem[stem.id] = await computePeaksAsync([buffer], 900)
          if (!cancelled) setStemPeaks({ ...perStem })
        }
        if (cancelled) return
        const mix = await computePeaksAsync(buffers)
        if (cancelled) return
        setPeaks(mix)
        setStatus(`${project.stems.length} pistas listas`)

        if (pendingPlayAfterLoadRef.current === project.id) {
          pendingPlayAfterLoadRef.current = null
          if (project.stems.length) {
            engine.play(0)
            publishPosition(0)
            setPlaying(true)
            setPlayingProjectId(project.id)
          }
        }
        if (project.durationMs !== engine.durationMs) patchProject({ durationMs: engine.durationMs })
      })
      .catch((error) => {
        if (cancelled) return
        setLoading(false)
        setStatus(`No se pudieron cargar los stems: ${String(error)}`)
      })

    return () => {
      cancelled = true
      engine.dispose()
      engineRef.current = null
    }
    // Solo recargamos cuando cambia el proyecto o los stems, no al mezclar.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [project?.id, stemsKey])

  // Pista de referencia para detectar inicios de voz.
  useEffect(() => {
    if (!project) {
      setRefStemId('')
      return
    }
    const preferred =
      project.stems.find((stem) => stem.id === refStemId) ??
      project.stems.find((stem) => stem.role === 'vocals') ??
      project.stems.find((stem) => !/click|metr[oó]nomo/i.test(stem.name)) ??
      project.stems[0]
    setRefStemId(preferred?.id ?? '')
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [project?.id, stemsKey])

  useEffect(() => {
    const engine = engineRef.current
    if (!engine || !loadedKey || !refStemId) {
      setOnsets([])
      return
    }
    const buffer = engine.getBuffer(refStemId)
    setOnsets(buffer ? computeOnsets([buffer]) : [])
  }, [loadedKey, refStemId])

  /* -------------------------------- mezcla --------------------------------- */

  useEffect(() => {
    if (project) engineRef.current?.applyMix(project.stems)
  }, [project?.stems, loadedKey])

  useEffect(() => {
    if (project) engineRef.current?.setMaster(project.masterGain)
  }, [project?.masterGain, loadedKey])

  useEffect(() => {
    if (project) engineRef.current?.setClick(project.clickEnabled, project.clickVolume, project.bpm)
  }, [project?.clickEnabled, project?.clickVolume, project?.bpm, loadedKey])

  /* ------------------------------- transporte ------------------------------- */

  const remoteSyncRef = useRef<{ index: number; failed: boolean }>({ index: -1, failed: false })

  useEffect(() => {
    if (!playing) return
    let tick = 0
    const timer = window.setInterval(() => {
      const engine = engineRef.current
      if (!engine) return
      const position = engine.getPositionMs()
      // La posición se refresca a 20 Hz; los medidores a 10 Hz, que es más que
      // suficiente para el ojo y reduce a la mitad el trabajo de estilo.
      tick += 1
      if (tick % 2 === 0) {
        const levels: Record<string, number> = {}
        if (project?.stems.length) {
          for (const stem of project.stems) levels[stem.id] = engine.getLevelFor(stem.id)
        }
        publishPosition(position, { meter: engine.getLevel(), stems: levels })
      } else {
        publishPosition(position)
      }
      if (position >= engine.durationMs - 20) {
        engine.pause()
        setPlaying(false)
        transportStore.set({ meter: 0, stems: {} })
        publishPosition(engine.durationMs)
        handleSongEndRef.current()
      }
    }, 50)
    return () => window.clearInterval(timer)
  }, [playing, project, publishPosition])

  const handleSongEnd = useCallback(() => {
    const show = data.multitrackShows.find((item) => item.id === showId) ?? null
    if (!show || !show.autoAdvance) return
    const currentId = playingProjectId ?? selectedId
    const index = show.projectIds.indexOf(currentId ?? '')
    const nextId = index >= 0 && index + 1 < show.projectIds.length ? show.projectIds[index + 1] : null
    if (!nextId) return
    const advance = () => {
      lastSentRef.current = -1
      remoteSyncRef.current = { index: -1, failed: false }
      setSelectedId(nextId)
      pendingPlayAfterLoadRef.current = nextId
      setPlayingProjectId(nextId)
      setPlaying(true)
    }
    if (show.endPauseSec > 0) {
      engineRef.current?.pause()
      setPlaying(false)
      if (endTimerRef.current !== null) window.clearTimeout(endTimerRef.current)
      endTimerRef.current = window.setTimeout(advance, show.endPauseSec * 1000)
    } else {
      advance()
    }
  }, [data.multitrackShows, showId, playingProjectId, selectedId])

  const handleSongEndRef = useRef<() => void>(() => {})
  useEffect(() => {
    handleSongEndRef.current = handleSongEnd
  }, [handleSongEnd])

  useEffect(() => {
    return () => {
      if (endTimerRef.current !== null) window.clearTimeout(endTimerRef.current)
    }
  }, [])

  const togglePlay = useCallback(() => {
    const engine = engineRef.current
    if (!engine || !project?.stems.length) return
    if (engine.isPlaying) {
      engine.pause()
      setPlaying(false)
      transportStore.set({ meter: 0, stems: {} })
      publishPosition(engine.getPositionMs())
      return
    }
    const current = engine.getPositionMs()
    const from = current >= engine.durationMs - 50 ? 0 : current
    engine.play(from)
    publishPosition(from)
    setPlaying(true)
    setPlayingProjectId(project.id)
    lastSentRef.current = -1
  }, [project, publishPosition])

  const stop = useCallback(() => {
    engineRef.current?.stop()
    setPlaying(false)
    transportStore.set({ meter: 0, stems: {} })
    publishPosition(0)
    lastSentRef.current = -1
  }, [publishPosition])

  const seek = useCallback(
    (ms: number) => {
      const engine = engineRef.current
      if (!engine) return
      engine.seek(ms)
      publishPosition(Math.max(0, Math.min(engine.durationMs, ms)))
      lastSentRef.current = -1
    },
    [publishPosition],
  )

  const playProject = useCallback(
    (projectId: string) => {
      lastSentRef.current = -1
      remoteSyncRef.current = { index: -1, failed: false }
      setSyncIndex(0)
      setSelectedId(projectId)
      setPlayingProjectId(projectId)
      if (projectId === project?.id) {
        const engine = engineRef.current
        if (engine && project.stems.length && loadedKey) {
          engine.seek(0)
          engine.play(0)
          publishPosition(0)
          setPlaying(true)
        } else if (project.stems.length) {
          // Todavía cargando: reproducir en cuanto termine.
          pendingPlayAfterLoadRef.current = projectId
          setPlaying(true)
        }
        return
      }
      pendingPlayAfterLoadRef.current = projectId
      setPlaying(true)
    },
    [project],
  )

  const jumpProject = useCallback(
    (direction: 1 | -1) => {
      const ids = activeShow?.projectIds ?? []
      if (!ids.length) return
      const current = playingProjectId ?? selectedId ?? ''
      const index = ids.indexOf(current)
      const nextIndex = index < 0 ? 0 : (index + direction + ids.length) % ids.length
      playProject(ids[nextIndex])
    },
    [activeShow, playingProjectId, selectedId, playProject],
  )

  /* --------------------------- avance automático --------------------------- */

  // `activeIndex` se recalcula al publicar la posición (20 Hz) pero solo cambia
  // de estado cuando entra una línea nueva, no en cada tick.
  useEffect(() => {
    const current = syncMode ? syncIndex : project ? cueIndexAt(project, transportStore.snapshot.positionMs + project.offsetMs) : -1
    if (current !== activeIndexRef.current) {
      activeIndexRef.current = current
      setActiveIndex(current)
    }
  }, [project, syncMode, syncIndex])

  useEffect(() => {
    if (!autoAdvance || syncMode || !playing || !project) return
    const cue = activeIndex >= 0 ? project.cues[activeIndex] : null
    if (!cue) return
    const slideIndex = built.map[cue.lineIndex] ?? -1
    if (slideIndex < 0 || slideIndex === lastSentRef.current) return
    lastSentRef.current = slideIndex
    onSend(built.slides[slideIndex])
  }, [activeIndex, autoAdvance, syncMode, playing, project, built, onSend])

  /* --------------------------- envío a la cabina --------------------------- */

  useEffect(() => {
    const link = project?.remote
    if (!link || !link.enabled || !window.electronAPI) return
    if (activeIndex < 0) return
    const cue = project.cues[activeIndex]
    if (!cue) return
    const changed = remoteSyncRef.current.index !== activeIndex || remoteSyncRef.current.failed
    if (!changed) return
    remoteSyncRef.current = { index: activeIndex, failed: false }
    const slideIndex = built.map[cue.lineIndex] ?? -1
    const slide = slideIndex >= 0 ? built.slides[slideIndex] : undefined
    void sendCueToCabina(cue, slide).then((result) => {
      if (result.ok) {
        setRemoteStatus({ ok: true, message: `Cabina: línea ${cue.lineIndex + 1}/${project.cues.length}` })
        return
      }
      remoteSyncRef.current = { index: activeIndex, failed: true }
      setStatus(`Cabina: no se pudo enviar la línea (${result.error ?? 'error de red'})`)
    })
  }, [activeIndex, project, built, sendCueToCabina])

  // Mantén visible la línea activa mientras se reproduce.
  useEffect(() => {
    if (activeIndex < 0 || !lyricsRef.current) return
    const node = lyricsRef.current.querySelector<HTMLElement>(`[data-cue="${activeIndex}"]`)
    node?.scrollIntoView({ block: 'nearest' })
  }, [activeIndex])

  /* -------------------------------- sincronía ------------------------------- */

  const markCue = useCallback(() => {
    const engine = engineRef.current
    if (!project || !engine) return
    const raw = engine.getPositionMs()
    const time = onsets.length ? snapToOnset(raw, onsets) : raw
    const cues = project.cues.map((cue, index) => {
      if (index === syncIndex) return { ...cue, startMs: time }
      if (index === syncIndex - 1) return { ...cue, endMs: time }
      return cue
    })
    patchProject({ cues })
    const slideIndex = built.map[cues[syncIndex]?.lineIndex ?? -1] ?? -1
    if (slideIndex >= 0) onSend(built.slides[slideIndex])
    const markedCue = { ...cues[syncIndex], startMs: time, endMs: time }
    const markedSlideIndex = built.map[markedCue.lineIndex] ?? -1
    const markedSlide = markedSlideIndex >= 0 ? built.slides[markedSlideIndex] : undefined
    if (project?.remote?.enabled && window.electronAPI) {
      void sendCueToCabina(markedCue, markedSlide)
    }
    setSyncIndex((index) => Math.min(cues.length - 1, index + 1))
  }, [project, onsets, syncIndex, patchProject, built, onSend, sendCueToCabina])

  const startSync = useCallback(() => {
    if (!project) return
    setSyncMode(true)
    setAutoAdvance(false)
    const firstPending = project.cues.findIndex((cue) => cue.startMs < 0)
    const index = firstPending >= 0 ? firstPending : 0
    setSyncIndex(index)
    seek(0)
    setStatus('Pulsa Espacio al inicio de cada línea.')
    const engine = engineRef.current
    if (engine && !engine.isPlaying) {
      engine.play(0)
      setPlaying(true)
    }
  }, [project, seek])

  const finishSync = useCallback(() => {
    setSyncMode(false)
    setAutoAdvance(true)
    setStatus('Sincronización guardada.')
  }, [])

  const autoSnap = useCallback(() => {
    if (!project || !onsets.length) return
    patchProject({
      cues: project.cues.map((cue) =>
        cue.startMs < 0 ? cue : { ...cue, startMs: snapToOnset(cue.startMs, onsets) },
      ),
    })
    setStatus('Tiempos ajustados a los inicios de voz.')
  }, [project, onsets, patchProject])

  const clearTimes = useCallback(() => {
    if (!project) return
    if (!window.confirm('¿Borrar los tiempos de sincronización de todas las líneas?')) return
    patchProject({ cues: project.cues.map((cue) => ({ ...cue, startMs: -1, endMs: undefined })) })
    setSyncIndex(0)
    setStatus('Tiempos borrados.')
  }, [project, patchProject])

  /* -------------------------------- acciones -------------------------------- */

  const createShow = () => {
    const proj = data.multitracks.find((p) => p.id === selectedId) ?? data.multitracks[0] ?? null
    if (!proj) return
    const show: MultitrackShow = { id: uid('show-'), name: proj.name, projectIds: [proj.id], autoAdvance: true, endPauseSec: 0 }
    setData((current) => ({ ...current, multitrackShows: [show, ...current.multitrackShows] }))
    setShowId(show.id)
    setBrowserTab('shows')
    setStatus('Show creado.')
  }

  const removeShow = (id: string) => {
    const show = data.multitrackShows.find((item) => item.id === id)
    if (!window.confirm(`¿Eliminar el show “${show?.name ?? ''}”?`)) return
    setData((current) => ({ ...current, multitrackShows: current.multitrackShows.filter((show) => show.id !== id) }))
    if (showId === id) setShowId(null)
  }

  const addProjectToShow = (id: string, projectId?: string) => {
    const show = data.multitrackShows.find((item) => item.id === id)
    if (!show) return
    const available = data.multitracks.filter((item) => !show.projectIds.includes(item.id))
    const chosen = projectId ?? available[0]?.id
    if (!chosen) return
    patchShow(id, { projectIds: [...show.projectIds, chosen] })
  }

  const removeProjectFromShow = (id: string, projectId: string) => {
    const show = data.multitrackShows.find((item) => item.id === id)
    if (!show) return
    patchShow(id, { projectIds: show.projectIds.filter((item) => item !== projectId) })
  }

  const moveProjectInShow = (id: string, from: number, to: number) => {
    const show = data.multitrackShows.find((item) => item.id === id)
    if (!show || to < 0 || to >= show.projectIds.length) return
    const ids = [...show.projectIds]
    const [item] = ids.splice(from, 1)
    ids.splice(to, 0, item)
    patchShow(id, { projectIds: ids })
  }

  const createProject = () => {
    const source = data.songs.find((item) => item.id === newSongId) ?? null
    const next: MultitrackProject = {
      id: uid('mt-'),
      name: source?.title ?? 'Nuevo multitrack',
      songId: source?.id,
      bpm: 120,
      offsetMs: 0,
      masterGain: 1,
      clickEnabled: false,
      clickVolume: 0.4,
      stems: [],
      cues: source
        ? source.sections.flatMap((section) =>
            section.lines
              .map((line) => line.trim())
              .filter(Boolean)
              .map((text) => ({
                id: uid('cue-'),
                lineIndex: 0,
                text,
                sectionLabel: section.label,
                startMs: -1,
              })),
          )
        : [],
      durationMs: 0,
      updatedAt: Date.now(),
    }
    next.cues = next.cues.map((cue, index) => ({ ...cue, lineIndex: index }))
    next.remote = { ...DEFAULT_MULTITRACK_LINK, localProjection: true }
    setData((current) => ({ ...current, multitracks: [next, ...current.multitracks] }))
    setSelectedId(next.id)
    setSyncIndex(0)
    setStatus('Proyecto creado. Añade los stems.')
  }

  const removeProject = () => {
    if (!project) return
    if (!window.confirm(`¿Eliminar el proyecto “${project.name}” con sus pistas y tiempos?`)) return
    engineRef.current?.dispose()
    engineRef.current = null
    const remaining = data.multitracks.filter((item) => item.id !== project.id)
    setData((current) => ({ ...current, multitracks: remaining }))
    setSelectedId(remaining[0]?.id ?? null)
    setPlaying(false)
    publishPosition(0)
    transportStore.set({ meter: 0, stems: {} })
    setDurationMs(0)
    setPeaks(null)
    setStemPeaks({})
    setStatus('Proyecto eliminado.')
  }

  const importStems = async () => {
    if (!project || !window.electronAPI) return
    const picked = await window.electronAPI.mediaPickMany('audio')
    if (!picked?.length) return
    const stems: MultitrackStem[] = picked.map((media) => ({
      id: media.id,
      name: media.name,
      url: media.url,
      gain: 1,
      muted: false,
      solo: false,
      pan: 0,
      role: guessRole(media.name),
    }))
    patchProject({ stems: [...project.stems, ...stems] })
    setStatus(`${stems.length} pista(s) añadida(s).`)
  }

  const patchStem = (id: string, patch: Partial<MultitrackStem>) => {
    if (!project) return
    patchProject({
      stems: project.stems.map((stem) => (stem.id === id ? { ...stem, ...patch } : stem)),
    })
  }

  const removeStem = (id: string) => {
    if (!project) return
    patchProject({ stems: project.stems.filter((stem) => stem.id !== id) })
  }

  const moveStem = (id: string, direction: -1 | 1) => {
    if (!project) return
    const index = project.stems.findIndex((stem) => stem.id === id)
    const target = index + direction
    if (index < 0 || target < 0 || target >= project.stems.length) return
    const stems = [...project.stems]
    const [item] = stems.splice(index, 1)
    stems.splice(target, 0, item)
    patchProject({ stems })
  }

  const clearMuteSolo = () => {
    if (!project) return
    patchProject({ stems: project.stems.map((stem) => ({ ...stem, muted: false, solo: false })) })
  }

  const startDockResize = useCallback(
    (event: ReactPointerEvent<HTMLDivElement>) => {
      event.preventDefault()
      const startY = event.clientY
      const startHeight = dockHeight
      const onMove = (moveEvent: PointerEvent) => {
        setDockHeight(Math.max(168, Math.min(480, startHeight - (moveEvent.clientY - startY))))
      }
      const onUp = () => {
        window.removeEventListener('pointermove', onMove)
        window.removeEventListener('pointerup', onUp)
      }
      window.addEventListener('pointermove', onMove)
      window.addEventListener('pointerup', onUp)
    },
    [dockHeight],
  )

  // Vincula una canción elegida en «Detectar letras» a este proyecto: el
  // selector lateral solo actúa al crear, así que un proyecto existente puede
  // no tener songId aunque la canción ya estuviera elegida ahí.
  const linkSongToProject = (picked: { id: string; title: string; sections: Array<{ label: string; lines: string[] }> }) => {
    if (!project) return
    setNewSongId(picked.id)
    patchProject({
      songId: picked.id,
      cues: project.cues.length ? project.cues : flattenSong(project, picked),
    })
    setStatus(`Canción vinculada al proyecto: ${picked.title}`)
  }

  const relinkLyrics = () => {
    if (!project || !song) return
    patchProject({ cues: flattenSong(project, song) })
    setStatus('Letra actualizada desde la canción.')
  }

  /* -------------------------------- atajos --------------------------------- */

  const handlers = useRef({ togglePlay, markCue, syncMode })
  handlers.current = { togglePlay, markCue, syncMode }

  useEffect(() => {
    if (!active) return
    const onKey = (event: KeyboardEvent) => {
      const target = event.target as HTMLElement | null
      if (
        target &&
        (target.tagName === 'INPUT' ||
          target.tagName === 'TEXTAREA' ||
          target.tagName === 'SELECT' ||
          target.isContentEditable)
      ) {
        return
      }
      if (event.code === 'Space') {
        event.preventDefault()
        if (handlers.current.syncMode) handlers.current.markCue()
        else handlers.current.togglePlay()
      } else if (event.key === 'ArrowLeft') {
        event.preventDefault()
        const engine = engineRef.current
        if (engine) seek(engine.getPositionMs() - 5000)
      } else if (event.key === 'ArrowRight') {
        event.preventDefault()
        const engine = engineRef.current
        if (engine) seek(engine.getPositionMs() + 5000)
      } else if (event.key === 'Home') {
        event.preventDefault()
        seek(0)
      }
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [seek, active])

  /* ------------------------------- cronología ------------------------------- */

  const pct = useCallback(
    (ms: number) => `${Math.max(0, Math.min(100, durationMs ? (ms / durationMs) * 100 : 0))}%`,
    [durationMs],
  )

  const timelineTicks = useMemo(() => {
    if (!durationMs) return []
    if (timeMode === 'bars') {
      const barMs = (60000 / Math.max(30, project?.bpm ?? 120)) * 4
      const targetCount = Math.max(4, Math.round(9 * zoom))
      const barSteps = [1, 2, 4, 8, 16, 32, 64]
      const step = barSteps.find((candidate) => durationMs / (barMs * candidate) <= targetCount) ?? 64
      const ticks: Array<{ ms: number; label: string }> = []
      for (let index = 0; index * barMs * step <= durationMs; index++) {
        ticks.push({ ms: index * barMs * step, label: String(index * step + 1) })
      }
      return ticks
    }
    const targetCount = Math.max(4, Math.round(9 * zoom))
    const rawStep = durationMs / targetCount / 1000
    const steps = [1, 2, 5, 10, 15, 30, 60, 120, 300, 600]
    const step = steps.find((candidate) => candidate >= rawStep) ?? 600
    const ticks: Array<{ ms: number; label: string }> = []
    for (let seconds = 0; seconds * 1000 <= durationMs; seconds += step) {
      ticks.push({ ms: seconds * 1000, label: formatClock(seconds * 1000) })
    }
    return ticks
  }, [durationMs, zoom, timeMode, project?.bpm])

  /** Líneas de rejilla vertical (mayores = compás/tiempo, menores = subdivisiones). */
  const gridLines = useMemo(() => {
    const major: number[] = []
    const minor: number[] = []
    if (!durationMs) return { major, minor }
    if (timeMode === 'bars') {
      const barMs = (60000 / Math.max(30, project?.bpm ?? 120)) * 4
      const beatMs = barMs / 4
      if (durationMs / barMs <= 400) for (let ms = 0; ms <= durationMs; ms += barMs) major.push(ms)
      if (durationMs / beatMs <= 800) {
        for (let index = 1; index * beatMs <= durationMs; index++) {
          if (index % 4 !== 0) minor.push(index * beatMs)
        }
      }
      return { major, minor }
    }
    const targetCount = Math.max(4, Math.round(9 * zoom))
    const rawStep = durationMs / targetCount / 1000
    const steps = [1, 2, 5, 10, 15, 30, 60, 120, 300, 600]
    const step = steps.find((candidate) => candidate >= rawStep) ?? 600
    for (let seconds = 0; seconds * 1000 <= durationMs; seconds += step) major.push(seconds * 1000)
    const quarter = step / 4
    const total = Math.ceil(durationMs / 1000 / quarter)
    for (let index = 1; index <= total; index++) {
      if (index % 4 === 0) continue
      minor.push(index * quarter * 1000)
    }
    return { major, minor }
  }, [durationMs, zoom, timeMode, project?.bpm])

  const seekAt = useCallback(
    (clientX: number, element: HTMLElement) => {
      if (!durationMs) return
      const rect = element.getBoundingClientRect()
      const ratio = Math.max(0, Math.min(1, (clientX - rect.left) / Math.max(1, rect.width)))
      let ms = ratio * durationMs
      if (snap && gridLines.major.length) {
        let nearest = gridLines.major[0]
        for (const line of gridLines.major) {
          if (Math.abs(line - ms) < Math.abs(nearest - ms)) nearest = line
        }
        const tolerance = (durationMs / Math.max(1, rect.width)) * 10
        if (Math.abs(nearest - ms) <= tolerance) ms = nearest
      }
      seek(ms)
    },
    [durationMs, seek, snap, gridLines],
  )

  const syncScroll = (source: 'header' | 'lane') => {
    if (scrollSyncRef.current) return
    scrollSyncRef.current = true
    const from = source === 'header' ? headerScrollRef.current : laneScrollRef.current
    const to = source === 'header' ? laneScrollRef.current : headerScrollRef.current
    if (from && to) to.scrollTop = from.scrollTop
    window.requestAnimationFrame(() => {
      scrollSyncRef.current = false
    })
  }

  useEffect(() => {
    if (!follow || !playing || !durationMs) return
    const scroller = laneScrollRef.current
    if (!scroller) return
    const inner = scroller.firstElementChild as HTMLElement | null
    if (!inner) return
    return transportStore.subscribe(() => {
      // Oculto (display:none) no hay geometría que desplazar.
      if (!scroller.clientWidth || !inner.clientWidth) return
      const position = transportStore.snapshot.positionMs
      const x = (Math.max(0, Math.min(durationMs, position)) / durationMs) * inner.clientWidth
      const left = scroller.scrollLeft
      const right = left + scroller.clientWidth
      if (x < left + 48 || x > right - 96) {
        scroller.scrollLeft = Math.max(0, x - scroller.clientWidth * 0.4)
      }
    })
  }, [follow, playing, durationMs])

  const currentCue = project && syncMode ? project.cues[syncIndex] ?? null : null
  const nextCue = project && syncMode ? project.cues[syncIndex + 1] ?? null : null
  const liveCue = project && activeIndex >= 0 ? project.cues[activeIndex] ?? null : null
  const displayCue = syncMode ? currentCue : liveCue
  const timedCues = project?.cues.filter((cue) => cue.startMs >= 0).length ?? 0

  /* --------------------------------- render -------------------------------- */

  return (
    <div
      data-testid="mt-root"
      data-loading={loading ? '1' : '0'}
      data-project={project?.id ?? ''}
      data-audio-device={audioDeviceId}
      data-audio-applied={audioApplied}
      data-audio-error={audioError ? '1' : '0'}
      className="flex h-full min-h-0 min-w-0 select-none flex-col overflow-hidden bg-[#17191d] text-slate-200"
    >
      {/* Barra de transporte */}
      <header className="flex h-[58px] shrink-0 items-center gap-2 border-b border-black/80 bg-[#31343a] px-2 shadow-[inset_0_1px_0_rgba(255,255,255,0.06)]">
        <button
          type="button"
          onClick={() => setBrowserOpen((value) => !value)}
          className={cx(
            'flex h-8 w-8 shrink-0 items-center justify-center rounded-lg border border-black/50',
            browserOpen ? 'bg-accent-500/15 text-accent-300' : 'bg-black/20 text-slate-400 hover:text-slate-200',
          )}
          aria-label={browserOpen ? 'Ocultar navegador' : 'Mostrar navegador'} title={browserOpen ? 'Ocultar navegador' : 'Mostrar navegador'}
        >
          <PanelLeft size={15} />
        </button>

        <div className="flex min-w-0 max-w-[200px] flex-col">
          <span className="text-[11px] font-bold uppercase tracking-[0.3em] text-slate-400">Multitrack</span>
          <span data-testid="mt-title" className="truncate text-[12px] font-bold leading-tight text-slate-100">
            {project?.name ?? 'Sin proyecto'}
          </span>
        </div>

        <div className="h-8 w-px shrink-0 bg-black/40" />

        <div className="flex shrink-0 items-center gap-0.5 rounded-lg border border-black/50 bg-black/25 p-0.5">
          <button type="button" className={tbtn} aria-label="Ir al inicio" title="Ir al inicio" onClick={() => seek(0)} disabled={!project?.stems.length}>
            <SkipBack size={13} />
          </button>
          <button
            type="button"
            className={tbtn}
            aria-label="Retroceder 5 s" title="Retroceder 5 s"
            onClick={() => seek(transportStore.snapshot.positionMs - 5000)}
            disabled={!project?.stems.length}
          >
            <ChevronLeft size={14} />
          </button>
          <button
            type="button"
            data-testid="mt-play"
            onClick={togglePlay}
            disabled={!project?.stems.length || loading}
            aria-label={playing ? 'Pausa (Espacio)' : 'Reproducir (Espacio)'} title={playing ? 'Pausa (Espacio)' : 'Reproducir (Espacio)'}
            className={cx(
              'flex h-9 w-11 items-center justify-center rounded-lg border shadow-sm transition disabled:opacity-40',
              playing
                ? 'border-amber-300/60 bg-gradient-to-b from-amber-300 to-amber-500 text-black'
                : 'border-emerald-300/50 bg-gradient-to-b from-emerald-400 to-emerald-600 text-black hover:from-emerald-300',
            )}
          >
            {playing ? <Pause size={16} /> : <Play size={16} />}
          </button>
          <button type="button" className={tbtn} aria-label="Detener" title="Detener" onClick={stop} disabled={!project?.stems.length}>
            <Square size={11} />
          </button>
          <button
            type="button"
            className={tbtn}
            aria-label="Avanzar 5 s" title="Avanzar 5 s"
            onClick={() => seek(transportStore.snapshot.positionMs + 5000)}
            disabled={!project?.stems.length}
          >
            <ChevronRight size={14} />
          </button>
          <button
            type="button"
            className={tbtn}
            aria-label="Siguiente canción del show" title="Siguiente canción del show"
            onClick={() => jumpProject(1)}
            disabled={!activeShow?.projectIds.length}
          >
            <SkipForward size={13} />
          </button>
        </div>

        {/* Pantalla de tiempo */}
        <div className="flex h-11 shrink-0 flex-col justify-center rounded-lg border border-black/70 bg-[#080a0c] px-3 shadow-[inset_0_2px_8px_rgba(0,0,0,0.8)]">
          <TimeReadout durationMs={durationMs} timeMode={timeMode} bpm={project?.bpm ?? 120} />
          <div className="mt-1 flex items-center gap-1.5 text-[11px] uppercase tracking-wider text-slate-400">
            <button
              type="button"
              onClick={() => setTimeMode((mode) => (mode === 'time' ? 'bars' : 'time'))}
              className="font-bold text-slate-400 hover:text-accent-300"
              aria-label="Cambiar entre tiempo y compases" title="Cambiar entre tiempo y compases"
            >
              {timeMode === 'time' ? 'Tiempo' : 'Compases'}
            </button>
            <span className="text-slate-500">/ {formatTime(durationMs)}</span>
          </div>
        </div>

        <div className="ml-auto flex shrink-0 items-center gap-1.5">
          <button
            type="button"
            data-testid="mt-audio-output"
            onClick={openAudioDialog}
            title={`Tarjeta de audio del multitrack: ${audioLabel}`}
            className={cx(
              'flex h-8 max-w-[168px] shrink-0 items-center gap-1.5 rounded-lg border px-2 transition',
              audioMissing
                ? 'border-amber-500/50 bg-amber-500/10 text-amber-300'
                : 'border-black/50 bg-black/20 text-slate-400 hover:border-white/15 hover:text-white',
            )}
          >
            <Volume2 size={13} className={audioMissing ? 'text-amber-300' : 'text-emerald-400'} />
            <span className="hidden truncate text-[11px] font-semibold uppercase tracking-wide min-[1180px]:block">
              {audioLabel}
            </span>
          </button>
          <div className="hidden items-center gap-1 min-[1250px]:flex">
            <MiniField label="BPM">
              <input
                type="number"
                min={30}
                max={300}
                className={`${miniInput} w-12`}
                value={project?.bpm ?? 120}
                disabled={!project}
                onChange={(event) =>
                  patchProject({ bpm: Math.max(30, Math.min(300, Number(event.target.value) || 120)) })
                }
              />
            </MiniField>
            <MiniField label="Tono">
              <input
                type="text"
                className={`${miniInput} w-16`}
                placeholder="G mayor"
                value={project?.key ?? ''}
                disabled={!project}
                onChange={(event) => patchProject({ key: event.target.value })}
              />
            </MiniField>
            <MiniField label="± ms">
              <input
                type="number"
                step={50}
                className={`${miniInput} w-14`}
                value={project?.offsetMs ?? 0}
                disabled={!project}
                onChange={(event) => patchProject({ offsetMs: Number(event.target.value) || 0 })}
              />
            </MiniField>
          </div>

          <div className="hidden items-center gap-1.5 rounded-lg border border-black/50 bg-black/20 px-2 py-1 min-[1150px]:flex">
            <span className="text-[11px] font-bold uppercase tracking-wider text-slate-400">Master</span>
            <input
              type="range"
              min={0}
              max={1.5}
              step={0.01}
              value={project?.masterGain ?? 1}
              disabled={!project}
              onChange={(event) => patchProject({ masterGain: Number(event.target.value) })}
              className="h-1 w-20 accent-accent-400"
              title={`Master ${dbLabel(project?.masterGain ?? 1)} dB`}
            />
            <span className="w-9 font-mono text-[11px] text-slate-400">{dbLabel(project?.masterGain ?? 1)}</span>
            <MasterMeter className="w-16" />
          </div>

          <button
            type="button"
            onClick={() => setDockOpen((value) => !value)}
            className={cx(
              'flex h-8 w-8 items-center justify-center rounded-lg border',
              dockOpen ? 'border-accent-500/50 bg-accent-500/15 text-accent-300' : 'border-black/50 bg-black/20 text-slate-400',
            )}
            aria-label={dockOpen ? 'Ocultar panel inferior' : 'Mostrar panel inferior'} title={dockOpen ? 'Ocultar panel inferior' : 'Mostrar panel inferior'}
          >
            <PanelBottom size={14} />
          </button>
        </div>
      </header>

      {/* Barra de herramientas (estilo Reaper) */}
      <div className="flex h-7 shrink-0 items-center gap-1 overflow-hidden border-b border-black/70 bg-[#26292e] px-1.5 shadow-[inset_0_1px_0_rgba(255,255,255,0.04)]">
        <button
          type="button"
          className={ttbtn}
          aria-label="Añadir stems" title="Añadir stems"
          disabled={!project}
          onClick={() => void importStems()}
        >
          <Upload size={12} />
        </button>
        <button
          type="button"
          className={ttbtn}
          title="Nuevo proyecto"
          onClick={() => {
            setBrowserOpen(true)
            setBrowserTab('projects')
          }}
        >
          <Plus size={12} />
        </button>

        <span className="mx-1 h-3.5 w-px bg-black/50" />

        <button
          type="button"
          className={cx(ttbtn, snap && 'border-accent-500/40 bg-accent-500/15 text-accent-300')}
          aria-label="Ajuste a la rejilla al saltar" title="Ajuste a la rejilla al saltar"
          onClick={() => setSnap((value) => !value)}
        >
          <Magnet size={12} />
        </button>
        <button
          type="button"
          className={cx(ttbtn, showGrid && 'border-accent-500/40 bg-accent-500/15 text-accent-300')}
          aria-label="Mostrar rejilla" title="Mostrar rejilla"
          onClick={() => setShowGrid((value) => !value)}
        >
          <Grid3x3 size={12} />
        </button>
        <button
          type="button"
          className={cx(ttbtn, follow && 'border-accent-500/40 bg-accent-500/15 text-accent-300')}
          aria-label="Seguir al reproducir" title="Seguir al reproducir"
          onClick={() => setFollow((value) => !value)}
        >
          <Crosshair size={12} />
        </button>

        <span className="mx-1 h-3.5 w-px bg-black/50" />

        <button
          type="button"
          className={ttbtn}
          onClick={() => setZoom((value) => Math.max(1, Math.round((value - 0.25) * 100) / 100))}
          aria-label="Alejar" title="Alejar"
        >
          <ZoomOut size={12} />
        </button>
        <button
          type="button"
          onClick={() => setZoom(1)}
          className="w-9 rounded-[3px] border border-transparent font-mono text-[11px] text-slate-400 transition hover:border-white/10 hover:bg-white/10 hover:text-white"
          aria-label="Ajustar a la ventana" title="Ajustar a la ventana"
        >
          {zoom.toFixed(2)}×
        </button>
        <button
          type="button"
          className={ttbtn}
          onClick={() => setZoom((value) => Math.min(8, Math.round((value + 0.25) * 100) / 100))}
          aria-label="Acercar" title="Acercar"
        >
          <ZoomIn size={12} />
        </button>

        <span className="mx-1 h-3.5 w-px bg-black/50" />

        <button
          type="button"
          className={cx(
            ttbtn,
            project?.clickEnabled && 'border-amber-400/50 bg-amber-400/15 text-amber-300',
          )}
          title="Metrónomo"
          disabled={!project}
          onClick={() => project && patchProject({ clickEnabled: !project.clickEnabled })}
        >
          <Timer size={12} />
        </button>
        <button
          type="button"
          className={cx(ttbtn, timeMode === 'bars' && 'border-accent-500/40 bg-accent-500/15 text-accent-300')}
          aria-label="Mostrar compases en la regla" title="Mostrar compases en la regla"
          onClick={() => setTimeMode((mode) => (mode === 'time' ? 'bars' : 'time'))}
        >
          <Ruler size={12} />
        </button>

        <span className="ml-auto hidden truncate pr-2 font-mono text-[11px] text-slate-400 min-[900px]:block">
          Espacio: reproduce o marca · ←/→ ±5 s · Inicio: al principio
        </span>
      </div>

      <div className="flex min-h-0 min-w-0 flex-1 overflow-hidden">
        {/* Navegador lateral */}
        {browserOpen && (
          <aside className="flex w-[228px] shrink-0 flex-col border-r border-black/60 bg-[#191b1e]">
            <div className="flex h-8 shrink-0 items-stretch border-b border-black/60 bg-[#1e2024] text-[11px] font-bold uppercase tracking-wider">
              {(
                [
                  ['projects', 'Proyectos'],
                  ['shows', 'Shows'],
                  ['network', 'Red'],
                ] as Array<[BrowserTab, string]>
              ).map(([tab, label]) => (
                <button
                  key={tab}
                  type="button"
                  onClick={() => setBrowserTab(tab)}
                  className={cx(
                    'flex-1 border-r border-black/40 transition',
                    browserTab === tab
                      ? 'bg-[#2b2e34] text-accent-300 shadow-[inset_0_-2px_0_#2f9cf4]'
                      : 'text-slate-400 hover:bg-white/5 hover:text-slate-300',
                  )}
                >
                  {label}
                </button>
              ))}
            </div>

            {browserTab === 'projects' && (
              <div className="flex min-h-0 flex-1 flex-col gap-2 overflow-y-auto p-2">
                <div className="rounded-lg border border-cab-700 bg-cab-900 p-2">
                  <Field label="Nuevo desde canción">
                    <select
                      className={`${inputClass} h-7 py-0 text-[11px]`}
                      value={newSongId}
                      onChange={(event) => setNewSongId(event.target.value)}
                    >
                      {data.songs.map((item) => (
                        <option key={item.id} value={item.id}>
                          {item.title}
                        </option>
                      ))}
                      <option value="">Sin letra</option>
                    </select>
                  </Field>
                  <Btn variant="primary" className="mt-1.5 h-7 w-full text-[11px]" onClick={createProject}>
                    <Plus size={11} /> Crear proyecto
                  </Btn>
                </div>

                <div className="text-[11px] font-bold uppercase tracking-widest text-slate-400">
                  Proyectos · {data.multitracks.length}
                </div>
                <div className="space-y-1">
                  {data.multitracks.map((item) => {
                    const selected = item.id === project?.id
                    const timed = item.cues.filter((cue) => cue.startMs >= 0).length
                    return (
                      <button
                        key={item.id}
                        type="button"
                        onClick={() => {
                          setSelectedId(item.id)
                          setSyncIndex(0)
                          setStatus('')
                        }}
                        className={cx(
                          'w-full rounded-lg border px-2 py-1.5 text-left transition',
                          selected
                            ? 'border-accent-500/70 bg-accent-500/10'
                            : 'border-cab-700 bg-cab-900 hover:border-cab-600',
                        )}
                      >
                        <div className="flex items-center gap-1.5">
                          <Music2 size={11} className={selected ? 'text-accent-300' : 'text-slate-400'} />
                          <span className={cx('min-w-0 flex-1 truncate text-[11px] font-semibold', selected ? 'text-white' : 'text-slate-300')}>
                            {item.name}
                          </span>
                          {item.id === playingProjectId && <span className="h-1.5 w-1.5 rounded-full bg-emerald-400" />}
                        </div>
                        <div className="mt-0.5 text-[11px] text-slate-400">
                          {item.stems.length} pistas · {timed}/{item.cues.length} líneas
                        </div>
                        {item.stems.length > 0 && (
                          <div className="mt-1 flex gap-0.5">
                            {item.stems.slice(0, 10).map((stem) => (
                              <span
                                key={stem.id}
                                className="h-0.5 flex-1 rounded-full"
                                style={{ background: roleOf(stem.role).hex }}
                              />
                            ))}
                          </div>
                        )}
                      </button>
                    )
                  })}
                  {!data.multitracks.length && (
                    <div className="rounded-lg border border-dashed border-cab-700 p-3 text-center text-[11px] leading-relaxed text-slate-400">
                      Crea un proyecto y añade los stems de la canción.
                    </div>
                  )}
                </div>

                <div className="mt-auto space-y-1 pt-2">
                  <Btn className="h-7 w-full text-[11px]" disabled={!project} onClick={() => void importStems()}>
                    <Upload size={11} /> Añadir stems
                  </Btn>
                  <Btn variant="danger" className="h-7 w-full text-[11px]" disabled={!project} onClick={removeProject}>
                    <Trash2 size={11} /> Eliminar proyecto
                  </Btn>
                </div>
              </div>
            )}

            {browserTab === 'shows' && (
              <div className="flex min-h-0 flex-1 flex-col gap-2 overflow-y-auto p-2">
                <Btn
                  variant="primary"
                  className="h-7 w-full text-[11px]"
                  disabled={!data.multitracks.length}
                  onClick={createShow}
                >
                  <Plus size={11} /> Nuevo show
                </Btn>

                <div className="space-y-1">
                  {data.multitrackShows.map((show) => {
                    const selected = show.id === activeShow?.id
                    return (
                      <button
                        key={show.id}
                        type="button"
                        onClick={() => setShowId(show.id)}
                        className={cx(
                          'w-full rounded-lg border px-2 py-1.5 text-left transition',
                          selected
                            ? 'border-accent-500/70 bg-accent-500/10'
                            : 'border-cab-700 bg-cab-900 hover:border-cab-600',
                        )}
                      >
                        <div className="flex items-center gap-1.5">
                          <ListMusic size={11} className={selected ? 'text-accent-300' : 'text-slate-400'} />
                          <span className="min-w-0 flex-1 truncate text-[11px] font-semibold text-slate-200">{show.name}</span>
                        </div>
                        <div className="mt-0.5 text-[11px] text-slate-400">
                          {show.projectIds.length} canciones · pausa {show.endPauseSec}s
                        </div>
                      </button>
                    )
                  })}
                  {!data.multitrackShows.length && (
                    <div className="rounded-lg border border-dashed border-cab-700 p-3 text-center text-[11px] leading-relaxed text-slate-400">
                      Un show encadena varias canciones y avanza solo al terminar cada una.
                    </div>
                  )}
                </div>

                {activeShow && (
                  <div className="rounded-lg border border-cab-700 bg-cab-900 p-2">
                    <div className="flex items-center justify-between">
                      <span className="text-[11px] font-bold uppercase tracking-widest text-slate-400">Show activo</span>
                      <button
                        type="button"
                        onClick={() => removeShow(activeShow.id)}
                        className="text-slate-400 hover:text-red-400"
                        aria-label="Eliminar show" title="Eliminar show"
                      >
                        <X size={11} />
                      </button>
                    </div>
                    <input
                      className={`${miniInput} mt-1 w-full`}
                      value={activeShow.name}
                      onChange={(event) => patchShow(activeShow.id, { name: event.target.value })}
                    />
                    <label className="mt-1.5 flex items-center gap-1.5 text-[11px] text-slate-400">
                      <input
                        type="checkbox"
                        className="accent-accent-500"
                        checked={activeShow.autoAdvance}
                        onChange={(event) => patchShow(activeShow.id, { autoAdvance: event.target.checked })}
                      />
                      Autoavance al terminar
                    </label>
                    <label className="mt-1 flex items-center justify-between gap-1 text-[11px] text-slate-400">
                      Pausa al final
                      <input
                        type="number"
                        min={0}
                        max={3600}
                        className={`${miniInput} w-14`}
                        value={activeShow.endPauseSec}
                        onChange={(event) =>
                          patchShow(activeShow.id, { endPauseSec: Math.max(0, Number(event.target.value) || 0) })
                        }
                      />
                    </label>

                    <div className="mt-2 text-[11px] font-bold uppercase tracking-widest text-slate-400">Orden</div>
                    <div className="mt-1 space-y-0.5">
                      {activeShow.projectIds.map((pid, index) => {
                        const item = data.multitracks.find((candidate) => candidate.id === pid)
                        return (
                          <div key={`${pid}-${index}`} className="flex items-center gap-1 rounded px-1 py-0.5 text-[11px] hover:bg-white/5">
                            <span className="w-4 shrink-0 text-right font-mono text-[11px] text-slate-400">{index + 1}</span>
                            <span className="min-w-0 flex-1 truncate text-slate-300">{item?.name ?? '—'}</span>
                            <button
                              type="button"
                              onClick={() => moveProjectInShow(activeShow.id, index, index - 1)}
                              disabled={index === 0}
                              className="text-slate-400 hover:text-white disabled:opacity-30"
                            >
                              <ChevronUp size={9} />
                            </button>
                            <button
                              type="button"
                              onClick={() => moveProjectInShow(activeShow.id, index, index + 1)}
                              disabled={index >= activeShow.projectIds.length - 1}
                              className="text-slate-400 hover:text-white disabled:opacity-30"
                            >
                              <ChevronDown size={9} />
                            </button>
                            <button
                              type="button"
                              onClick={() => removeProjectFromShow(activeShow.id, pid)}
                              className="text-slate-400 hover:text-red-400"
                            >
                              <X size={9} />
                            </button>
                          </div>
                        )
                      })}
                    </div>
                    <select
                      className={`${miniInput} mt-1 w-full`}
                      value=""
                      onChange={(event) => {
                        if (event.target.value) addProjectToShow(activeShow.id, event.target.value)
                      }}
                    >
                      <option value="">Añadir canción…</option>
                      {data.multitracks
                        .filter((item) => !activeShow.projectIds.includes(item.id))
                        .map((item) => (
                          <option key={item.id} value={item.id}>
                            {item.name}
                          </option>
                        ))}
                    </select>
                  </div>
                )}
              </div>
            )}

            {browserTab === 'network' && (
              <div className="flex min-h-0 flex-1 flex-col gap-2 overflow-y-auto p-2">
                <div className="rounded-lg border border-cab-700 bg-cab-900 p-2">
                  <div className="mb-2 flex items-center justify-between">
                    <span className="flex items-center gap-1.5 text-[11px] font-bold uppercase tracking-wide text-slate-400">
                      <Wifi size={11} className="text-accent-400" /> Enlace con la cabina
                    </span>
                    <span
                      className={cx(
                        'h-1.5 w-1.5 rounded-full',
                        remote.enabled ? (remoteStatus?.ok ? 'bg-emerald-400' : 'bg-amber-400') : 'bg-slate-600',
                      )}
                    />
                  </div>
                  <label className="flex items-center gap-1.5 text-[11px] text-slate-300">
                    <input
                      type="checkbox"
                      className="accent-accent-500"
                      checked={remote.enabled}
                      onChange={(event) => setRemote({ enabled: event.target.checked })}
                    />
                    Sincronizar letras con la cabina
                  </label>
                  <Field label="URL de la cabina">
                    <input
                      className={`${inputClass} h-7 py-0 text-[11px]`}
                      placeholder="http://192.168.1.10:8080"
                      value={remote.url}
                      onChange={(event) => setRemote({ url: event.target.value })}
                      disabled={!remote.enabled}
                    />
                  </Field>
                  <Field label="Token (cabina)">
                    <input
                      className={`${inputClass} h-7 py-0 text-[11px]`}
                      placeholder="Token opcional"
                      value={remote.token}
                      onChange={(event) => setRemote({ token: event.target.value })}
                      disabled={!remote.enabled}
                    />
                  </Field>
                  <Btn
                    className="mt-1 h-7 w-full text-[11px]"
                    variant="subtle"
                    disabled={!remote.enabled || !remote.url.trim() || testingRemote}
                    onClick={() => void testRemote()}
                  >
                    <Wifi size={10} /> {testingRemote ? 'Probando…' : 'Probar conexión'}
                  </Btn>
                  {remoteStatus && <div className="mt-1 text-[11px] leading-relaxed text-slate-400">{remoteStatus.message}</div>}
                  <label className="mt-1.5 flex items-center gap-1.5 text-[11px] text-slate-300">
                    <input
                      type="checkbox"
                      className="accent-accent-500"
                      checked={remote.localProjection}
                      onChange={(event) => setRemote({ localProjection: event.target.checked })}
                    />
                    Proyectar también en este equipo
                  </label>
                </div>
                <div className="text-[11px] leading-relaxed text-slate-400">
                  La laptop de escenario envía solo la letra y su tiempo a la cabina. El audio nunca viaja por la red.
                </div>
              </div>
            )}
          </aside>
        )}

        <div className="flex min-w-0 flex-1 flex-col">
          {/* Área de arreglo */}
          <div className="relative flex min-h-0 flex-1 flex-col overflow-hidden bg-[#17191d]">
            {!project ? (
              <div className="flex h-full items-center justify-center p-6 text-center">
                <div>
                  <FolderOpen size={28} className="mx-auto mb-2 text-slate-500" />
                  <div className="text-[12px] font-semibold text-slate-300">Sin proyecto multitrack</div>
                  <div className="mx-auto mt-1 max-w-[280px] text-[11px] leading-relaxed text-slate-400">
                    Elige una canción en el navegador y crea un proyecto para cargar sus stems.
                  </div>
                  <Btn
                    variant="primary"
                    className="mt-3 h-8 text-[11px]"
                    onClick={() => {
                      setBrowserOpen(true)
                      setBrowserTab('projects')
                    }}
                  >
                    <Plus size={12} /> Crear proyecto
                  </Btn>
                </div>
              </div>
            ) : (
              <>
                <div className="flex min-h-0 flex-1 overflow-hidden">
                  {/* Cabeceras de pista (TCP) */}
                  <div
                    ref={headerScrollRef}
                    onScroll={() => syncScroll('header')}
                    className="flex w-52 shrink-0 flex-col overflow-y-auto overflow-x-hidden border-r border-black/70 bg-[#1f2227] [scrollbar-width:thin]"
                  >
                    <div className="flex h-6 shrink-0 items-center justify-between border-b border-black/70 bg-[#24272c] px-2">
                      <span className="text-[11px] font-bold uppercase tracking-widest text-slate-400">Pistas</span>
                      <span className="font-mono text-[11px] text-slate-500">{project.stems.length}</span>
                    </div>
                    <div className="flex h-8 shrink-0 items-center gap-1 border-b border-black/60 bg-[#24272c] px-2">
                      <span className="text-[11px] font-bold uppercase tracking-widest text-slate-400">Mix</span>
                      <MasterMeter className="ml-auto w-14" />
                      <MasterLevelText className="w-6 text-right font-mono text-[11px] text-slate-400" />
                    </div>

                    {project.stems.map((stem, index) => (
                      <div
                        key={stem.id}
                        data-testid="mt-track"
                        className="group flex h-14 shrink-0 items-stretch border-b border-black/50 bg-[#26292f]"
                      >
                        <span className="w-1 shrink-0" style={{ background: roleOf(stem.role).hex }} />
                        <div className="flex min-w-0 flex-1 flex-col justify-center gap-[3px] px-1.5 py-0.5">
                          <div className="flex items-center gap-1">
                            <span className="flex h-3.5 w-4 shrink-0 items-center justify-center rounded-[2px] bg-black/45 font-mono text-[11px] font-bold tabular-nums text-slate-400">
                              {String(index + 1).padStart(2, '0')}
                            </span>
                            <span className="min-w-0 flex-1 truncate text-[11px] font-semibold leading-none text-slate-100" title={stem.name}>
                              {stem.name}
                            </span>
                            <span className="flex shrink-0 gap-px opacity-0 transition group-hover:opacity-100">
                              <button
                                type="button"
                                onClick={() => moveStem(stem.id, -1)}
                                className="text-slate-400 hover:text-white"
                                aria-label="Subir pista" title="Subir pista"
                              >
                                <ChevronUp size={9} />
                              </button>
                              <button
                                type="button"
                                onClick={() => moveStem(stem.id, 1)}
                                className="text-slate-400 hover:text-white"
                                aria-label="Bajar pista" title="Bajar pista"
                              >
                                <ChevronDown size={9} />
                              </button>
                            </span>
                            <button
                              type="button"
                              onClick={() => removeStem(stem.id)}
                              className="shrink-0 text-slate-500 transition hover:text-red-400"
                              aria-label="Quitar pista" title="Quitar pista"
                            >
                              <X size={10} />
                            </button>
                          </div>
                          <div className="flex items-center gap-1">
                            <button
                              type="button"
                              onClick={() => patchStem(stem.id, { muted: !stem.muted })}
                              className={cx(
                                'h-4 w-5 shrink-0 rounded-[2px] border text-[11px] font-black leading-none transition',
                                stem.muted
                                  ? 'border-red-400/60 bg-red-500 text-white'
                                  : 'border-black/60 bg-black/30 text-slate-400 hover:text-slate-100',
                              )}
                              title="Mute"
                            >
                              M
                            </button>
                            <button
                              type="button"
                              onClick={() => patchStem(stem.id, { solo: !stem.solo })}
                              className={cx(
                                'h-4 w-5 shrink-0 rounded-[2px] border text-[11px] font-black leading-none transition',
                                stem.solo
                                  ? 'border-amber-300/60 bg-amber-400 text-black'
                                  : 'border-black/60 bg-black/30 text-slate-400 hover:text-slate-100',
                              )}
                              title="Solo"
                            >
                              S
                            </button>
                            <input
                              type="range"
                              min={0}
                              max={1.5}
                              step={0.01}
                              value={stem.gain}
                              onChange={(event) => patchStem(stem.id, { gain: Number(event.target.value) })}
                              className="h-1 min-w-0 flex-1 accent-emerald-400"
                              title={`Volumen ${dbLabel(stem.gain)} dB`}
                            />
                            <span className="w-7 shrink-0 text-right font-mono text-[11px] tabular-nums text-slate-400">
                              {dbLabel(stem.gain)}
                            </span>
                            <TrackVu id={stem.id} className="h-3.5 w-1 shrink-0" />
                          </div>
                          <div className="flex items-center gap-1">
                            <span className="shrink-0 text-[11px] font-bold uppercase tracking-wider text-slate-500">Pan</span>
                            <input
                              type="range"
                              min={-1}
                              max={1}
                              step={0.05}
                              value={stem.pan}
                              onChange={(event) => patchStem(stem.id, { pan: Number(event.target.value) })}
                              className="h-1 min-w-0 flex-1 accent-sky-400"
                              title={`Pan ${stem.pan.toFixed(2)}`}
                            />
                          </div>
                        </div>
                      </div>
                    ))}

                    <div className="flex h-9 shrink-0 items-center border-b border-black/50 bg-[#1f2227] px-1.5">
                      <button
                        type="button"
                        onClick={() => void importStems()}
                        className="flex items-center gap-1 text-[11px] font-semibold text-accent-400 hover:text-accent-300"
                      >
                        <Plus size={10} /> Añadir pista
                      </button>
                    </div>
                    <div className="min-h-[24px] flex-1 bg-[#1b1e22]" />
                  </div>

                  {/* Línea de tiempo */}
                  <div
                    ref={laneScrollRef}
                    onScroll={() => syncScroll('lane')}
                    className="min-w-0 flex-1 overflow-auto"
                  >
                    <div
                      data-testid="mt-timeline"
                      className="relative min-w-full cursor-crosshair overflow-hidden"
                      style={{ width: `${zoom * 100}%` }}
                      onPointerDown={(event) => {
                        // No capturar el puntero sobre botones (p. ej. «Añadir stems»
                        // del estado vacío): la captura redirige el clic al contenedor
                        // y el botón nunca lo recibe.
                        if ((event.target as HTMLElement).closest('button')) return
                        try {
                          event.currentTarget.setPointerCapture(event.pointerId)
                        } catch {
                          // Eventos sintéticos (pruebas) no tienen puntero activo.
                        }
                        scrubbingRef.current = true
                        seekAt(event.clientX, event.currentTarget)
                      }}
                      onPointerMove={(event) => {
                        if (scrubbingRef.current) seekAt(event.clientX, event.currentTarget)
                      }}
                      onPointerUp={() => {
                        scrubbingRef.current = false
                      }}
                      onPointerCancel={() => {
                        scrubbingRef.current = false
                      }}
                    >
                      {/* Regla */}
                      <div className="relative h-6 overflow-hidden border-b border-black/70 bg-[#2b2e33]">
                        {showGrid &&
                          gridLines.minor.map((ms) => (
                            <div
                              key={`r-${ms}`}
                              className="pointer-events-none absolute bottom-0 h-1 border-l border-white/[0.07]"
                              style={{ left: pct(ms) }}
                            />
                          ))}
                        {timelineTicks.map((tick) => (
                          <div
                            key={tick.ms}
                            className="pointer-events-none absolute inset-y-0 border-l border-white/15"
                            style={{ left: pct(tick.ms) }}
                          >
                            <span className="absolute left-1 top-0.5 font-mono text-[11px] text-slate-400">{tick.label}</span>
                          </div>
                        ))}
                        {project.cues
                          .filter((cue) => cue.startMs >= 0)
                          .map((cue) => (
                            <button
                              key={cue.id}
                              type="button"
                              data-cue-tick
                              title={`${formatTime(cue.startMs)} · ${cue.text}`}
                              onClick={(event) => {
                                event.stopPropagation()
                                seek(cue.startMs - project.offsetMs)
                              }}
                              className="absolute bottom-0 h-2 w-1 -translate-x-1/2 rounded-t-sm bg-accent-400/80 hover:bg-white"
                              style={{ left: pct(cue.startMs) }}
                            />
                          ))}
                      </div>

                      {/* Mezcla (overview) */}
                      <div className="relative h-8 border-b border-black/60 bg-[#1d2025]">
                        <div className="absolute inset-x-0 bottom-[2px] top-[2px] overflow-hidden rounded-[3px] border border-white/[0.12] bg-white/[0.03]">
                          <WaveLane peaks={peaks} color="#5b6470" />
                          <span className="pointer-events-none absolute left-1.5 top-0.5 text-[11px] font-bold uppercase tracking-widest text-slate-400">
                            Mix
                          </span>
                        </div>
                      </div>

                      {/* Pistas */}
                      {project.stems.map((stem) => (
                        <div key={stem.id} className="relative h-14 border-b border-black/50 bg-[#1a1d21]">
                          <div
                            className={cx(
                              'absolute inset-x-0 bottom-[3px] top-[3px] overflow-hidden rounded-[3px] border',
                              stem.muted ? 'border-white/10 opacity-40' : 'border-white/[0.14]',
                            )}
                            style={{ background: `${roleOf(stem.role).hex}12` }}
                          >
                            <WaveLane peaks={stemPeaks[stem.id] ?? null} color={roleOf(stem.role).hex} dimmed={stem.muted} />
                            <span className="pointer-events-none absolute left-1 top-0.5 truncate text-[11px] font-bold uppercase tracking-wider text-white/45">
                              {stem.name}
                            </span>
                          </div>
                          {project.cues
                            .filter((cue) => cue.startMs >= 0)
                            .map((cue) => (
                              <div
                                key={cue.id}
                                className="pointer-events-none absolute inset-y-0 z-[2] w-px bg-white/[0.07]"
                                style={{ left: pct(cue.startMs) }}
                              />
                            ))}
                        </div>
                      ))}

                      {/* Sin pistas, el relleno crece para que la tarjeta del estado
                          vacío quepa completa (antes el botón quedaba cortado). */}
                      <div className={cx('border-b border-black/50 bg-[#1a1d21]', project.stems.length ? 'h-9' : 'h-44')} />

                      {/* Rejilla vertical */}
                      {showGrid && (
                        <div className="pointer-events-none absolute inset-x-0 bottom-0 top-6 z-[1]">
                          {gridLines.minor.map((ms) => (
                            <div
                              key={`gm-${ms}`}
                              className="absolute inset-y-0 w-px bg-white/[0.035]"
                              style={{ left: pct(ms) }}
                            />
                          ))}
                          {gridLines.major.map((ms) => (
                            <div
                              key={`gM-${ms}`}
                              className="absolute inset-y-0 w-px bg-white/[0.08]"
                              style={{ left: pct(ms) }}
                            />
                          ))}
                        </div>
                      )}

                      {/* Cursor de reproducción */}
                      <Playhead durationMs={durationMs} />

                      {!project.stems.length && (
                        <div className="absolute inset-x-0 bottom-0 top-6 z-[3] flex items-center justify-center p-2">
                          <div className="rounded-lg border border-dashed border-cab-600 bg-cab-900/85 p-4 text-center">
                            <Upload size={20} className="mx-auto mb-1 text-slate-400" />
                            <div className="text-[11px] font-semibold text-slate-300">Añade los stems (WAV, FLAC o MP3)</div>
                            <div className="mt-0.5 text-[11px] text-slate-400">Cada archivo se convierte en una pista sincronizada.</div>
                            <Btn className="mt-2 h-7 text-[11px]" onClick={() => void importStems()}>
                              <Upload size={11} /> Añadir stems
                            </Btn>
                          </div>
                        </div>
                      )}
                    </div>
                  </div>
                </div>

                {/* Barra de estado */}
                <div className="flex h-5 shrink-0 items-center gap-3 border-t border-black/50 bg-[#1a1c20] px-2 text-[11px] text-slate-400">
                  <span className={cx('flex items-center gap-1', remote.enabled ? 'text-emerald-400' : '')}>
                    <Wifi size={8} /> {remote.enabled ? 'Enlace activo' : 'Enlace apagado'}
                  </span>
                  <span>{project.stems.length} pistas</span>
                  <span>{memoryMb} MB</span>
                  <span>{onsets.length} inicios</span>
                  {syncMode && <span className="font-bold text-accent-300">SINCRONIZANDO</span>}
                  <span data-testid="mt-status" className="ml-auto truncate text-slate-400">
                    {loading ? `Cargando ${progress.loaded}/${progress.total}…` : status}
                  </span>
                </div>
              </>
            )}

            {loading && project && (
              <div className="absolute inset-x-0 top-0 z-20 flex items-center gap-2 border-b border-accent-500/40 bg-[#10202e]/95 px-3 py-1.5 text-[11px] text-accent-200 backdrop-blur">
                <RefreshCw size={10} className="animate-spin" />
                Cargando {progress.loaded}/{progress.total} {progress.name && `· ${progress.name}`}
                <div className="ml-auto h-1 w-40 overflow-hidden rounded-full bg-black/50">
                  <div
                    className="h-full bg-accent-400 transition-all"
                    style={{ width: `${progress.total ? (progress.loaded / progress.total) * 100 : 0}%` }}
                  />
                </div>
              </div>
            )}
          </div>

          {/* Panel inferior (dock) */}
          <div
            className={cx('flex min-w-0 shrink-0 flex-col overflow-hidden border-t border-black/70 bg-[#1b1d21]', dockOpen ? '' : 'h-8')}
            style={dockOpen ? { height: dockHeight } : undefined}
          >
            {dockOpen && (
              <div
                onPointerDown={startDockResize}
                className="group flex h-1.5 shrink-0 cursor-row-resize items-center justify-center bg-[#141619] hover:bg-accent-500/30"
                title="Arrastra para cambiar la altura del panel"
              >
                <span className="h-0.5 w-10 rounded-full bg-white/15 group-hover:bg-white/40" />
              </div>
            )}
            <div className="flex h-8 shrink-0 items-stretch gap-0.5 border-b border-black/60 bg-[#232529] px-1">
              <DockTabButton
                active={dockTab === 'mixer'}
                icon={<SlidersHorizontal size={11} />}
                label="Mezcladora"
                onClick={() => {
                  setDockTab('mixer')
                  setDockOpen(true)
                }}
              />
              <DockTabButton
                active={dockTab === 'lyrics'}
                icon={<ListMusic size={11} />}
                label="Letras"
                onClick={() => {
                  setDockTab('lyrics')
                  setDockOpen(true)
                }}
              />
              <DockTabButton
                active={dockTab === 'show'}
                icon={<SkipForward size={11} />}
                label="Show"
                onClick={() => {
                  setDockTab('show')
                  setDockOpen(true)
                }}
              />
              <div className="ml-auto flex items-center gap-2 pr-1 text-[11px] text-slate-400">
                <span className="hidden sm:inline">
                  {project?.stems.length ?? 0} pistas · {memoryMb} MB
                </span>
                <button
                  type="button"
                  onClick={() => setDockOpen((value) => !value)}
                  className="flex h-6 w-6 items-center justify-center rounded text-slate-400 hover:bg-white/10 hover:text-white"
                  aria-label={dockOpen ? 'Ocultar panel' : 'Mostrar panel'} title={dockOpen ? 'Ocultar panel' : 'Mostrar panel'}
                >
                  {dockOpen ? <ChevronDown size={12} /> : <ChevronUp size={12} />}
                </button>
              </div>
            </div>

            {dockOpen && (
              <div className="flex min-h-0 min-w-0 flex-1 overflow-hidden">
                {/* Mezcladora: siempre visible abajo, por canales */}
                <div className="flex min-h-0 min-w-0 flex-1 flex-col">
                  <div className="flex h-5 shrink-0 items-center gap-2 border-b border-black/50 bg-[#202327] px-2">
                    <SlidersHorizontal size={9} className="text-slate-400" />
                    <span className="text-[11px] font-bold uppercase tracking-widest text-slate-400">Mezcladora</span>
                    <span className="font-mono text-[11px] text-slate-500">{project?.stems.length ?? 0} canales</span>
                    <button
                      type="button"
                      onClick={clearMuteSolo}
                      disabled={!project?.stems.some((stem) => stem.muted || stem.solo)}
                      className="rounded-[2px] border border-black/50 bg-black/20 px-1.5 text-[11px] font-bold uppercase tracking-wide text-slate-400 transition hover:text-slate-200 disabled:opacity-30"
                      aria-label="Quitar todos los mute y solo" title="Quitar todos los mute y solo"
                    >
                      Limpiar M/S
                    </button>
                    <span className="ml-auto font-mono text-[11px] text-slate-400">
                      Master {dbLabel(project?.masterGain ?? 1)} dB
                    </span>
                  </div>
                  <div className="flex min-h-0 flex-1 items-stretch gap-1 overflow-x-auto p-1.5">
                    {project?.stems.map((stem, index) => (
                      <ChannelStrip
                        key={stem.id}
                        stem={stem}
                        index={index}
                        onPatch={(patch) => patchStem(stem.id, patch)}
                      />
                    ))}

                    {project && !project.stems.length && (
                      <div className="flex flex-1 items-center justify-center text-[11px] text-slate-400">
                        Añade stems para ver los canales.
                      </div>
                    )}

                    {project && (
                      <MasterStrip
                        gain={project.masterGain}
                        durationMs={durationMs}
                        onGain={(gain) => patchProject({ masterGain: gain })}
                      />
                    )}
                  </div>
                </div>

                {/* Panel lateral: letras o show */}
                {dockTab !== 'mixer' && (
                  <div
                    data-testid="mt-side-panel"
                    className="flex w-[400px] max-w-[55%] min-w-0 shrink-0 flex-col overflow-hidden border-l border-black/70 bg-[#191b1e]"
                  >

                {dockTab === 'lyrics' && (
                  <div className="flex h-full min-h-0 flex-col gap-1.5 p-2">
                    {syncMode ? (
                      <div className="rounded border border-accent-500/50 bg-accent-500/10 p-1.5">
                        <div className="flex items-center justify-between text-[11px] font-bold uppercase tracking-wider text-accent-300">
                          <span>Sincronizando</span>
                          <span>
                            {syncIndex + 1}/{project?.cues.length ?? 0}
                          </span>
                        </div>
                        <div className="mt-0.5 line-clamp-1 min-h-[16px] text-[11px] font-bold leading-snug text-white">
                          {currentCue?.text ?? 'Fin de la letra'}
                        </div>
                        {nextCue && <div className="truncate text-[11px] text-slate-400">Siguiente: {nextCue.text}</div>}
                        <div className="mt-1 flex gap-1">
                          <Btn variant="primary" className="h-6 flex-1 text-[11px]" onClick={markCue}>
                            <Crosshair size={10} /> Marcar
                          </Btn>
                          <Btn
                            className="h-6 px-2"
                            onClick={() => setSyncIndex((index) => Math.max(0, index - 1))}
                            title="Línea anterior"
                          >
                            <ChevronLeft size={11} />
                          </Btn>
                          <Btn className="h-6 px-2 text-[11px]" onClick={finishSync}>
                            Fin
                          </Btn>
                        </div>
                      </div>
                    ) : (
                      <div className="grid grid-cols-2 gap-1">
                        <Btn
                          variant="primary"
                          className="h-6 text-[11px]"
                          onClick={startSync}
                          disabled={!project?.stems.length || !project?.cues.length}
                        >
                          <Crosshair size={10} /> Sincronizar
                        </Btn>
                        <Btn className="h-6 text-[11px]" onClick={autoSnap} disabled={!onsets.length}>
                          <Wand2 size={10} /> Autoajustar
                        </Btn>
                        <Btn className="h-6 text-[11px]" onClick={relinkLyrics} disabled={!song}>
                          <RefreshCw size={10} /> Releer letra
                        </Btn>
                        <Btn className="h-6 text-[11px]" onClick={clearTimes} disabled={!project?.cues.length}>
                          <Trash2 size={10} /> Borrar tiempos
                        </Btn>
                      </div>
                    )}

                    <Btn
                      className="h-7 w-full text-xs"
                      onClick={onDetectarLetras}
                      title={
                        detectarLetrasActive
                          ? 'Detectar automáticamente los tiempos de la letra'
                          : 'Función de apoyo: se habilita con una ofrenda mínima de US$25'
                      }
                    >
                      {detectarLetrasActive ? <Sparkles size={12} /> : <Lock size={12} />}
                      Detectar letras
                      {!detectarLetrasActive && (
                        <span className="rounded bg-accent-500/15 px-1.5 py-0.5 text-[11px] font-bold text-accent-300">
                          Apoyo US$25
                        </span>
                      )}
                    </Btn>

                    <div className="flex items-center gap-1.5">
                      <select
                        className={`${miniInput} min-w-0 flex-1`}
                        value={refStemId}
                        onChange={(event) => setRefStemId(event.target.value)}
                        title="Pista usada para detectar los inicios de voz"
                      >
                        <option value="">Autoajuste: sin referencia</option>
                        {project?.stems.map((stem) => (
                          <option key={stem.id} value={stem.id}>
                            Ref: {stem.name}
                          </option>
                        ))}
                      </select>
                      <span className="shrink-0 text-[11px] text-slate-400">{onsets.length} inicios</span>
                      <label className="flex shrink-0 items-center gap-1 text-[11px] text-slate-400">
                        <input
                          type="checkbox"
                          className="accent-accent-500"
                          checked={autoAdvance}
                          onChange={(event) => setAutoAdvance(event.target.checked)}
                        />
                        Autoavance
                      </label>
                    </div>

                    <div className="flex items-center gap-2 rounded border border-cab-700 bg-black/30 px-2 py-1">
                      <span className="shrink-0 rounded bg-emerald-500/15 px-1.5 py-0.5 text-[11px] font-black uppercase tracking-wider text-emerald-300">
                        Al aire
                      </span>
                      <span className="min-w-0 flex-1 truncate text-[11px] font-bold text-white">
                        {displayCue?.text ?? '—'}
                      </span>
                      <span className="shrink-0 font-mono text-[11px] text-slate-400">
                        {timedCues}/{project?.cues.length ?? 0}
                      </span>
                    </div>

                    <div
                      ref={lyricsRef}
                      className="min-h-0 flex-1 space-y-0.5 overflow-y-auto rounded border border-cab-700 bg-[#101214] p-1"
                    >
                      {project?.cues.map((cue, index) => {
                        const active = index === (syncMode ? syncIndex : activeIndex)
                        return (
                          <button
                            key={cue.id}
                            type="button"
                            data-testid="mt-lyric"
                            data-cue={index}
                            onClick={() => cue.startMs >= 0 && seek(cue.startMs - (project?.offsetMs ?? 0))}
                            className={cx(
                              'flex w-full items-start gap-2 rounded px-2 py-1 text-left transition',
                              active ? 'bg-accent-500/20 text-white' : 'text-slate-300 hover:bg-white/5',
                            )}
                          >
                            <span className="w-9 shrink-0 pt-0.5 text-right font-mono text-[11px] tabular-nums text-slate-400">
                              {cue.startMs >= 0 ? formatTime(cue.startMs) : '—'}
                            </span>
                            <span className="min-w-0 flex-1 text-[11px] leading-snug">{cue.text}</span>
                          </button>
                        )
                      })}
                      {!project?.cues.length && (
                        <div className="p-3 text-center text-[11px] text-slate-400">
                          Este proyecto no tiene letra. Créalo desde una canción.
                        </div>
                      )}
                    </div>
                  </div>
                )}

                {dockTab === 'show' && (
                  <div className="flex h-full min-h-0 flex-col gap-1.5 p-2">
                    {activeShow ? (
                      <>
                        <div className="flex flex-wrap items-center gap-2">
                          <span className="text-[11px] font-bold text-white">{activeShow.name}</span>
                          <label className="flex items-center gap-1 text-[11px] text-slate-400">
                            <input
                              type="checkbox"
                              className="accent-accent-500"
                              checked={activeShow.autoAdvance}
                              onChange={(event) => patchShow(activeShow.id, { autoAdvance: event.target.checked })}
                            />
                            Autoavance
                          </label>
                          <label className="flex items-center gap-1 text-[11px] text-slate-400">
                            Pausa
                            <input
                              type="number"
                              min={0}
                              max={3600}
                              className={`${miniInput} w-12`}
                              value={activeShow.endPauseSec}
                              onChange={(event) =>
                                patchShow(activeShow.id, { endPauseSec: Math.max(0, Number(event.target.value) || 0) })
                              }
                            />
                            s
                          </label>
                          <span className="text-[11px] text-slate-400">{activeShow.projectIds.length} canciones</span>
                          <Btn
                            className="ml-auto h-6 px-2 text-[11px]"
                            onClick={() => addProjectToShow(activeShow.id)}
                            disabled={activeShow.projectIds.length >= data.multitracks.length}
                          >
                            <Plus size={9} /> Añadir
                          </Btn>
                        </div>

                        <div className="flex min-h-0 flex-1 gap-1.5 overflow-x-auto pb-1">
                          {activeShow.projectIds.map((pid, index) => {
                            const item = data.multitracks.find((candidate) => candidate.id === pid)
                            const current = (playingProjectId ?? selectedId) === pid
                            return (
                              <div
                                key={`${pid}-${index}`}
                                className={cx(
                                  'flex w-[176px] shrink-0 flex-col justify-between rounded-lg border p-1.5',
                                  current ? 'border-accent-500/70 bg-accent-500/10' : 'border-cab-700 bg-cab-900',
                                )}
                              >
                                <div className="flex items-center gap-1">
                                  <span className="font-mono text-[11px] text-slate-400">
                                    {String(index + 1).padStart(2, '0')}
                                  </span>
                                  <span className="min-w-0 flex-1 truncate text-[11px] font-bold text-slate-200">
                                    {item?.name ?? '—'}
                                  </span>
                                  {current && <span className="h-1.5 w-1.5 rounded-full bg-emerald-400" />}
                                </div>
                                <div className="text-[11px] text-slate-400">
                                  {item
                                    ? `${item.bpm} BPM${item.key ? ` · ${item.key}` : ''} · ${item.stems.length} pistas`
                                    : 'Proyecto no encontrado'}
                                </div>
                                <div className="mt-1 flex items-center gap-1">
                                  <button
                                    type="button"
                                    onClick={() => playProject(pid)}
                                    className="flex h-5 flex-1 items-center justify-center gap-1 rounded bg-emerald-500/15 text-[11px] font-bold text-emerald-300 transition hover:bg-emerald-500/25"
                                  >
                                    <Play size={9} /> Reproducir
                                  </button>
                                  <button
                                    type="button"
                                    onClick={() => moveProjectInShow(activeShow.id, index, index - 1)}
                                    disabled={index === 0}
                                    className="text-slate-400 hover:text-white disabled:opacity-30"
                                    aria-label="Subir" title="Subir"
                                  >
                                    <ChevronUp size={9} />
                                  </button>
                                  <button
                                    type="button"
                                    onClick={() => moveProjectInShow(activeShow.id, index, index + 1)}
                                    disabled={index >= activeShow.projectIds.length - 1}
                                    className="text-slate-400 hover:text-white disabled:opacity-30"
                                    aria-label="Bajar" title="Bajar"
                                  >
                                    <ChevronDown size={9} />
                                  </button>
                                  <button
                                    type="button"
                                    onClick={() => removeProjectFromShow(activeShow.id, pid)}
                                    className="text-slate-400 hover:text-red-400"
                                    aria-label="Quitar del show" title="Quitar del show"
                                  >
                                    <X size={9} />
                                  </button>
                                </div>
                              </div>
                            )
                          })}
                        </div>
                      </>
                    ) : (
                      <div className="flex h-full items-center justify-center text-center">
                        <div>
                          <ListMusic size={20} className="mx-auto mb-1 text-slate-500" />
                          <div className="text-[11px] text-slate-400">Sin show activo</div>
                          <Btn
                            className="mt-2 h-7 text-[11px]"
                            variant="primary"
                            disabled={!data.multitracks.length}
                            onClick={createShow}
                          >
                            <Plus size={10} /> Crear show
                          </Btn>
                        </div>
                      </div>
                    )}
                  </div>
                )}
              </div>
            )}
              </div>
            )}
          </div>
        </div>
      </div>

      <AudioOutputDialog
        open={audioOpen}
        devices={audioDevices}
        selectedId={audioDeviceId}
        selectedLabel={audioLabel}
        supported={audioSupported}
        busy={audioBusy}
        error={audioError}
        asio={asio}
        onClose={() => setAudioOpen(false)}
        onRefresh={() => void refreshAudioDevices()}
        onSelect={chooseAudioOutput}
        onOpenAsioPanel={() => void openAsioPanel()}
      />

      <DetectLyricsRunDialog
        open={detectarRunOpen}
        project={project}
        song={song}
        songs={data.songs}
        suggestedSongId={newSongId}
        onLinkSong={linkSongToProject}
        onClose={() => setDetectarRunOpen(false)}
        onApply={(cues) => {
          patchProject({ cues })
          setStatus('Detectar letras: tiempos colocados. Revisa la secuencia y ajusta lo que haga falta.')
        }}
      />

      <DetectarLetrasDialog
        open={detectarLetrasOpen}
        onClose={() => setDetectarLetrasOpen(false)}
        onActivated={onDetectarLetrasActivated}
      />
    </div>
  )
}




