import type { Slide } from './types'

export function uid(prefix = ''): string {
  return `${prefix}${Date.now().toString(36)}${Math.random().toString(36).slice(2, 8)}`
}

export function clamp(value: number, min: number, max: number): number {
  return Math.min(max, Math.max(min, value))
}

export const DEFAULT_TEXT_TEMPLATE = '{reference}\n{text}'

/**
 * Formatea una diapositiva con la plantilla configurada para OBS/vMix.
 * Marcadores disponibles: {reference}, {title}, {caption}, {section}, {lines}, {text}.
 */
export function formatSlideText(slide: Slide | null, template: string = DEFAULT_TEXT_TEMPLATE): string {
  if (!slide) return ''
  const text = slide.lines.filter((line) => line.trim().length > 0).join('\n')
  const values: Record<string, string> = {
    reference: slide.caption || slide.title || '',
    caption: slide.caption || '',
    title: slide.title || '',
    section: slide.section || slide.caption || '',
    lines: text,
    text,
  }
  const result = (template || DEFAULT_TEXT_TEMPLATE).replace(/\{(\w+)\}/g, (all, key: string) =>
    key in values ? values[key] : all,
  )
  return result.replace(/[ \t]+\n/g, '\n').trim()
}
