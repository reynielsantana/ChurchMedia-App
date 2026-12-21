/** Traduce media:/// a una URL usable en el navegador remoto. */
export function mediaSrc(url?: string | null): string | undefined {
  if (!url) return undefined
  if (!url.startsWith('media:///')) return url
  const name = url.slice('media:///'.length)
  return window.electronAPI ? url : `/media/${encodeURIComponent(name)}`
}

const MIME: Record<string, string> = {
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.jfif': 'image/jpeg',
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
}

export function mimeFromName(name: string): string {
  const ext = name.slice(name.lastIndexOf('.')).toLowerCase()
  return MIME[ext] ?? 'application/octet-stream'
}
