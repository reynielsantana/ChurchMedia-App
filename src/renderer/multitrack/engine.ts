import type { MultitrackStem } from '../../shared/types'
import { mediaSrc } from '../media'
import { routeAudioContext } from './audioOutput'

interface LoadedTrack {
  id: string
  buffer: AudioBuffer
  gain: GainNode
  pan: StereoPannerNode
}

export interface LoadProgress {
  loaded: number
  total: number
  name: string
}

const CLICK_ACCENT = 1700
const CLICK_BEAT = 1050

/**
 * Motor de reproducción multitrack basado en Web Audio.
 * Decodifica cada stem una vez y los arranca en el mismo instante del reloj de
 * audio, de modo que todas las pistas quedan sincronizadas a nivel de muestra.
 */
export class MultitrackEngine {
  private ctx: AudioContext | null = null
  private master: GainNode | null = null
  private analyser: AnalyserNode | null = null
  private trackAnalyzers: Map<string, AnalyserNode> = new Map()
  private levelBuffers: Map<string, Uint8Array<ArrayBuffer>> = new Map()
  private masterLevelBuffer: Uint8Array<ArrayBuffer> | null = null
  private clickGain: GainNode | null = null
  private tracks: LoadedTrack[] = []
  private sources: AudioBufferSourceNode[] = []
  private playing = false
  private startedAt = 0
  private offset = 0
  private durationSec = 0
  private clickTimer: number | null = null
  private clickEnabled = false
  private clickVolume = 0.4
  private bpm = 120
  private nextClickBeat = 0
  private outputDeviceId = 'default'

  constructor(outputDeviceId = 'default') {
    this.outputDeviceId = outputDeviceId || 'default'
  }

  get isPlaying(): boolean {
    return this.playing
  }

  get durationMs(): number {
    return this.durationSec * 1000
  }

  /** Tarjeta de salida configurada (`default` = la del sistema). */
  get outputDevice(): string {
    return this.outputDeviceId
  }

  /**
   * Guarda la tarjeta de salida y, si el motor ya está activo, la aplica al
   * AudioContext. Lanza el error de Chromium para que la UI pueda explicarlo.
   */
  async setOutputDevice(deviceId: string): Promise<void> {
    this.outputDeviceId = deviceId || 'default'
    if (this.ctx) await routeAudioContext(this.ctx, this.outputDeviceId)
  }

  private readLevel(analyser: AnalyserNode, buffer: Uint8Array<ArrayBuffer> | null): number {
    const data = buffer && buffer.length === analyser.fftSize ? buffer : new Uint8Array(analyser.fftSize)
    analyser.getByteTimeDomainData(data)
    let sum = 0
    for (let i = 0; i < data.length; i++) {
      const value = (data[i] - 128) / 128
      sum += value * value
    }
    return Math.min(1, Math.sqrt(sum / data.length) * 3)
  }

  /** Nivel RMS normalizado (0..1) del master, para visualizar el meter. */
  getLevel(): number {
    const analyser = this.analyser
    if (!analyser) return 0
    if (!this.masterLevelBuffer || this.masterLevelBuffer.length !== analyser.fftSize) {
      this.masterLevelBuffer = new Uint8Array(analyser.fftSize)
    }
    return this.readLevel(analyser, this.masterLevelBuffer)
  }

  /** Nivel RMS normalizado (0..1) de una pista concreta o del master. */
  getLevelFor(id?: string): number {
    if (!id) return this.getLevel()
    const analyser = this.trackAnalyzers.get(id)
    if (!analyser) return 0
    let buffer = this.levelBuffers.get(id) ?? null
    if (!buffer || buffer.length !== analyser.fftSize) {
      buffer = new Uint8Array(analyser.fftSize)
      this.levelBuffers.set(id, buffer)
    }
    return this.readLevel(analyser, buffer)
  }

  getBuffers(): AudioBuffer[] {
    return this.tracks.map((track) => track.buffer)
  }

  getBuffer(id: string): AudioBuffer | null {
    return this.tracks.find((track) => track.id === id)?.buffer ?? null
  }

  /** Decodifica todos los stems; reemplaza cualquier sesión anterior. */
  async load(stems: MultitrackStem[], onProgress?: (progress: LoadProgress) => void): Promise<void> {
    this.dispose()

    const ctx = new AudioContext({ latencyHint: 'interactive' })
    this.ctx = ctx
    // Si el operador eligió una tarjeta, se aplica antes de decodificar. Si ya
    // no está conectada se sigue con la salida del sistema y la UI avisa.
    if (this.outputDeviceId !== 'default') {
      try {
        await routeAudioContext(ctx, this.outputDeviceId)
      } catch {
        this.outputDeviceId = 'default'
      }
    }
    this.master = ctx.createGain()
    this.analyser = ctx.createAnalyser()
    this.analyser.fftSize = 256
    // El master pasa una sola vez por el analizador y de ahí a la salida.
    this.master.connect(this.analyser)
    this.analyser.connect(ctx.destination)
    this.clickGain = ctx.createGain()
    this.clickGain.gain.value = this.clickVolume
    this.clickGain.connect(this.master)
    void ctx.resume()

    for (let index = 0; index < stems.length; index++) {
      const stem = stems[index]
      onProgress?.({ loaded: index, total: stems.length, name: stem.name })
      const source = mediaSrc(stem.url) ?? stem.url
      const response = await fetch(source)
      if (!response.ok) throw new Error(`No se pudo leer ${stem.name}`)
      const data = await response.arrayBuffer()
      const buffer = await ctx.decodeAudioData(data)
      const gain = ctx.createGain()
      const pan = ctx.createStereoPanner()
      const trackAnalyser = ctx.createAnalyser()
      trackAnalyser.fftSize = 256
      gain.connect(pan)
      pan.connect(trackAnalyser)
      trackAnalyser.connect(this.master)
      this.trackAnalyzers.set(stem.id, trackAnalyser)
      this.tracks.push({ id: stem.id, buffer, gain, pan })
      this.durationSec = Math.max(this.durationSec, buffer.duration)
    }

    onProgress?.({ loaded: stems.length, total: stems.length, name: '' })
    this.applyMix(stems)
  }

  /** Reproduce desde una posición (ms). Sin argumento continúa donde quedó. */
  play(fromMs?: number): void {
    const ctx = this.ctx
    if (!ctx || !this.tracks.length) return

    this.stopSources()
    const target = fromMs ?? this.offset * 1000
    const offset = Math.max(0, Math.min(this.durationSec - 0.02, target / 1000))
    const startAt = ctx.currentTime + 0.06
    for (const track of this.tracks) {
      const source = ctx.createBufferSource()
      source.buffer = track.buffer
      source.connect(track.gain)
      source.start(startAt, offset)
      this.sources.push(source)
    }
    void ctx.resume()
    this.playing = true
    this.startedAt = startAt
    this.offset = offset
    this.startClick()
  }

  pause(): void {
    if (!this.playing) return
    this.offset = this.getPositionSec()
    this.stopSources()
    this.playing = false
    this.stopClick()
  }

  stop(): void {
    this.stopSources()
    this.playing = false
    this.offset = 0
    this.stopClick()
  }

  seek(ms: number): void {
    const sec = Math.max(0, Math.min(this.durationSec, ms / 1000))
    if (this.playing) this.play(sec * 1000)
    else this.offset = sec
  }

  getPositionSec(): number {
    if (!this.ctx || !this.playing) return this.offset
    return Math.min(this.durationSec, this.offset + Math.max(0, this.ctx.currentTime - this.startedAt))
  }

  getPositionMs(): number {
    return this.getPositionSec() * 1000
  }

  /** Aplica volumen, mute, solo y pan de cada pista. */
  applyMix(stems: MultitrackStem[]): void {
    const ctx = this.ctx
    if (!ctx) return
    const soloActive = stems.some((stem) => stem.solo)
    const byId = new Map(stems.map((stem) => [stem.id, stem]))
    for (const track of this.tracks) {
      const stem = byId.get(track.id)
      if (!stem) continue
      const audible = soloActive ? stem.solo : !stem.muted
      const value = audible ? Math.max(0, stem.gain) : 0
      track.gain.gain.setTargetAtTime(value, ctx.currentTime, 0.015)
      track.pan.pan.setTargetAtTime(Math.max(-1, Math.min(1, stem.pan)), ctx.currentTime, 0.015)
    }
  }

  setMaster(value: number): void {
    if (!this.ctx || !this.master) return
    this.master.gain.setTargetAtTime(Math.max(0, value), this.ctx.currentTime, 0.02)
  }

  /** Activa/desactiva el click y ajusta su tempo. */
  setClick(enabled: boolean, volume: number, bpm: number): void {
    const ctx = this.ctx
    const changedTempo = this.bpm !== bpm
    const changedEnabled = this.clickEnabled !== enabled
    this.clickEnabled = enabled
    this.bpm = Math.max(30, Math.min(300, bpm))
    this.clickVolume = volume
    if (ctx && this.clickGain) {
      this.clickGain.gain.setTargetAtTime(volume, ctx.currentTime, 0.02)
    }
    if (!enabled) {
      this.stopClick()
      return
    }
    if (this.playing && (changedTempo || changedEnabled)) this.startClick()
  }

  dispose(): void {
    this.stopClick()
    this.stopSources()
    this.tracks = []
    this.playing = false
    this.offset = 0
    this.durationSec = 0
    const ctx = this.ctx
    this.ctx = null
    this.master = null
    this.analyser = null
    this.trackAnalyzers.clear()
    this.levelBuffers.clear()
    this.masterLevelBuffer = null
    this.clickGain = null
    if (ctx) void ctx.close().catch(() => undefined)
  }

  private stopSources(): void {
    for (const source of this.sources) {
      try {
        source.stop()
      } catch {
        // Ya estaba detenida.
      }
      try {
        source.disconnect()
      } catch {
        // Sin conexiones.
      }
    }
    this.sources = []
  }

  private startClick(): void {
    this.stopClick()
    if (!this.clickEnabled || !this.playing) return
    const beatSec = 60 / this.bpm
    this.nextClickBeat = Math.ceil(this.getPositionSec() / beatSec - 0.001)
    this.clickTimer = window.setInterval(() => this.scheduleClick(), 40)
    this.scheduleClick()
  }

  private stopClick(): void {
    if (this.clickTimer !== null) {
      window.clearInterval(this.clickTimer)
      this.clickTimer = null
    }
  }

  private scheduleClick(): void {
    const ctx = this.ctx
    if (!ctx || !this.playing || !this.clickEnabled || !this.clickGain) return
    const beatSec = 60 / this.bpm
    const position = this.getPositionSec()
    const horizon = 0.15
    while (this.nextClickBeat * beatSec - position < horizon) {
      const when = ctx.currentTime + (this.nextClickBeat * beatSec - position)
      if (when >= ctx.currentTime) this.click(when, this.nextClickBeat % 4 === 0)
      this.nextClickBeat += 1
    }
  }

  private click(when: number, accent: boolean): void {
    const ctx = this.ctx
    const output = this.clickGain
    if (!ctx || !output) return
    const oscillator = ctx.createOscillator()
    const envelope = ctx.createGain()
    oscillator.frequency.value = accent ? CLICK_ACCENT : CLICK_BEAT
    envelope.gain.setValueAtTime(0.0001, when)
    envelope.gain.exponentialRampToValueAtTime(0.9, when + 0.002)
    envelope.gain.exponentialRampToValueAtTime(0.0001, when + 0.06)
    oscillator.connect(envelope)
    envelope.connect(output)
    oscillator.start(when)
    oscillator.stop(when + 0.08)
  }
}

/** Picos normalizados (0..1) para dibujar la forma de onda del mix. */
export function computePeaks(buffers: AudioBuffer[], buckets = 1400): Float32Array {
  const peaks = new Float32Array(buckets)
  if (!buffers.length) return peaks
  for (const buffer of buffers) {
    const data = buffer.getChannelData(0)
    const step = Math.max(1, Math.floor(data.length / buckets))
    for (let bucket = 0; bucket < buckets; bucket++) {
      const start = bucket * step
      const end = Math.min(data.length, start + step)
      let max = 0
      for (let i = start; i < end; i += 8) {
        const value = Math.abs(data[i])
        if (value > max) max = value
      }
      peaks[bucket] += max / buffers.length
    }
  }
  return peaks
}

const yieldToUi = (): Promise<void> =>
  new Promise((resolve) => {
    window.setTimeout(resolve, 0)
  })

/**
 * Igual que `computePeaks` pero cede el hilo cada pocos buckets. Con muchas
 * pistas la versión síncrona bloquea la interfaz varios segundos.
 */
export async function computePeaksAsync(
  buffers: AudioBuffer[],
  buckets = 1400,
  onProgress?: (ratio: number) => void,
): Promise<Float32Array> {
  const peaks = new Float32Array(buckets)
  if (!buffers.length) return peaks
  for (let index = 0; index < buffers.length; index++) {
    const data = buffers[index].getChannelData(0)
    const step = Math.max(1, Math.floor(data.length / buckets))
    for (let bucket = 0; bucket < buckets; bucket++) {
      const start = bucket * step
      const end = Math.min(data.length, start + step)
      let max = 0
      for (let i = start; i < end; i += 8) {
        const value = Math.abs(data[i])
        if (value > max) max = value
      }
      peaks[bucket] += max / buffers.length
      if (bucket % 150 === 149) {
        onProgress?.((index + bucket / buckets) / buffers.length)
        await yieldToUi()
      }
    }
  }
  return peaks
}

/**
 * Detecta inicios de voz/energía (onsets) para pegar los toques del operador.
 * Devuelve tiempos en milisegundos.
 */
export function computeOnsets(buffers: AudioBuffer[], hopSec = 0.02): number[] {
  if (!buffers.length) return []
  const sampleRate = buffers[0].sampleRate
  const hop = Math.max(1, Math.floor(sampleRate * hopSec))
  const frames = Math.ceil(Math.max(...buffers.map((buffer) => buffer.length)) / hop)
  const energy = new Float32Array(frames)

  for (const buffer of buffers) {
    const data = buffer.getChannelData(0)
    for (let frame = 0; frame < frames; frame++) {
      const start = frame * hop
      const end = Math.min(data.length, start + hop)
      let sum = 0
      let count = 0
      for (let i = start; i < end; i += 4) {
        sum += data[i] * data[i]
        count += 1
      }
      if (count) energy[frame] += Math.sqrt(sum / count)
    }
  }

  let max = 0
  for (const value of energy) if (value > max) max = value
  if (!max) return []

  const onsets: number[] = []
  let last = -Infinity
  for (let frame = 2; frame < frames - 2; frame++) {
    const value = energy[frame] / max
    if (value < 0.1) continue
    const previous = energy[frame - 1] / max
    const next = energy[frame + 1] / max
    if (value < previous || value < next) continue
    const ms = frame * hopSec * 1000
    if (ms - last < 120) continue
    onsets.push(ms)
    last = ms
  }
  return onsets
}

/** Pega un tiempo al onset más cercano dentro de una ventana. */
export function snapToOnset(ms: number, onsets: number[], windowMs = 600): number {
  let best = ms
  let bestDistance = windowMs
  for (const onset of onsets) {
    const distance = Math.abs(onset - ms)
    if (distance < bestDistance) {
      best = onset
      bestDistance = distance
    }
  }
  return best
}
