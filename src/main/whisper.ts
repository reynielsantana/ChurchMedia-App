import { spawn } from 'node:child_process'
import crypto from 'node:crypto'
import fs from 'node:fs'
import path from 'node:path'
import { app } from 'electron'
import JSZip from 'jszip'
import type { TranscribedWord, WhisperProgress, WhisperStatus } from '../shared/types'
import { logError } from './log'

/**
 * Motor de voz local de las funciones inteligentes («Detectar letras» y
 * «Seguir lectura»): whisper.cpp + modelo ggml-small, descargados una sola
 * vez bajo demanda a userData/whisper y usados 100% offline después.
 * Nada de esto va en el instalador.
 *
 * Fuentes oficiales verificadas el 2026-12-22:
 *  - Binario Windows x64: ggml-org/whisper.cpp release b5454,
 *    whisper-bin-x64.zip (8,928,640 bytes, sha256 publicado por GitHub).
 *  - Binario Linux x64: whisper-bin-ubuntu-x64.tar.gz (10,364,195 bytes).
 *  - macOS: el proyecto oficial solo publica un XCFramework (librería, sin
 *    ejecutable whisper-cli), así que en Mac el motor queda «no disponible
 *    todavía» con mensaje claro hasta tener binario propio compilado en CI.
 *  - Modelo: huggingface.co/ggerganov/whisper.cpp ggml-small.bin
 *    (487,601,967 bytes, sha256 del LFS publicado por Hugging Face).
 */

const RELEASE = 'b5454'
const MODEL = {
  url: 'https://huggingface.co/ggerganov/whisper.cpp/resolve/main/ggml-small.bin',
  file: 'ggml-small.bin',
  size: 487_601_967,
  sha256: '1be3a9b2063867b937e64e2ec7483364a79917e157fa98c5d94b5c1fffea987b',
}

interface BinaryAsset {
  url: string
  file: string
  size: number
  sha256: string
  exe: string
}

function binaryAsset(): BinaryAsset | null {
  if (process.platform === 'win32' && process.arch === 'x64') {
    return {
      url: `https://github.com/ggml-org/whisper.cpp/releases/download/${RELEASE}/whisper-bin-x64.zip`,
      file: 'whisper-bin-x64.zip',
      size: 8_928_640,
      sha256: '6ba69e3482d7826214f90a6a9c84ca07782aec1e1d0c6a7c30c994fd5d816ccb',
      exe: 'whisper-cli.exe',
    }
  }
  if (process.platform === 'linux' && process.arch === 'x64') {
    return {
      url: `https://github.com/ggml-org/whisper.cpp/releases/download/${RELEASE}/whisper-bin-ubuntu-x64.tar.gz`,
      file: 'whisper-bin-ubuntu-x64.tar.gz',
      size: 10_364_195,
      sha256: 'a72becf15d7917f990f6313867a52638b82b7f9ef237fb0c980dac56a135781c',
      exe: 'whisper-cli',
    }
  }
  return null
}

function whisperDir(): string {
  return path.join(app.getPath('userData'), 'whisper')
}

function findExe(dir: string, exeName: string): string | null {
  if (!fs.existsSync(dir)) return null
  const stack = [dir]
  while (stack.length) {
    const current = stack.pop() as string
    for (const entry of fs.readdirSync(current, { withFileTypes: true })) {
      const full = path.join(current, entry.name)
      if (entry.isDirectory()) stack.push(full)
      else if (entry.name === exeName) return full
    }
  }
  return null
}

let ensuring: Promise<WhisperStatus> | null = null
const progressListeners = new Set<(progress: WhisperProgress) => void>()

function broadcastProgress(progress: WhisperProgress): void {
  for (const listener of progressListeners) {
    try {
      listener(progress)
    } catch {
      // Un oyente roto no detiene la descarga.
    }
  }
}

export function whisperStatus(): WhisperStatus {
  const asset = binaryAsset()
  if (!asset) {
    return {
      ready: false,
      supported: false,
      message:
        process.platform === 'darwin'
          ? 'Las funciones inteligentes todavía no están disponibles en Mac. Estamos trabajando en ello.'
          : 'Las funciones inteligentes no están disponibles en esta computadora.',
    }
  }
  const dir = whisperDir()
  const exe = findExe(path.join(dir, 'bin'), asset.exe)
  const modelPath = path.join(dir, MODEL.file)
  const modelOk = fs.existsSync(modelPath) && fs.statSync(modelPath).size === MODEL.size
  if (exe && modelOk) return { ready: true, supported: true }
  return {
    ready: false,
    supported: true,
    downloading: ensuring !== null,
    message: 'Falta descargar el motor de voz (una sola vez, unos 475 MB).',
  }
}

async function sha256File(file: string): Promise<string> {
  const hash = crypto.createHash('sha256')
  await new Promise<void>((resolve, reject) => {
    const stream = fs.createReadStream(file)
    stream.on('data', (chunk) => hash.update(chunk as Buffer))
    stream.on('end', resolve)
    stream.on('error', reject)
  })
  return hash.digest('hex')
}

/** Descarga con reanudación (.part + Range) y progreso. */
async function download(
  url: string,
  dest: string,
  expectedSize: number,
  onPercent: (percent: number) => void,
): Promise<void> {
  const part = `${dest}.part`
  let offset = fs.existsSync(part) ? fs.statSync(part).size : 0
  if (offset >= expectedSize) offset = 0
  const headers: Record<string, string> = {}
  if (offset > 0) headers.Range = `bytes=${offset}-`
  const response = await fetch(url, { headers, redirect: 'follow' })
  if (!response.ok && response.status !== 206) {
    throw new Error(`La descarga falló (HTTP ${response.status}). Revisa tu conexión e inténtalo de nuevo.`)
  }
  if (offset > 0 && response.status !== 206) offset = 0 // el servidor ignoró el Range
  if (!response.body) throw new Error('La descarga no devolvió datos. Inténtalo de nuevo.')
  const out = fs.createWriteStream(part, { flags: offset > 0 ? 'a' : 'w' })
  let received = offset
  const reader = response.body.getReader()
  try {
    for (;;) {
      const { done, value } = await reader.read()
      if (done) break
      received += value.byteLength
      await new Promise<void>((resolve, reject) => {
        out.write(Buffer.from(value), (error) => (error ? reject(error) : resolve()))
      })
      onPercent(Math.min(1, received / expectedSize))
    }
  } finally {
    await new Promise<void>((resolve) => out.end(resolve))
  }
  if (received !== expectedSize) {
    throw new Error('La descarga quedó incompleta. Vuelve a intentarlo y continuará donde iba.')
  }
  fs.renameSync(part, dest)
}

export function ensureWhisper(onProgress: (progress: WhisperProgress) => void): Promise<WhisperStatus> {
  // Todos los oyentes reciben el progreso, también si la descarga ya iba
  // en curso pedida desde la otra función inteligente.
  progressListeners.add(onProgress)
  if (ensuring) {
    return ensuring.finally(() => progressListeners.delete(onProgress))
  }
  ensuring = (async (): Promise<WhisperStatus> => {
    const asset = binaryAsset()
    const status = whisperStatus()
    if (!asset) return status
    if (status.ready) return status
    const dir = whisperDir()
    fs.mkdirSync(dir, { recursive: true })
    try {
      // Binario
      const binDir = path.join(dir, 'bin')
      if (!findExe(binDir, asset.exe)) {
        const archive = path.join(dir, asset.file)
        if (!fs.existsSync(archive) || fs.statSync(archive).size !== asset.size) {
          broadcastProgress({ phase: 'binary', percent: 0, message: 'Descargando el motor de voz…' })
          await download(asset.url, archive, asset.size, (percent) =>
            broadcastProgress({ phase: 'binary', percent, message: 'Descargando el motor de voz…' }),
          )
        }
        broadcastProgress({ phase: 'verify', percent: 0, message: 'Verificando la descarga…' })
        const digest = await sha256File(archive)
        if (digest !== asset.sha256) {
          fs.rmSync(archive, { force: true })
          throw new Error('La descarga del motor no pasó la verificación. Inténtalo de nuevo.')
        }
        fs.mkdirSync(binDir, { recursive: true })
        if (asset.file.endsWith('.zip')) {
          const zip = await JSZip.loadAsync(fs.readFileSync(archive))
          for (const entry of Object.values(zip.files)) {
            if (entry.dir) continue
            const target = path.join(binDir, path.basename(entry.name))
            fs.writeFileSync(target, await entry.async('nodebuffer'))
          }
        } else {
          await run('tar', ['-xzf', archive, '-C', binDir], 60_000)
        }
        fs.rmSync(archive, { force: true })
      }
      // Modelo
      const modelPath = path.join(dir, MODEL.file)
      if (!fs.existsSync(modelPath) || fs.statSync(modelPath).size !== MODEL.size) {
        broadcastProgress({ phase: 'model', percent: 0, message: 'Descargando el modelo de voz en español (unos 475 MB, una sola vez)…' })
        await download(MODEL.url, modelPath, MODEL.size, (percent) =>
          broadcastProgress({
            phase: 'model',
            percent,
            message: 'Descargando el modelo de voz en español (unos 475 MB, una sola vez)…',
          }),
        )
      }
      broadcastProgress({ phase: 'verify', percent: 0.5, message: 'Verificando el modelo…' })
      const modelDigest = await sha256File(modelPath)
      if (modelDigest !== MODEL.sha256) {
        fs.rmSync(modelPath, { force: true })
        throw new Error('El modelo descargado no pasó la verificación. Inténtalo de nuevo.')
      }
      broadcastProgress({ phase: 'done', percent: 1, message: 'Motor de voz listo.' })
      return whisperStatus()
    } catch (error) {
      logError('whisper:ensure', error)
      const message =
        error instanceof Error ? error.message : 'No se pudo descargar el motor de voz. Revisa tu conexión.'
      broadcastProgress({ phase: 'error', percent: 0, message })
      return { ready: false, supported: true, message }
    }
  })().finally(() => {
    ensuring = null
    progressListeners.delete(onProgress)
  })
  return ensuring
}

function run(command: string, args: string[], timeoutMs: number): Promise<{ stdout: string; stderr: string }> {
  return new Promise((resolve, reject) => {
    const child = spawn(command, args, { windowsHide: true })
    let stdout = ''
    let stderr = ''
    const timer = setTimeout(() => {
      child.kill()
      reject(new Error('El análisis tardó demasiado y se detuvo.'))
    }, timeoutMs)
    child.stdout.on('data', (chunk) => (stdout += chunk))
    child.stderr.on('data', (chunk) => (stderr += chunk))
    child.on('error', (error) => {
      clearTimeout(timer)
      reject(error)
    })
    child.on('close', (code) => {
      clearTimeout(timer)
      if (code === 0) resolve({ stdout, stderr })
      else reject(new Error(`whisper-cli salió con código ${code}: ${stderr.slice(-500)}`))
    })
  })
}

interface WhisperJson {
  transcription?: Array<{
    offsets?: { from: number; to: number }
    text?: string
    tokens?: Array<{
      text?: string
      id?: number
      t_dtw?: number
      offsets?: { from: number; to: number }
    }>
  }>
}

/**
 * Transcribe un WAV 16 kHz mono con tiempos por palabra.
 *
 * IMPORTANTE (medido con audio real el 2026-12-22): los offsets normales de
 * whisper.cpp (-ml 1) NO son tiempos reales: reparten las palabras desde el
 * inicio de cada ventana de 30 s ignorando intros y silencios (una intro de
 * 6 s colocaba el primer cue en 0 y el último en 60 s en una canción de
 * 36 s; error medio 3,2 s por línea). Los tiempos buenos salen de DTW
 * (-dtw small -nfa -ojf): cada token trae t_dtw en centisegundos y el error
 * medido baja a ~0,44 s, con un sesgo sistemático de +0,4 s que corrige la
 * alineación. Sin DTW (Seguir lectura, donde solo importa el texto) se usa
 * la salida por palabra de siempre, más rápida.
 */
export async function transcribeWav(
  wav: Buffer,
  options: { language?: string; prompt?: string; wordTimes?: boolean } = {},
): Promise<TranscribedWord[]> {
  const asset = binaryAsset()
  if (!asset) throw new Error(whisperStatus().message ?? 'Motor de voz no disponible.')
  const dir = whisperDir()
  const exe = findExe(path.join(dir, 'bin'), asset.exe)
  const modelPath = path.join(dir, MODEL.file)
  if (!exe || !fs.existsSync(modelPath)) {
    throw new Error('El motor de voz todavía no está descargado.')
  }
  const tmpBase = path.join(dir, `tmp-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`)
  const wavPath = `${tmpBase}.wav`
  fs.writeFileSync(wavPath, wav)
  try {
    const args = [
      '-m', modelPath,
      '-f', wavPath,
      '-l', options.language ?? 'es',
      '-sns',
      '-of', tmpBase,
      '-nt',
      '-np',
      // Determinista y sin caídas a temperaturas altas que inventan texto
      // en los silencios/intros musicales.
      '-tp', '0',
      '-nf',
    ]
    if (options.wordTimes) {
      // DTW exige flash-attention apagado; sin -nfa, t_dtw viene en -1.
      args.push('-ojf', '-dtw', 'small', '-nfa')
    } else {
      args.push('-ml', '1', '-sow', '-oj')
    }
    if (options.prompt) args.push('--prompt', options.prompt.slice(0, 600))
    // Una canción de 6 minutos con el modelo small en CPU modesta puede
    // tardar varios minutos; el límite es generoso pero finito.
    await run(exe, args, 30 * 60_000)
    const jsonPath = `${tmpBase}.json`
    const parsed = JSON.parse(fs.readFileSync(jsonPath, 'utf8')) as WhisperJson
    const words: TranscribedWord[] = []
    for (const segment of parsed.transcription ?? []) {
      if (options.wordTimes && segment.tokens?.length) {
        // Agrupa tokens en palabras: un token que empieza con espacio abre
        // palabra nueva. t_dtw viene en centisegundos.
        let current: TranscribedWord | null = null
        for (const token of segment.tokens) {
          if ((token.id ?? 0) >= 50257) continue // tokens especiales
          const raw = token.text ?? ''
          if (!raw) continue
          const atMs = token.t_dtw !== undefined && token.t_dtw >= 0
            ? token.t_dtw * 10
            : (token.offsets?.from ?? segment.offsets?.from ?? 0)
          if (/^\s/.test(raw) || !current) {
            if (current && current.text) words.push(current)
            current = { text: raw.trim(), startMs: atMs, endMs: atMs }
          } else {
            current.text += raw.trim()
            current.endMs = atMs
          }
        }
        if (current && current.text) words.push(current)
        continue
      }
      const text = (segment.text ?? '').trim()
      // Descarta marcas tipo [Música] o (aplausos): no son letra.
      if (!text || !segment.offsets || /^[\[(]/.test(text)) continue
      const parts = text.split(/\s+/)
      const span = Math.max(1, segment.offsets.to - segment.offsets.from)
      parts.forEach((part, index) => {
        words.push({
          text: part,
          startMs: Math.round(segment.offsets!.from + (span * index) / parts.length),
          endMs: Math.round(segment.offsets!.from + (span * (index + 1)) / parts.length),
        })
      })
    }
    // Fuera marcas y palabras sin letras; orden cronológico estricto.
    return words
      .filter((word) => /[a-záéíóúñü]/i.test(word.text) && !/^[\[(]/.test(word.text))
      .sort((a, b) => a.startMs - b.startMs)
  } catch (error) {
    logError('whisper:transcribe', error)
    throw error instanceof Error
      ? new Error('No se pudo analizar el audio. Revisa que la pista tenga voz y vuelve a intentarlo.')
      : error
  } finally {
    fs.rmSync(wavPath, { force: true })
    fs.rmSync(`${tmpBase}.json`, { force: true })
  }
}
