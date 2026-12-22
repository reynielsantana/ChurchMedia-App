import { parsePptxBuffer } from '../shared/pptx'
import type { PresentationImport, PresentationSlideImport, Slide } from '../shared/types'
import { uid } from '../shared/utils'
import { mimeFromName } from './media'
import { askRemotePin, remotePinHeaders } from './remotePin'

export type ImportKind = 'image' | 'video' | 'audio' | 'presentation'

export interface MediaImportResult {
  title: string
  slides: Slide[]
}

const ACCEPT: Record<ImportKind, string> = {
  image: 'image/*',
  video: 'video/*',
  audio: 'audio/*',
  presentation: '.pptx,application/vnd.openxmlformats-officedocument.presentationml.presentation',
}

function chooseFile(kind: ImportKind): Promise<File | null> {
  return new Promise((resolve) => {
    const input = document.createElement('input')
    input.type = 'file'
    input.accept = ACCEPT[kind]
    input.onchange = () => resolve(input.files?.[0] ?? null)
    input.oncancel = () => resolve(null)
    input.click()
  })
}

function chooseFiles(accept: string): Promise<File[]> {
  return new Promise((resolve) => {
    const input = document.createElement('input')
    input.type = 'file'
    input.accept = accept
    input.multiple = true
    input.onchange = () => resolve([...(input.files ?? [])])
    input.oncancel = () => resolve([])
    input.click()
  })
}

async function uploadWebFile(file: Blob, name: string): Promise<string> {
  const send = () =>
    fetch(`/media?name=${encodeURIComponent(name)}`, {
      method: 'POST',
      headers: { 'Content-Type': mimeFromName(name), ...remotePinHeaders() },
      body: file,
    })
  let response = await send()
  if (response.status === 401 && askRemotePin()) response = await send()
  const data = (await response.json().catch(() => null)) as { ok?: boolean; url?: string; error?: string } | null
  if (!response.ok || !data?.url) throw new Error(data?.error ?? 'No se pudo subir el archivo')
  return data.url
}

function cleanTitle(name: string): string {
  return name.replace(/\.[^.]+$/, '').replace(/[-_]+/g, ' ').trim() || 'Medio'
}

export function presentationSlides(name: string, imported: PresentationSlideImport[]): Slide[] {
  return imported.map((item, index) => ({
    id: uid('s-'),
    kind: 'presentation',
    title: `${cleanTitle(name)} · ${index + 1}`,
    caption: item.title && item.title !== `Diapositiva ${index + 1}` ? item.title : `Diapositiva ${index + 1}`,
    lines: item.lines,
    mediaUrl: item.images[0],
    mediaUrls: item.images,
    mediaKind: item.images[0] ? 'image' : 'presentation',
    mediaName: name,
    layout: item.layout,
  }))
}

function singleMediaSlide(name: string, url: string, kind: 'image' | 'video' | 'audio'): Slide {
  const title = cleanTitle(name)
  return {
    id: uid('s-'),
    kind,
    title,
    caption: title,
    lines: [],
    mediaUrl: url,
    mediaKind: kind,
    mediaName: name,
  }
}

/** Importa un medio desde la app de escritorio o desde el navegador remoto. */
export async function importMedia(kind: ImportKind): Promise<MediaImportResult | null> {
  if (window.electronAPI) {
    if (kind === 'presentation') {
      const imported: PresentationImport | null = await window.electronAPI.presentationImport()
      if (!imported) return null
      return { title: imported.name, slides: presentationSlides(imported.name, imported.slides) }
    }
    const media = await window.electronAPI.mediaPick(kind)
    if (!media) return null
    return { title: cleanTitle(media.name), slides: [singleMediaSlide(media.name, media.url, media.kind)] }
  }

  const file = await chooseFile(kind)
  if (!file) return null

  if (kind === 'presentation') {
    const parsed = await parsePptxBuffer(await file.arrayBuffer(), file.name)
    const slides: PresentationSlideImport[] = []
    for (const slide of parsed.slides) {
      const images: string[] = []
      for (const image of slide.images) {
        images.push(await uploadWebFile(new Blob([image.data], { type: mimeFromName(image.name) }), image.name))
      }
      slides.push({ title: slide.title, lines: slide.lines, images, layout: slide.layout })
    }
    const title = cleanTitle(file.name)
    return { title, slides: presentationSlides(title, slides) }
  }

  const url = await uploadWebFile(file, file.name)
  return { title: cleanTitle(file.name), slides: [singleMediaSlide(file.name, url, kind)] }
}

/** Crea una lista de reproducción con varios archivos multimedia. */
export async function importMediaPlaylist(): Promise<MediaImportResult | null> {
  if (window.electronAPI) {
    const media = await window.electronAPI.mediaPickMany('any')
    if (!media || !media.length) return null
    return {
      title: 'Lista de reproducción',
      slides: media.map((item) => singleMediaSlide(item.name, item.url, item.kind)),
    }
  }

  const files = await chooseFiles('image/*,video/*,audio/*,.pptx,application/vnd.openxmlformats-officedocument.presentationml.presentation')
  if (!files.length) return null

  const slides: Slide[] = []
  for (const file of files) {
    if (/\\.pptx$/i.test(file.name)) {
      const parsed = await parsePptxBuffer(await file.arrayBuffer(), file.name)
      const imported: PresentationSlideImport[] = []
      for (const slide of parsed.slides) {
        const images: string[] = []
        for (const image of slide.images) {
          images.push(await uploadWebFile(new Blob([image.data], { type: mimeFromName(image.name) }), image.name))
        }
        imported.push({ title: slide.title, lines: slide.lines, images, layout: slide.layout })
      }
      slides.push(...presentationSlides(cleanTitle(file.name), imported))
      continue
    }

    const url = await uploadWebFile(file, file.name)
    const kind = file.type.startsWith('video/') || /\\.(mp4|webm|mov)$/i.test(file.name)
      ? 'video'
      : file.type.startsWith('audio/') || /\\.(mp3|wav|m4a|aac|ogg)$/i.test(file.name)
        ? 'audio'
        : 'image'
    slides.push(singleMediaSlide(file.name, url, kind))
  }

  if (!slides.length) return null
  return { title: 'Lista de reproducción', slides }
}
