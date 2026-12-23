import type { MediaAsset, MediaAssetKind, Slide } from '../shared/types'
import { uid } from '../shared/utils'
import { mediaSrc, mimeFromName } from './media'
import { askRemotePin, remotePinHeaders } from './remotePin'

export const MEDIA_EXT = /\.(jpe?g|jfif|png|webp|gif|svg|bmp|avif|mp4|webm|mov|mp3|wav|m4a|aac|ogg)$/i

export function kindOfFile(file: File): MediaAssetKind | null {
  if (file.type.startsWith('video/') || /\.(mp4|webm|mov)$/i.test(file.name)) return 'video'
  if (file.type.startsWith('audio/') || /\.(mp3|wav|m4a|aac|ogg)$/i.test(file.name)) return 'audio'
  if (file.type.startsWith('image/') || /\.(jpe?g|jfif|png|webp|gif|svg|bmp|avif)$/i.test(file.name)) return 'image'
  return null
}

/** Huella ligera: nombre + tamaño + hash de una muestra del contenido. */
export async function fingerprint(file: File): Promise<string> {
  const sample = await file.slice(0, 262144).arrayBuffer().catch(() => new ArrayBuffer(0))
  let hash = 0
  const bytes = new Uint8Array(sample)
  for (let i = 0; i < bytes.length; i += 997) hash = (hash * 31 + bytes[i]) >>> 0
  return `${file.name.toLowerCase()}|${file.size}|${hash.toString(16)}`
}

async function uploadWeb(file: File): Promise<string> {
  const send = () =>
    fetch(`/media?name=${encodeURIComponent(file.name)}`, {
      method: 'POST',
      headers: { 'Content-Type': mimeFromName(file.name), ...remotePinHeaders() },
      body: file,
    })
  let response = await send()
  if (response.status === 401 && askRemotePin()) response = await send()
  const data = (await response.json().catch(() => null)) as { url?: string; error?: string } | null
  if (!response.ok || !data?.url) throw new Error(data?.error ?? 'No se pudo subir el archivo')
  return data.url
}

/** Duración y miniatura de un vídeo/audio, capturadas en el propio renderer. */
export function probeMedia(url: string, kind: MediaAssetKind): Promise<{ durationMs?: number; thumb?: string }> {
  return new Promise((resolve) => {
    if (kind === 'image') return resolve({})
    const el = document.createElement(kind === 'video' ? 'video' : 'audio') as HTMLVideoElement
    el.muted = true
    el.preload = 'metadata'
    el.src = mediaSrc(url) ?? url
    const done = (value: { durationMs?: number; thumb?: string }) => {
      el.removeAttribute('src')
      resolve(value)
    }
    const timer = setTimeout(() => done({}), 8000)
    el.onloadedmetadata = () => {
      const durationMs = Number.isFinite(el.duration) ? Math.round(el.duration * 1000) : undefined
      if (kind !== 'video') {
        clearTimeout(timer)
        return done({ durationMs })
      }
      el.currentTime = Math.min(1, (el.duration || 2) / 4)
      el.onseeked = () => {
        try {
          const canvas = document.createElement('canvas')
          const scale = Math.min(1, 320 / (el.videoWidth || 320))
          canvas.width = Math.max(2, Math.round((el.videoWidth || 320) * scale))
          canvas.height = Math.max(2, Math.round((el.videoHeight || 180) * scale))
          canvas.getContext('2d')?.drawImage(el, 0, 0, canvas.width, canvas.height)
          clearTimeout(timer)
          done({ durationMs, thumb: canvas.toDataURL('image/jpeg', 0.65) })
        } catch {
          clearTimeout(timer)
          done({ durationMs })
        }
      }
    }
    el.onerror = () => {
      clearTimeout(timer)
      done({})
    }
  })
}

/** Importa un archivo soltado/elegido y devuelve el activo listo para la biblioteca. */
export async function importFileToLibrary(file: File, fp: string): Promise<MediaAsset> {
  const kind = kindOfFile(file)
  if (!kind) throw new Error(`Tipo no soportado: ${file.name}`)
  const url = window.electronAPI
    ? (await window.electronAPI.mediaImportBuffer(file.name, await file.arrayBuffer())).url
    : await uploadWeb(file)
  const probe = await probeMedia(url, kind)
  return {
    id: uid('ma-'),
    name: file.name.replace(/\.[^.]+$/, ''),
    kind,
    url,
    thumb: probe.thumb,
    tags: [],
    favorite: false,
    size: file.size,
    durationMs: probe.durationMs,
    fingerprint: fp,
    addedAt: Date.now(),
  }
}

export function assetToSlide(asset: MediaAsset): Slide {
  return {
    id: uid('s-'),
    kind: asset.kind,
    title: asset.name,
    caption: asset.name,
    lines: [],
    mediaUrl: asset.url,
    mediaKind: asset.kind,
    mediaName: asset.name,
  }
}

/** Recorre archivos y carpetas soltados (webkitGetAsEntry). */
export async function filesFromDrop(dataTransfer: DataTransfer): Promise<File[]> {
  const files: File[] = []
  const walk = async (entry: FileSystemEntry): Promise<void> => {
    if (entry.isFile) {
      const file = await new Promise<File | null>((resolve) =>
        (entry as FileSystemFileEntry).file(resolve, () => resolve(null)),
      )
      if (file && MEDIA_EXT.test(file.name)) files.push(file)
    } else if (entry.isDirectory) {
      const reader = (entry as FileSystemDirectoryEntry).createReader()
      let batch: FileSystemEntry[] = []
      do {
        batch = await new Promise<FileSystemEntry[]>((resolve) => reader.readEntries(resolve, () => resolve([])))
        for (const child of batch) await walk(child)
      } while (batch.length)
    }
  }
  const entries = [...dataTransfer.items]
    .map((item) => item.webkitGetAsEntry?.())
    .filter((entry): entry is FileSystemEntry => Boolean(entry))
  if (entries.length) {
    for (const entry of entries) await walk(entry)
  } else {
    files.push(...[...dataTransfer.files].filter((file) => MEDIA_EXT.test(file.name)))
  }
  return files
}

export function formatSize(bytes?: number): string {
  if (!bytes) return ''
  if (bytes < 1024 * 1024) return `${Math.max(1, Math.round(bytes / 1024))} KB`
  return `${(bytes / 1024 / 1024).toFixed(1)} MB`
}

export function formatDuration(ms?: number): string {
  if (!ms) return ''
  const total = Math.round(ms / 1000)
  return `${Math.floor(total / 60)}:${String(total % 60).padStart(2, '0')}`
}
