import JSZip from 'jszip'
import type { PptxImageShape, PptxLayout, PptxParagraph, PptxRun, PptxShape, PptxTextShape } from './types'

export interface ParsedPresentationSlide {
  title: string
  lines: string[]
  images: Array<{ name: string; data: ArrayBuffer }>
  /** Diseño con posiciones y formato original de PowerPoint. */
  layout?: PptxLayout
}

export interface ParsedPresentation {
  name: string
  slides: ParsedPresentationSlide[]
}

interface Theme {
  colors: Record<string, string>
  majorFont: string
  minorFont: string
  background: string
}

const DEFAULT_SLIDE_W = 12192000
const DEFAULT_SLIDE_H = 6858000

/**
 * Lector de .pptx sin Office: extrae texto, imágenes y el diseño (posición,
 * tamaño, color y fuente) para reproducir cada diapositiva lo más fiel posible.
 */
function decodeXml(value: string): string {
  return value
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&quot;/g, '"')
    .replace(/&apos;/g, "'")
    .replace(/&#(\d+);/g, (_all, code: string) => String.fromCharCode(Number(code)))
    .replace(/&#x([0-9a-f]+);/gi, (_all, code: string) => String.fromCharCode(parseInt(code, 16)))
    .replace(/&amp;/g, '&')
}

function slideNumber(name: string): number {
  const match = /slide(\d+)\.xml$/i.exec(name)
  return match ? Number(match[1]) : Number.MAX_SAFE_INTEGER
}

function resolveRelationship(slidePath: string, target: string): string {
  const clean = decodeXml(target).split('?')[0].replace(/^\/+/, '')
  if (clean.startsWith('ppt/')) return clean
  const parts = slidePath.split('/')
  parts.pop()
  for (const part of clean.split('/')) {
    if (part === '..') parts.pop()
    else if (part && part !== '.') parts.push(part)
  }
  return parts.join('/')
}

function readAttr(tag: string, name: string): string | undefined {
  return new RegExp(`\\b${name}="([^"]*)"`).exec(tag)?.[1]
}

function truthy(value: string | undefined): boolean {
  return value === '1' || value === 'true'
}

/* ------------------------------------------------------------------------- */
/* Colores y tema                                                            */
/* ------------------------------------------------------------------------- */

function colorWithAlpha(hex: string, scope: string): string {
  const alpha = /<a:alpha\b[^>]*val="(\d+)"/.exec(scope)?.[1]
  if (!alpha) return hex
  const ratio = Math.max(0, Math.min(100000, Number(alpha))) / 100000
  const r = parseInt(hex.slice(1, 3), 16)
  const g = parseInt(hex.slice(3, 5), 16)
  const b = parseInt(hex.slice(5, 7), 16)
  return `rgba(${r}, ${g}, ${b}, ${ratio.toFixed(3)})`
}

function parseColor(fragment: string, theme: Theme): string | undefined {
  const solid = /<a:solidFill>([\s\S]*?)<\/a:solidFill>/.exec(fragment)?.[1] ?? fragment
  const srgb = /<a:srgbClr\b[^>]*val="([0-9a-fA-F]{6})"[^>]*\/?>/.exec(solid)
  if (srgb) return colorWithAlpha(`#${srgb[1].toUpperCase()}`, solid.slice(srgb.index))
  const scheme = /<a:schemeClr\b[^>]*val="([^"]+)"[^>]*\/?>/.exec(solid)
  if (scheme) {
    const mapped = theme.colors[scheme[1]] ?? theme.colors[scheme[1].toLowerCase()]
    if (mapped) return colorWithAlpha(mapped, solid.slice(scheme.index))
  }
  return undefined
}

async function readTheme(zip: JSZip): Promise<Theme> {
  const colors: Record<string, string> = {}
  let majorFont = 'Arial, sans-serif'
  let minorFont = 'Arial, sans-serif'
  let background = '#FFFFFF'
  const file = zip.file('ppt/theme/theme1.xml')
  if (!file) return { colors, majorFont, minorFont, background }

  const xml = await file.async('string')
  const scheme = /<a:clrScheme\b[^>]*>([\s\S]*?)<\/a:clrScheme>/.exec(xml)?.[1] ?? ''
  for (const match of scheme.matchAll(/<a:(\w+)>([\s\S]*?)<\/a:\1>/g)) {
    const name = match[1]
    const body = match[2]
    const srgb = /<a:srgbClr\b[^>]*val="([0-9a-fA-F]{6})"/.exec(body)?.[1]
    const sys = /<a:sysClr\b[^>]*lastClr="([0-9a-fA-F]{6})"/.exec(body)?.[1]
    const value = srgb ?? sys
    if (value) colors[name] = `#${value.toUpperCase()}`
  }
  const aliases: Record<string, string> = { tx1: 'dk1', tx2: 'dk2', bg1: 'lt1', bg2: 'lt2' }
  for (const [alias, source] of Object.entries(aliases)) {
    if (colors[source]) colors[alias] = colors[source]
  }
  background = colors.bg1 ?? colors.lt1 ?? '#FFFFFF'

  const latin = (block: string) => /<a:latin\b[^>]*typeface="([^"]+)"/.exec(block)?.[1]
  const major = /<a:majorFont>([\s\S]*?)<\/a:majorFont>/.exec(xml)?.[1] ?? ''
  const minor = /<a:minorFont>([\s\S]*?)<\/a:minorFont>/.exec(xml)?.[1] ?? ''
  const majorName = latin(major)
  const minorName = latin(minor)
  if (majorName) majorFont = majorName
  if (minorName) minorFont = minorName

  return { colors, majorFont, minorFont, background }
}

function parseGradient(fragment: string, theme: Theme): string | undefined {
  const stops: Array<{ pos: number; color: string }> = []
  const list = /<a:gsLst>([\s\S]*?)<\/a:gsLst>/.exec(fragment)?.[1] ?? ''
  for (const match of list.matchAll(/<a:gs\b[^>]*pos="(\d+)"[^>]*>([\s\S]*?)<\/a:gs>/g)) {
    const color = parseColor(match[2], theme)
    if (color) stops.push({ pos: Number(match[1]) / 100000, color })
  }
  if (!stops.length) return undefined
  stops.sort((a, b) => a.pos - b.pos)
  const ang = Number(/<a:lin\b[^>]*ang="(\d+)"/.exec(fragment)?.[1] ?? 0) / 60000
  const cssAngle = (ang + 90) % 360
  const body = stops.map((stop) => `${stop.color} ${Math.round(stop.pos * 100)}%`).join(', ')
  return `linear-gradient(${cssAngle}deg, ${body})`
}

/* ------------------------------------------------------------------------- */
/* Formas                                                                     */
/* ------------------------------------------------------------------------- */

interface Transform {
  ox: number
  oy: number
  sx: number
  sy: number
}

const IDENTITY: Transform = { ox: 0, oy: 0, sx: 1, sy: 1 }

interface RawBox {
  x: number
  y: number
  w: number
  h: number
  rotation?: number
}

function parseBox(fragment: string): RawBox | null {
  const xfrm = /<a:xfrm\b[^>]*>([\s\S]*?)<\/a:xfrm>/.exec(fragment)
  if (!xfrm) return null
  const off = /<a:off\b[^>]*>/.exec(xfrm[1])?.[0]
  const ext = /<a:ext\b[^>]*>/.exec(xfrm[1])?.[0]
  if (!off || !ext) return null
  const rot = Number(readAttr(xfrm[0], 'rot') ?? 0) / 60000
  return {
    x: Number(readAttr(off, 'x') ?? 0),
    y: Number(readAttr(off, 'y') ?? 0),
    w: Number(readAttr(ext, 'cx') ?? 0),
    h: Number(readAttr(ext, 'cy') ?? 0),
    rotation: rot || undefined,
  }
}

function normalizeBox(box: RawBox, transform: Transform, slideW: number, slideH: number) {
  return {
    x: (transform.ox + box.x * transform.sx) / slideW,
    y: (transform.oy + box.y * transform.sy) / slideH,
    w: (box.w * transform.sx) / slideW,
    h: (box.h * transform.sy) / slideH,
    rotation: box.rotation,
  }
}

/** Extrae bloques `<p:tag>...</p:tag>` respetando anidamiento. */
function extractBlocks(xml: string, tag: string): Array<{ inner: string; outer: string; openTag: string }> {
  const results: Array<{ inner: string; outer: string; openTag: string }> = []
  const opener = new RegExp(`<p:${tag}\\b[^>]*>`, 'g')
  let match: RegExpExecArray | null
  while ((match = opener.exec(xml))) {
    const openTag = match[0]
    const openEnd = match.index + openTag.length
    if (openTag.endsWith('/>')) {
      results.push({ inner: '', outer: openTag, openTag })
      opener.lastIndex = openEnd
      continue
    }
    const depthRegex = new RegExp(`<p:${tag}\\b[^>]*>|</p:${tag}>`, 'g')
    depthRegex.lastIndex = openEnd
    let depth = 1
    let innerMatch: RegExpExecArray | null
    while ((innerMatch = depthRegex.exec(xml))) {
      if (innerMatch[0].startsWith('</')) depth -= 1
      else if (!innerMatch[0].endsWith('/>')) depth += 1
      if (depth === 0) {
        const closeStart = innerMatch.index
        const closeEnd = innerMatch.index + innerMatch[0].length
        results.push({ inner: xml.slice(openEnd, closeStart), outer: xml.slice(match.index, closeEnd), openTag })
        opener.lastIndex = closeEnd
        break
      }
    }
    if (depth !== 0) break
  }
  return results
}

interface OrderedBlock {
  tag: string
  inner: string
  outer: string
}

/** Extrae formas en su orden de documento para conservar la superposición (z-order). */
function extractOrderedBlocks(xml: string, tags: string[]): OrderedBlock[] {
  const results: OrderedBlock[] = []
  const opener = new RegExp(`<p:(${tags.join('|')})\\b[^>]*>`, 'g')
  let match: RegExpExecArray | null
  while ((match = opener.exec(xml))) {
    const tag = match[1]
    const openTag = match[0]
    const openEnd = match.index + openTag.length
    if (openTag.endsWith('/>')) {
      results.push({ tag, inner: '', outer: openTag })
      opener.lastIndex = openEnd
      continue
    }
    const depthRegex = new RegExp(`<p:${tag}\\b[^>]*>|</p:${tag}>`, 'g')
    depthRegex.lastIndex = openEnd
    let depth = 1
    let innerMatch: RegExpExecArray | null
    while ((innerMatch = depthRegex.exec(xml))) {
      if (innerMatch[0].startsWith('</')) depth -= 1
      else if (!innerMatch[0].endsWith('/>')) depth += 1
      if (depth === 0) {
        results.push({
          tag,
          inner: xml.slice(openEnd, innerMatch.index),
          outer: xml.slice(match.index, innerMatch.index + innerMatch[0].length),
        })
        opener.lastIndex = innerMatch.index + innerMatch[0].length
        break
      }
    }
    if (depth !== 0) break
  }
  return results
}

function combineTransform(parent: Transform, outer: string): Transform {
  const xfrm = /<a:xfrm\b[^>]*>([\s\S]*?)<\/a:xfrm>/.exec(outer)?.[1] ?? ''
  const off = /<a:off\b[^>]*>/.exec(xfrm)?.[0]
  const ext = /<a:ext\b[^>]*>/.exec(xfrm)?.[0]
  const chOff = /<a:chOff\b[^>]*>/.exec(xfrm)?.[0]
  const chExt = /<a:chExt\b[^>]*>/.exec(xfrm)?.[0]
  if (!off || !ext || !chOff || !chExt) return parent
  const groupX = Number(readAttr(off, 'x') ?? 0)
  const groupY = Number(readAttr(off, 'y') ?? 0)
  const groupW = Number(readAttr(ext, 'cx') ?? 0)
  const groupH = Number(readAttr(ext, 'cy') ?? 0)
  const childX = Number(readAttr(chOff, 'x') ?? 0)
  const childY = Number(readAttr(chOff, 'y') ?? 0)
  const childW = Number(readAttr(chExt, 'cx') ?? 0)
  const childH = Number(readAttr(chExt, 'cy') ?? 0)
  if (!childW || !childH) return parent
  const scaleX = groupW / childW
  const scaleY = groupH / childH
  return {
    ox: parent.ox + (groupX - childX * scaleX) * parent.sx,
    oy: parent.oy + (groupY - childY * scaleY) * parent.sy,
    sx: parent.sx * scaleX,
    sy: parent.sy * scaleY,
  }
}

/* ------------------------------------------------------------------------- */
/* Texto                                                                      */
/* ------------------------------------------------------------------------- */

function parseRunProps(xml: string, theme: Theme, fallbackSize: number): Omit<PptxRun, 'text'> {
  const size = Number(readAttr(xml, 'sz') ?? 0) / 100
  const font = /<a:latin\b[^>]*typeface="([^"]+)"/.exec(xml)?.[1]
  return {
    bold: truthy(readAttr(xml, 'b')),
    italic: truthy(readAttr(xml, 'i')),
    underline: Boolean(readAttr(xml, 'u') && readAttr(xml, 'u') !== 'none'),
    sizePt: size > 0 ? size : fallbackSize,
    color: parseColor(xml, theme),
    font: font || undefined,
  }
}

function placeholderDefaultSize(xml: string): number {
  const ph = /<p:ph\b[^>]*>/.exec(xml)?.[0] ?? ''
  const type = readAttr(ph, 'type') ?? ''
  if (type === 'title' || type === 'ctrTitle') return 40
  if (type === 'subTitle') return 28
  if (type === 'body' || type === 'obj') return 22
  return 24
}

function parseParagraphs(txBody: string, theme: Theme, shapeDefaultSize: number): PptxParagraph[] {
  const paragraphs: PptxParagraph[] = []
  for (const paragraph of txBody.matchAll(/<a:p\b[^>]*>([\s\S]*?)<\/a:p>/g)) {
    const pXml = paragraph[1]
    const pPrTag = /<a:pPr\b[^>]*>/.exec(pXml)?.[0] ?? ''
    const alignAttr = readAttr(pPrTag, 'algn')
    const align =
      alignAttr === 'ctr' ? 'center' : alignAttr === 'r' ? 'right' : alignAttr === 'just' ? 'justify' : alignAttr === 'l' ? 'left' : undefined
    const level = Number(readAttr(pPrTag, 'lvl') ?? 0)
    const bullet = /<a:buChar\b|<a:buAutoNum\b/.test(pXml) ? true : /<a:buNone\b/.test(pXml) ? false : undefined
    const defSize = Number(/<a:defRPr\b[^>]*sz="(\d+)"/.exec(pXml)?.[1] ?? 0) / 100
    const fallbackSize = defSize > 0 ? defSize : shapeDefaultSize

    const runs: PptxRun[] = []
    for (const run of pXml.matchAll(/<a:r\b[^>]*>([\s\S]*?)<\/a:r>/g)) {
      const rXml = run[1]
      const rPrTag = /<a:rPr\b[^>]*\/>/.exec(rXml)?.[0] ?? /<a:rPr\b[^>]*>([\s\S]*?)<\/a:rPr>/.exec(rXml)?.[0] ?? ''
      const textMatch = /<a:t(?:\s[^>]*)?>([\s\S]*?)<\/a:t>/.exec(rXml)
      const text = decodeXml(textMatch?.[1] ?? '')
      if (!text) continue
      runs.push({ text, ...parseRunProps(rPrTag, theme, fallbackSize) })
    }
    // Saltos de línea explícitos dentro del párrafo.
    if (/<a:br\b/.test(pXml) && runs.length) {
      // Se conserva el texto; los saltos se representan con "\n".
      runs.push({ text: '\n' })
    }
    if (!runs.length) continue
    paragraphs.push({ runs, align, level, bullet })
  }
  return paragraphs
}

function readText(xml: string): string[] {
  const result: string[] = []
  for (const paragraph of xml.matchAll(/<a:p\b[\s\S]*?<\/a:p>/g)) {
    const line = [...paragraph[0].matchAll(/<a:t(?:\s[^>]*)?>([\s\S]*?)<\/a:t>/g)]
      .map((match) => decodeXml(match[1]))
      .join('')
      .replace(/\s+/g, ' ')
      .trim()
    if (line) result.push(line)
  }
  return result
}

function shapeFill(spPr: string, theme: Theme): string | undefined {
  if (/<a:noFill\b/.test(spPr)) return undefined
  const grad = /<a:gradFill\b[^>]*>([\s\S]*?)<\/a:gradFill>/.exec(spPr)?.[0]
  if (grad) return parseGradient(grad, theme)
  const solid = /<a:solidFill>([\s\S]*?)<\/a:solidFill>/.exec(spPr)?.[0]
  return solid ? parseColor(solid, theme) : undefined
}

function placeholderKey(tag: string): string[] {
  const type = readAttr(tag, 'type') ?? 'body'
  const idx = readAttr(tag, 'idx') ?? '0'
  const alias = type === 'title' ? 'ctrTitle' : type === 'ctrTitle' ? 'title' : null
  const keys = [`${type}|${idx}`, `${type}|*`]
  if (alias) keys.push(`${alias}|${idx}`, `${alias}|*`)
  return keys
}

interface ParseContext {
  slideW: number
  slideH: number
  theme: Theme
  shapes: PptxShape[]
  imageIndexByRid: Map<string, number>
  placeholders: Map<string, RawBox>
}

function parseShapes(xml: string, transform: Transform, context: ParseContext): void {
  const { slideW, slideH, theme, shapes, imageIndexByRid, placeholders } = context

  // Se recorre el árbol en orden para conservar la superposición original.
  for (const block of extractOrderedBlocks(xml, ['grpSp', 'sp', 'pic'])) {
    if (block.tag === 'grpSp') {
      // Grupos: se transforman las coordenadas de sus hijos.
      parseShapes(block.inner, combineTransform(transform, block.outer), context)
      continue
    }

    if (block.tag === 'sp') {
      const spXml = block.inner
      const spPr = /<p:spPr\b[^>]*>([\s\S]*?)<\/p:spPr>/.exec(spXml)?.[1] ?? ''
      let box = parseBox(spPr)
      if (!box) {
        const phTag = /<p:ph\b[^>]*>/.exec(spXml)?.[0]
        if (phTag) {
          for (const key of placeholderKey(phTag)) {
            const inherited = placeholders.get(key)
            if (inherited) {
              box = inherited
              break
            }
          }
        }
      }
      if (!box) continue
      const txBody = /<p:txBody\b[^>]*>([\s\S]*?)<\/p:txBody>/.exec(spXml)?.[1] ?? ''
      const shapeDefaultSize = placeholderDefaultSize(spXml)
      const paragraphs = parseParagraphs(txBody, theme, shapeDefaultSize)
      const fill = shapeFill(spPr, theme)
      if (!paragraphs.length && !fill) continue
      const anchor = readAttr(/<a:bodyPr\b[^>]*>/.exec(txBody)?.[0] ?? '', 'anchor')
      const valign = anchor === 'ctr' ? 'middle' : anchor === 'b' ? 'bottom' : 'top'
      const shape: PptxTextShape = {
        kind: 'text',
        ...normalizeBox(box, transform, slideW, slideH),
        paragraphs,
        fill,
        valign,
      }
      shapes.push(shape)
      continue
    }

    const picXml = block.inner
    const spPr = /<p:spPr\b[^>]*>([\s\S]*?)<\/p:spPr>/.exec(picXml)?.[1] ?? ''
    const box = parseBox(spPr)
    if (!box) continue
    const rid = /<a:blip\b[^>]*r:embed="([^"]+)"/.exec(picXml)?.[1]
    const imageIndex = rid ? imageIndexByRid.get(rid) : undefined
    if (imageIndex === undefined) continue
    const shape: PptxImageShape = {
      kind: 'image',
      ...normalizeBox(box, transform, slideW, slideH),
      imageIndex,
    }
    shapes.push(shape)
  }
}

function parseBackground(xml: string, theme: Theme): string | undefined {
  const bg = /<p:bg>([\s\S]*?)<\/p:bg>/.exec(xml)?.[1]
  if (!bg) return undefined
  const grad = /<a:gradFill\b[^>]*>([\s\S]*?)<\/a:gradFill>/.exec(bg)?.[0]
  if (grad) return parseGradient(grad, theme)
  const solid = /<a:solidFill>([\s\S]*?)<\/a:solidFill>/.exec(bg)?.[0]
  if (solid) return parseColor(solid, theme)
  return undefined
}

async function findMasterPath(zip: JSZip, filePath: string): Promise<string | null> {
  const name = filePath.split('/').pop()
  const relPath = `${filePath.slice(0, filePath.lastIndexOf('/'))}/_rels/${name}.rels`
  const relXml = (await zip.file(relPath)?.async('string')) ?? ''
  for (const match of relXml.matchAll(/<Relationship\b[^>]*>/g)) {
    const type = readAttr(match[0], 'Type') ?? ''
    const target = readAttr(match[0], 'Target')
    if (target && type.endsWith('/slideMaster')) return resolveRelationship(filePath, target)
  }
  return null
}

/** Fondo heredado del diseño/patrón de la presentación (para plantillas oscuras). */
async function readInheritedBackground(
  zip: JSZip,
  filePath: string,
  theme: Theme,
  cache: Map<string, string | null>,
): Promise<string | undefined> {
  const cached = cache.get(filePath)
  if (cached !== undefined) return cached ?? undefined
  const xml = await zip.file(filePath)?.async('string')
  const background = xml ? parseBackground(xml, theme) : undefined
  cache.set(filePath, background ?? null)
  if (background) return background

  // Si el diseño no define fondo, se busca el patrón (slideMaster).
  const masterPath = await findMasterPath(zip, filePath)
  if (!masterPath) return undefined
  const masterXml = await zip.file(masterPath)?.async('string')
  if (!masterXml) return undefined
  const masterBackground = parseBackground(masterXml, theme)
  cache.set(masterPath, masterBackground ?? null)
  return masterBackground
}

/** Posiciones de los marcadores de posición definidas en el patrón y el diseño. */
async function collectPlaceholders(zip: JSZip, filePath: string, target: Map<string, RawBox>): Promise<void> {
  const xml = await zip.file(filePath)?.async('string')
  if (!xml) return
  const spTree = /<p:spTree>([\s\S]*?)<\/p:spTree>/.exec(xml)?.[1] ?? xml
  for (const block of extractBlocks(spTree, 'sp')) {
    const phTag = /<p:ph\b[^>]*>/.exec(block.inner)?.[0]
    if (!phTag) continue
    const spPr = /<p:spPr\b[^>]*>([\s\S]*?)<\/p:spPr>/.exec(block.inner)?.[1] ?? ''
    const box = parseBox(spPr)
    if (!box) continue
    const type = readAttr(phTag, 'type') ?? 'body'
    const idx = readAttr(phTag, 'idx') ?? '0'
    target.set(`${type}|${idx}`, box)
    target.set(`${type}|*`, box)
  }
}

/* ------------------------------------------------------------------------- */
/* Entrada pública                                                            */
/* ------------------------------------------------------------------------- */

export async function parsePptxBuffer(buffer: ArrayBuffer, name: string): Promise<ParsedPresentation> {
  const zip = await JSZip.loadAsync(buffer)
  const theme = await readTheme(zip)

  let slideWidth = DEFAULT_SLIDE_W
  let slideHeight = DEFAULT_SLIDE_H
  const presentationXml = await zip.file('ppt/presentation.xml')?.async('string')
  if (presentationXml) {
    const size = /<p:sldSz\b[^>]*cx="(\d+)"[^>]*cy="(\d+)"/.exec(presentationXml)
    if (size) {
      slideWidth = Number(size[1]) || slideWidth
      slideHeight = Number(size[2]) || slideHeight
    }
  }

  const slideFiles = Object.keys(zip.files)
    .filter((file) => /^ppt\/slides\/slide\d+\.xml$/i.test(file))
    .sort((a, b) => slideNumber(a) - slideNumber(b))

  const slides: ParsedPresentationSlide[] = []
  const backgroundCache = new Map<string, string | null>()
  for (let index = 0; index < slideFiles.length; index += 1) {
    const slidePath = slideFiles[index]
    const slideFile = zip.file(slidePath)
    if (!slideFile) continue
    const xml = await slideFile.async('string')

    const relPath = `ppt/slides/_rels/${slidePath.split('/').pop()}.rels`
    const relXml = (await zip.file(relPath)?.async('string')) ?? ''
    const relationships = new Map<string, string>()
    let layoutPath: string | null = null
    for (const match of relXml.matchAll(/<Relationship\b[^>]*>/g)) {
      const id = readAttr(match[0], 'Id')
      const target = readAttr(match[0], 'Target')
      const type = readAttr(match[0], 'Type') ?? ''
      if (id && target) relationships.set(id, target)
      if (target && type.endsWith('/slideLayout')) layoutPath = resolveRelationship(slidePath, target)
    }

    const images: ParsedPresentationSlide['images'] = []
    const imageIndexByRid = new Map<string, number>()
    for (const match of xml.matchAll(/<a:blip\b([^>]*)>/g)) {
      const id = readAttr(match[1], 'r:embed')
      if (!id || imageIndexByRid.has(id)) continue
      const target = relationships.get(id)
      if (!target || /\.(svg|emf|wmf|tiff?)$/i.test(target)) continue
      const imagePath = resolveRelationship(slidePath, target)
      const imageFile = zip.file(imagePath)
      if (!imageFile) continue
      imageIndexByRid.set(id, images.length)
      images.push({
        name: `${name.replace(/\.[^.]+$/, '')}-s${index + 1}-${imagePath.split('/').pop() ?? 'imagen'}`,
        data: await imageFile.async('arraybuffer'),
      })
    }

    const shapes: PptxShape[] = []
    const placeholders = new Map<string, RawBox>()
    if (layoutPath) {
      const masterPath = await findMasterPath(zip, layoutPath)
      if (masterPath) await collectPlaceholders(zip, masterPath, placeholders)
      await collectPlaceholders(zip, layoutPath, placeholders)
    }
    const spTree = /<p:spTree>([\s\S]*?)<\/p:spTree>/.exec(xml)?.[1] ?? xml
    parseShapes(spTree, IDENTITY, {
      slideW: slideWidth,
      slideH: slideHeight,
      theme,
      shapes,
      imageIndexByRid,
      placeholders,
    })

    const inheritedBackground = layoutPath
      ? await readInheritedBackground(zip, layoutPath, theme, backgroundCache)
      : undefined
    const background = parseBackground(xml, theme) ?? inheritedBackground ?? theme.background

    const lines = readText(xml)
    const layout: PptxLayout = {
      width: slideWidth,
      height: slideHeight,
      background,
      shapes,
    }

    slides.push({
      title: lines[0] ?? `Diapositiva ${index + 1}`,
      lines,
      images,
      layout,
    })
  }
  return { name, slides }
}
