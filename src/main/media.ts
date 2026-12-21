import fs from 'node:fs'
import path from 'node:path'
import { app } from 'electron'
import { uid } from '../shared/utils'

export const mediaDir = path.join(app.getPath('userData'), 'media')

const MIME: Record<string, string> = {
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.jfif': 'image/jpeg',
  '.png': 'image/png',
  '.webp': 'image/webp',
  '.gif': 'image/gif',
  '.svg': 'image/svg+xml',
  '.bmp': 'image/bmp',
  '.avif': 'image/avif',
  '.ico': 'image/x-icon',
  '.mp4': 'video/mp4',
  '.webm': 'video/webm',
  '.mov': 'video/quicktime',
  '.mp3': 'audio/mpeg',
  '.wav': 'audio/wav',
  '.m4a': 'audio/mp4',
  '.aac': 'audio/aac',
  '.ogg': 'audio/ogg',
  '.oga': 'audio/ogg',
}

const EXT: Record<string, string> = {
  'image/jpeg': '.jpg',
  'image/png': '.png',
  'image/webp': '.webp',
  'image/gif': '.gif',
  'image/svg+xml': '.svg',
  'image/bmp': '.bmp',
  'image/avif': '.avif',
  'image/x-icon': '.ico',
  'video/mp4': '.mp4',
  'video/webm': '.webm',
  'video/quicktime': '.mov',
  'audio/mpeg': '.mp3',
  'audio/wav': '.wav',
  'audio/mp4': '.m4a',
  'audio/aac': '.aac',
  'audio/ogg': '.ogg',
}

export function ensureMediaDir(): void {
  fs.mkdirSync(mediaDir, { recursive: true })
}

export function mediaUrl(filename: string): string {
  return `media:///${filename}`
}

export function mediaPathFromUrl(url: string): string {
  const name = path.basename(new URL(url).pathname)
  return path.join(mediaDir, name)
}

export function isVideo(name: string): boolean {
  return /\.(mp4|webm|mov)$/i.test(name)
}

export function isAudio(name: string): boolean {
  return /\.(mp3|wav|m4a|aac|ogg|oga)$/i.test(name)
}

export function mediaKind(name: string): 'image' | 'video' | 'audio' {
  if (isVideo(name)) return 'video'
  if (isAudio(name)) return 'audio'
  return 'image'
}

export function copyToMedia(source: string, originalName: string): { id: string; name: string; kind: 'image' | 'video' | 'audio'; url: string } {
  ensureMediaDir()
  const ext = path.extname(originalName).toLowerCase() || '.bin'
  const id = `${uid('m-')}${ext}`
  fs.copyFileSync(source, path.join(mediaDir, id))
  return { id, name: originalName, kind: mediaKind(id), url: mediaUrl(id) }
}

/** Guarda un buffer (por ejemplo, una imagen extraída de un .pptx) en la carpeta de medios. */
export function writeMediaData(name: string, data: ArrayBuffer | Buffer): string {
  ensureMediaDir()
  const ext = path.extname(name).toLowerCase() || '.png'
  const id = `${uid('m-')}${ext}`
  fs.writeFileSync(path.join(mediaDir, id), Buffer.isBuffer(data) ? data : Buffer.from(new Uint8Array(data)))
  return mediaUrl(id)
}

export function fileToDataUrl(file: string): string | null {
  try {
    const buffer = fs.readFileSync(file)
    const mime = MIME[path.extname(file).toLowerCase()] ?? 'application/octet-stream'
    return `data:${mime};base64,${buffer.toString('base64')}`
  } catch {
    return null
  }
}

export function dataUrlToMedia(dataUrl: string): string | null {
  const match = /^data:([^;]+);base64,(.*)$/s.exec(dataUrl)
  if (!match) return null
  const mime = match[1]
  const ext = EXT[mime]
  if (!ext) return null
  ensureMediaDir()
  const id = `${uid('m-')}${ext}`
  fs.writeFileSync(path.join(mediaDir, id), Buffer.from(match[2], 'base64'))
  return mediaUrl(id)
}
