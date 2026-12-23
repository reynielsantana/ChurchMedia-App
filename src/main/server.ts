import crypto from 'node:crypto'
import http from 'node:http'
import type { Server, ServerResponse } from 'node:http'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
import { getLive, getStageMessage, getStore, setLive, setStageMessage, onLiveChange, onStageMessageChange } from './runtime'
import { loadBibleCatalog, loadBundledBible, loadBundledBibleById } from './bible'
import { ensureMediaDir, mediaDir, mediaUrl } from './media'
import { DEFAULT_TEXT_TEMPLATE, formatSlideText, uid } from '../shared/utils'
import type { AppData, LiveState, MultitrackCue, RemoteInfo, Slide, StageMessage } from '../shared/types'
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

/** Límites de cuerpo: JSON holgado para diapositivas con imagen incrustada; medios en streaming a disco. */
const MAX_JSON_BYTES = 8 * 1024 * 1024
const MAX_MEDIA_BYTES = 500 * 1024 * 1024
const JSON_BODY_TIMEOUT_MS = 30 * 1000

/**
 * PIN del control remoto. Vive en settings.remotePin; si está vacío se genera
 * uno de 6 dígitos y se guarda. Se cachea en memoria para que un guardado de
 * la cabina con datos anteriores no lo cambie a mitad de servicio. El QR lo
 * lleva en la URL, así el flujo legítimo no pide teclear nada.
 */
let cachedPin: string | null = null

export function remotePin(): string {
  const stored = getStore().get()?.settings.remotePin?.trim()
  if (stored) {
    cachedPin = stored
    return stored
  }
  if (cachedPin) return cachedPin
  cachedPin = String(crypto.randomInt(0, 1_000_000)).padStart(6, '0')
  const data = getStore().get()
  if (data) {
    data.settings.remotePin = cachedPin
    try {
      getStore().set(data)
    } catch {
      // Si no se puede persistir, el PIN de memoria vale para esta sesión.
    }
  }
  return cachedPin
}

function pinMatches(provided: string | string[] | undefined): boolean {
  const value = Array.isArray(provided) ? provided[0] : provided
  if (!value) return false
  const expected = Buffer.from(remotePin())
  const given = Buffer.from(value.trim())
  return given.length === expected.length && crypto.timingSafeEqual(given, expected)
}

/** Autoriza un endpoint que cambia estado: PIN del control remoto (cabecera o ?pin=). */
function isAuthorized(req: http.IncomingMessage, url: URL): boolean {
  return pinMatches(req.headers['x-remote-pin']) || pinMatches(url.searchParams.get('pin') ?? undefined)
}

function rejectUnauthorized(res: ServerResponse): void {
  sendJson(res, 401, { ok: false, error: 'PIN requerido o inválido' })
}

/**
 * Lee un cuerpo JSON con límite de tamaño y tiempo. Responde 413/400 y
 * devuelve null si no es válido; nunca acumula sin tope en memoria.
 */
function readJsonBody(req: http.IncomingMessage, res: ServerResponse): Promise<unknown> {
  return new Promise((resolve) => {
    const chunks: Buffer[] = []
    let size = 0
    let settled = false
    const finish = (value: unknown) => {
      if (settled) return
      settled = true
      clearTimeout(timer)
      resolve(value)
    }
    const timer = setTimeout(() => {
      sendJson(res, 408, { ok: false, error: 'tiempo de espera agotado' })
      req.destroy()
      finish(null)
    }, JSON_BODY_TIMEOUT_MS)
    req.on('data', (chunk: Buffer) => {
      size += chunk.length
      if (size > MAX_JSON_BYTES) {
        sendJson(res, 413, { ok: false, error: 'cuerpo demasiado grande' })
        req.destroy()
        finish(null)
        return
      }
      chunks.push(chunk)
    })
    req.on('end', () => {
      try {
        finish(JSON.parse(Buffer.concat(chunks).toString('utf8')) as unknown)
      } catch {
        sendJson(res, 400, { ok: false, error: 'JSON inválido' })
        finish(null)
      }
    })
    req.on('error', () => finish(null))
  })
}

function safeDecode(value: string): string | null {
  try {
    return decodeURIComponent(value)
  } catch {
    return null
  }
}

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
  const pin = remotePin()
  return {
    enabled,
    running,
    port,
    ips,
    pin,
    url: enabled && running && ips[0] ? `http://${ips[0]}:${port}/?window=control&pin=${pin}` : null,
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
  const decoded = safeDecode(pathname)
  if (decoded === null) {
    res.writeHead(400)
    res.end('Bad request')
    return true
  }
  const relative = decoded.replace(/^\/+/, '')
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
  const decoded = safeDecode(name)
  if (decoded === null) {
    res.writeHead(400)
    res.end('Invalid media name')
    return true
  }
  const safe = path.basename(decoded)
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
  const original = path.basename(safeDecode(url.searchParams.get('name') ?? 'media.bin') ?? 'media.bin')
  const ext = path.extname(original).toLowerCase() || '.bin'
  const id = `${uid('web-')}${ext}`
  ensureMediaDir()
  const target = path.join(mediaDir, id)
  const out = fs.createWriteStream(target)
  let size = 0
  let rejected = false
  const fail = (status: number, error: string) => {
    if (rejected) return
    rejected = true
    out.destroy()
    fs.unlink(target, () => undefined)
    sendJson(res, status, { ok: false, error })
    req.destroy()
  }
  req.on('data', (chunk: Buffer) => {
    size += chunk.length
    if (size > MAX_MEDIA_BYTES) {
      fail(413, 'archivo demasiado grande')
      return
    }
    if (!out.write(chunk)) {
      req.pause()
      out.once('drain', () => req.resume())
    }
  })
  req.on('end', () => {
    if (rejected) return
    out.end(() => sendJson(res, 200, { ok: true, name: original, url: mediaUrl(id) }))
  })
  req.on('error', () => fail(400, 'subida interrumpida'))
  out.on('error', () => fail(500, 'No se pudo guardar el archivo'))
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
      if (!isAuthorized(req, url)) {
        rejectUnauthorized(res)
        return
      }
      const patch = (await readJsonBody(req, res)) as Partial<LiveState> | null
      if (patch === null) return
      if (typeof patch === 'object' && !Array.isArray(patch)) {
        setLive(patch)
        sendJson(res, 200, { ok: true, revision: getLive().revision })
      } else {
        sendJson(res, 400, { ok: false, error: 'cuerpo inválido' })
      }
      return
    }

    // Mensaje privado a la tarima: lectura SSE para el monitor de escenario
    // web; escritura solo con el PIN del control remoto. La salida y la
    // superposición nunca se suscriben a este canal.
    if (req.method === 'GET' && pathname === '/stage-message') {
      res.writeHead(200, {
        'Content-Type': 'text/event-stream',
        'Cache-Control': 'no-cache',
        Connection: 'keep-alive',
      })
      res.write('retry: 3000\n\n')
      res.write(`data: ${JSON.stringify(getStageMessage())}\n\n`)
      const unsubscribe = onStageMessageChange((message) => {
        if (!res.writableEnded) res.write(`data: ${JSON.stringify(message)}\n\n`)
      })
      const timer = setInterval(() => {
        if (!res.writableEnded) res.write(':\u0000\n\n')
      }, 15000)
      req.on('close', () => {
        clearInterval(timer)
        unsubscribe()
      })
      return
    }

    if (req.method === 'POST' && pathname === '/stage-message') {
      if (!isAuthorized(req, url)) {
        rejectUnauthorized(res)
        return
      }
      const input = (await readJsonBody(req, res)) as Partial<StageMessage> | null
      if (input === null) return
      if (typeof input === 'object' && !Array.isArray(input)) {
        sendJson(res, 200, { ok: true, message: setStageMessage(input) })
      } else {
        sendJson(res, 400, { ok: false, error: 'cuerpo inválido' })
      }
      return
    }

    if (req.method === 'OPTIONS') {
      res.writeHead(204, {
        'Access-Control-Allow-Origin': '*',
        'Access-Control-Allow-Methods': 'GET, POST, OPTIONS',
        'Access-Control-Allow-Headers': 'Content-Type, X-Multitrack-Token, X-Remote-Pin, Accept',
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
      const cue = (await readJsonBody(req, res)) as MultitrackCue | null
      if (cue === null) return
      const data = getStore().get()
      const settings = data?.settings
      if (typeof cue !== 'object' || typeof cue.text !== 'string' || !cue.text.trim()) {
        sendJson(res, 400, { ok: false, error: 'cue inválido' })
        return
      }
      if (settings?.multitrackReceive === false) {
        sendJson(res, 403, { ok: false, error: 'multitrack remoto desactivado' })
        return
      }
      // Autoriza el token de multitrack configurado o el PIN del control
      // remoto (el operador puede teclear el PIN como token en el escenario).
      const token = settings?.multitrackToken ?? ''
      const provided = req.headers['x-multitrack-token']
      const providedToken = (Array.isArray(provided) ? provided[0] : provided)?.trim() ?? ''
      const tokenOk = Boolean(token) && providedToken === token
      if (!tokenOk && !pinMatches(providedToken) && !isAuthorized(req, url)) {
        rejectUnauthorized(res)
        return
      }
      const slide = cueToSlide(cue, data)
      setLive({ slide })
      if (slide.backgroundId) {
        const background = data?.backgrounds?.find((item) => item.id === slide.backgroundId) ?? null
        setLive({ slide, background })
      }
      sendJson(res, 200, { ok: true, revision: getLive().revision, slideId: slide.id })
      return
    }

    if (req.method === 'GET' && pathname.startsWith('/media/')) {
      serveMedia(res, pathname.slice('/media/'.length))
      return
    }

    if (req.method === 'POST' && pathname === '/media') {
      if (!isAuthorized(req, url)) {
        rejectUnauthorized(res)
        return
      }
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
      const id = safeDecode(pathname.slice('/bible/'.length)) ?? ''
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

  server.headersTimeout = 30 * 1000
  server.requestTimeout = 10 * 60 * 1000
  server.keepAliveTimeout = 5 * 1000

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
