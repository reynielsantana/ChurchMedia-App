import http from 'node:http'
import type { Server, ServerResponse } from 'node:http'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { getLive, getStore, setLive, onLiveChange } from './runtime'
import { loadBibleCatalog, loadBundledBible, loadBundledBibleById } from './bible'
import { ensureMediaDir, mediaDir, mediaUrl } from './media'
import { DEFAULT_TEXT_TEMPLATE, formatSlideText, uid } from '../shared/utils'
import type { AppData, LiveState, MultitrackCue, RemoteInfo, Slide } from '../shared/types'
import { packSong } from '../shared/slides'

/** Directorio con el build de producción (dist). */
const DIST_DIR = path.join(__dirname, '..', '..', 'dist')

const MIME: Record<string, string> = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.png': 'image/png',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.jfif': 'image/jpeg',
  '.svg': 'image/svg+xml',
  '.webp': 'image/webp',
  '.gif': 'image/gif',
  '.bmp': 'image/bmp',
  '.avif': 'image/avif',
  '.ico': 'image/x-icon',
  '.woff': 'font/woff',
  '.woff2': 'font/woff2',
  '.ttf': 'font/ttf',
  '.mp4': 'video/mp4',
  '.webm': 'video/webm',
  '.mov': 'video/quicktime',
  '.mp3': 'audio/mpeg',
  '.wav': 'audio/wav',
  '.m4a': 'audio/mp4',
  '.aac': 'audio/aac',
  '.ogg': 'audio/ogg',
  '.pptx': 'application/vnd.openxmlformats-officedocument.presentationml.presentation',
}

export let serverPort = Number(process.env.CPS_PORT ?? 8080)
let activePort = serverPort
let serverError: string | null = null

let activeServer: Server | null = null
const sseClients = new Set<ServerResponse>()

/** Direcciones IPv4 locales aptas para el control remoto (excluye loopback y APIPA). */
export function localIpAddresses(): string[] {
  const found = new Set<string>()
  for (const entries of Object.values(os.networkInterfaces())) {
    for (const entry of entries ?? []) {
      if (entry.family !== 'IPv4' || entry.internal) continue
      const first = Number(entry.address.split('.')[0])
      if (first === 169) continue
      found.add(entry.address)
    }
  }
  const list = [...found]
  return list.sort((a, b) => {
    const rank = (ip: string) => (ip.startsWith('192.168.') ? 0 : ip.startsWith('10.') ? 1 : 2)
    return rank(a) - rank(b)
  })
}

export function isServerRunning(): boolean {
  return Boolean(activeServer?.listening)
}

export function remoteInfo(enabled: boolean): RemoteInfo {
  const ips = localIpAddresses()
  const running = isServerRunning()
  const port = running ? activePort : serverPort
  return {
    enabled,
    running,
    port,
    ips,
    url: enabled && running && ips[0] ? `http://${ips[0]}:${port}/?window=control` : null,
    error: serverError,
  }
}

function sendJson(res: ServerResponse, status: number, body: unknown): void {
  const payload = JSON.stringify(body)
  res.writeHead(status, {
    'Content-Type': 'application/json; charset=utf-8',
    'Cache-Control': 'no-store',
    'Access-Control-Allow-Origin': '*',
  })
  res.end(payload)
}

function serveStatic(req: http.IncomingMessage, res: ServerResponse, pathname: string): boolean {
  let relative = decodeURIComponent(pathname).replace(/^\/+/, '')
  const safe = path.normalize(relative).replace(/^([/\\])+/, '')
  const filePath = path.join(DIST_DIR, safe)
  if (!filePath.startsWith(DIST_DIR)) {
    res.writeHead(403)
    res.end('Forbidden')
    return true
  }
  if (safe === '' || safe === 'index.html') {
    res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8', 'Cache-Control': 'no-store' })
    res.end(fs.readFileSync(path.join(DIST_DIR, 'index.html')))
    return true
  }
  const ext = path.extname(safe).toLowerCase()
  const file = path.join(DIST_DIR, safe)
  if (!fs.existsSync(file) || !fs.statSync(file).isFile()) {
    // SPA fallback: cualquier ruta desconocida devuelve la app.
    res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8', 'Cache-Control': 'no-store' })
    res.end(fs.readFileSync(path.join(DIST_DIR, 'index.html')))
    return true
  }
  res.writeHead(200, { 'Content-Type': MIME[ext] ?? 'application/octet-stream', 'Cache-Control': ext === '.html' ? 'no-store' : 'public, max-age=31536000' })
  fs.createReadStream(file).pipe(res)
  return true
}

function serveMedia(res: ServerResponse, name: string): boolean {
  const safe = path.basename(decodeURIComponent(name))
  if (!safe || safe === '.' || safe === '..') {
    res.writeHead(400)
    res.end('Invalid media name')
    return true
  }
  const file = path.join(mediaDir, safe)
  if (!fs.existsSync(file) || !fs.statSync(file).isFile()) {
    res.writeHead(404)
    res.end('Not found')
    return true
  }
  const ext = path.extname(safe).toLowerCase()
  res.writeHead(200, { 'Content-Type': MIME[ext] ?? 'application/octet-stream', 'Cache-Control': 'public, max-age=3600' })
  fs.createReadStream(file).pipe(res)
  return true
}

function uploadMedia(req: http.IncomingMessage, res: ServerResponse, url: URL): void {
  const original = path.basename(decodeURIComponent(url.searchParams.get('name') ?? 'media.bin'))
  const ext = path.extname(original).toLowerCase() || '.bin'
  const id = `${uid('web-')}${ext}`
  const chunks: Buffer[] = []
  req.on('data', (chunk: Buffer | string) => {
    chunks.push(Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk))
  })
  req.on('end', () => {
    try {
      ensureMediaDir()
      fs.writeFileSync(path.join(mediaDir, id), Buffer.concat(chunks))
      sendJson(res, 200, { ok: true, name: original, url: mediaUrl(id) })
    } catch {
      sendJson(res, 500, { ok: false, error: 'No se pudo guardar el archivo' })
    }
  })
}

function cueToSlide(cue: MultitrackCue, data: AppData | null): Slide {
  const fallback: Slide = {
    id: uid('s-'),
    kind: 'lyrics',
    title: cue.songTitle || 'Letra',
    caption: cue.sectionLabel || undefined,
    section: cue.sectionLabel || undefined,
    lines: [cue.text],
  }
  const song = data?.songs?.find((item) => item.id === cue.songId)
  if (!song || !data?.settings) return fallback

  let cursor = 0
  const lineToSlide: number[] = []
  const slides = packSong(song, data.settings, (_line, slideIndex) => {
    lineToSlide[cursor] = slideIndex
    cursor += 1
  })
  const slideIndex = cue.lineIndex >= 0 && cue.lineIndex < lineToSlide.length ? lineToSlide[cue.lineIndex] : 0
  const slide = slides[slideIndex] ?? fallback
  const resolved: Slide = { ...slide, lines: slide.lines?.length ? slide.lines : fallback.lines }
  resolved.id = slide.id || fallback.id
  resolved.caption = slide.caption ?? fallback.caption
  resolved.section = slide.section ?? fallback.section
  return resolved
}

export function startServer(port: number = serverPort): Promise<Server> {
  if (activeServer?.listening) return Promise.resolve(activeServer)
  serverError = null
  const server = http.createServer(async (req, res) => {
    const url = new URL(req.url ?? '/', 'http://localhost')
    const pathname = url.pathname

    if (req.method === 'GET' && pathname === '/health') {
      res.writeHead(200, { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store' })
      res.end(JSON.stringify({ ok: true, time: Date.now() }))
      return
    }

    if (req.method === 'GET' && pathname === '/live') {
      res.writeHead(200, {
        'Content-Type': 'text/event-stream',
        'Cache-Control': 'no-cache',
        Connection: 'keep-alive',
      })
      res.write('retry: 3000\n\n')
      res.write(`data: ${JSON.stringify(getLive())}\n\n`)
      sseClients.add(res)
      const unsubscribe = onLiveChange((state) => {
        if (!res.writableEnded) res.write(`data: ${JSON.stringify(state)}\n\n`)
      })
      const timer = setInterval(() => {
        if (!res.writableEnded) res.write(':\u0000\n\n')
      }, 15000)
      req.on('close', () => {
        clearInterval(timer)
        sseClients.delete(res)
        unsubscribe()
      })
      return
    }

    if (req.method === 'POST' && pathname === '/live') {
      let raw = ''
      req.on('data', (chunk) => { raw += chunk.toString('utf8') })
      req.on('end', () => {
        try {
          const patch = JSON.parse(raw) as Partial<LiveState>
          if (patch && typeof patch === 'object') {
            setLive(patch)
            sendJson(res, 200, { ok: true, revision: getLive().revision })
          } else {
            sendJson(res, 400, { ok: false, error: 'cuerpo inválido' })
          }
        } catch {
          sendJson(res, 400, { ok: false, error: 'JSON inválido' })
        }
      })
      return
    }

    if (req.method === 'OPTIONS') {
      res.writeHead(204, {
        'Access-Control-Allow-Origin': '*',
        'Access-Control-Allow-Methods': 'GET, POST, OPTIONS',
        'Access-Control-Allow-Headers': 'Content-Type, X-Multitrack-Token, Accept',
        'Access-Control-Max-Age': '86400',
      })
      res.end()
      return
    }

    if (req.method === 'GET' && pathname === '/multitrack/status') {
      const settings = getStore().get()?.settings
      sendJson(res, 200, {
        ok: true,
        receive: settings?.multitrackReceive !== false,
        tokenRequired: Boolean(settings?.multitrackToken),
        running: isServerRunning(),
        port: activePort,
        revision: getLive().revision,
      })
      return
    }

    if (req.method === 'POST' && pathname === '/multitrack/cue') {
      let raw = ''
      req.on('data', (chunk) => { raw += chunk.toString('utf8') })
      req.on('end', () => {
        try {
          const cue = JSON.parse(raw) as MultitrackCue
          const data = getStore().get()
          const settings = data?.settings
          if (!cue || typeof cue.text !== 'string' || !cue.text.trim()) {
            sendJson(res, 400, { ok: false, error: 'cue inválido' })
            return
          }
          if (settings?.multitrackReceive === false) {
            sendJson(res, 403, { ok: false, error: 'multitrack remoto desactivado' })
            return
          }
          const token = settings?.multitrackToken ?? ''
          const provided = req.headers['x-multitrack-token']
          const providedToken = Array.isArray(provided) ? provided[0] : provided
          if (token && providedToken !== token) {
            sendJson(res, 401, { ok: false, error: 'token inválido' })
            return
          }
          const slide = cueToSlide(cue, data)
          setLive({ slide })
          if (slide.backgroundId) {
            const background = data?.backgrounds?.find((item) => item.id === slide.backgroundId) ?? null
            setLive({ slide, background })
          }
          sendJson(res, 200, { ok: true, revision: getLive().revision, slideId: slide.id })
        } catch {
          sendJson(res, 400, { ok: false, error: 'JSON inválido' })
        }
      })
      return
    }

    if (req.method === 'GET' && pathname.startsWith('/media/')) {
      serveMedia(res, pathname.slice('/media/'.length))
      return
    }

    if (req.method === 'POST' && pathname === '/media') {
      uploadMedia(req, res, url)
      return
    }

    if (req.method === 'GET' && (pathname === '/text' || pathname === '/text.txt')) {
      const settings = getStore().get()?.settings
      const template = settings?.textTemplate || DEFAULT_TEXT_TEMPLATE
      const slide = getLive().slide
      const formatted = formatSlideText(slide, template)
      res.writeHead(200, {
        'Content-Type': 'text/plain; charset=utf-8',
        'Cache-Control': 'no-store',
        'Access-Control-Allow-Origin': '*',
      })
      res.end(formatted)
      return
    }

    if (req.method === 'GET' && pathname === '/text.json') {
      const settings = getStore().get()?.settings
      const template = settings?.textTemplate || DEFAULT_TEXT_TEMPLATE
      const slide = getLive().slide
      sendJson(res, 200, {
        title: slide?.title ?? '',
        reference: slide?.caption ?? '',
        section: slide?.section ?? '',
        text: slide?.lines.join('\n') ?? '',
        formatted: formatSlideText(slide, template),
      })
      return
    }

    if (req.method === 'GET' && pathname === '/overlay') {
      const extra = url.search ? `&${url.search.slice(1)}` : ''
      res.writeHead(302, { Location: `/?window=overlay${extra}`, 'Cache-Control': 'no-store' })
      res.end()
      return
    }

    if (req.method === 'GET' && pathname === '/bibles') {
      sendJson(res, 200, loadBibleCatalog())
      return
    }

    if (req.method === 'GET' && pathname.startsWith('/bible/')) {
      const id = decodeURIComponent(pathname.slice('/bible/'.length))
      const bible = loadBundledBibleById(id)
      if (!bible) {
        sendJson(res, 404, { ok: false, error: 'traducción no encontrada' })
        return
      }
      res.writeHead(200, { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store' })
      res.end(JSON.stringify(bible))
      return
    }

    if (req.method === 'GET' && pathname === '/bible') {
      const bible = loadBundledBible()
      if (!bible) {
        sendJson(res, 404, { ok: false, error: 'biblia no encontrada' })
        return
      }
      res.writeHead(200, { 'Content-Type': 'application/json; charset=utf-8', 'Cache-Control': 'no-store' })
      res.end(JSON.stringify(bible))
      return
    }

    if (req.method === 'GET') {
      const served = serveStatic(req, res, pathname)
      if (served) return
      res.writeHead(404)
      res.end('Not found')
      return
    }

    res.writeHead(405)
    res.end()
  })

  return new Promise<Server>((resolve, reject) => {
    server.listen(port, '0.0.0.0', () => {
      activeServer = server
      activePort = port
      serverPort = port
      serverError = null
      // eslint-disable-next-line no-console
      console.log(`[CPS] Servidor web activo en http://0.0.0.0:${port}`)
      resolve(server)
    })
    server.on('error', (error: NodeJS.ErrnoException) => {
      if (error?.code === 'EADDRINUSE' && port < serverPort + 10) {
        try { server.close() } catch { /* noop */ }
        startServer(port + 1).then(resolve).catch(reject)
        return
      }
      serverError = String(error)
      reject(error)
    })
    server.on('close', () => {
      if (activeServer === server) activeServer = null
      sseClients.clear()
    })
  })
}

export async function stopServer(): Promise<void> {
  const server = activeServer
  if (!server) return
  for (const client of sseClients) {
    if (!client.writableEnded) client.end()
  }
  sseClients.clear()
  await new Promise<void>((resolve) => {
    server.close(() => resolve())
    server.closeAllConnections?.()
  })
}
