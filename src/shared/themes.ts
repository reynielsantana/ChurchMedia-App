import type { BibleLastReading, ContentTheme, LiveState, Slide, ThemeKey, ThemeSet } from './types'

/** Tema neutro usado como respaldo cuando un perfil antiguo no tiene temas. */
export const DEFAULT_CONTENT_THEME: ContentTheme = {
  backgroundId: null,
  fontFamily: 'Inter, system-ui, sans-serif',
  fontSize: 4.6,
  overlayStyle: 'shadow',
}

export const DEFAULT_THEMES: ThemeSet = {
  bible: { ...DEFAULT_CONTENT_THEME },
  lyrics: { ...DEFAULT_CONTENT_THEME },
  background: { ...DEFAULT_CONTENT_THEME },
}

/** A qué tema pertenece una diapositiva según su contenido. */
export function themeKeyForSlide(slide: Slide | null | undefined): ThemeKey {
  if (slide?.kind === 'bible') return 'bible'
  if (slide?.kind === 'lyrics') return 'lyrics'
  return 'background'
}

/** Devuelve el tema aplicable, tolerando perfiles guardados sin temas. */
export function themeForSlide(
  themes: ThemeSet | undefined | null,
  slide: Slide | null | undefined,
): ContentTheme {
  const key = themeKeyForSlide(slide)
  const theme = themes?.[key]
  return theme ? { ...DEFAULT_CONTENT_THEME, ...theme } : DEFAULT_CONTENT_THEME
}

/** Fondo predeterminado de un tipo de contenido (null = usar el global). */
export function themeBackgroundId(
  themes: ThemeSet | undefined | null,
  slide: Slide | null | undefined,
): string | null {
  return themeForSlide(themes, slide).backgroundId
}

/** Completa un ThemeSet guardado con los valores que falten. */
export function resolveThemes(themes: Partial<ThemeSet> | undefined | null): ThemeSet {
  return {
    bible: { ...DEFAULT_CONTENT_THEME, ...themes?.bible },
    lyrics: { ...DEFAULT_CONTENT_THEME, ...themes?.lyrics },
    background: { ...DEFAULT_CONTENT_THEME, ...themes?.background },
  }
}

/** Completa la última lectura bíblica guardada. */
export function resolveBibleLast(last: Partial<BibleLastReading> | undefined | null): BibleLastReading {
  return {
    translationId: 'rvr1960',
    bookId: 'genesis',
    chapter: 1,
    verse: 1,
    ...last,
  }
}

/**
 * Resuelve tipografía y contraste de una diapositiva: lo explícito de la
 * diapositiva gana; después el tema del tipo de contenido y por último el
 * estilo global heredado.
 */
export function resolveSlideStyle(state: LiveState, slide: Slide | null | undefined) {
  const theme = themeForSlide(state.themes, slide)
  return {
    theme,
    fontFamily: slide?.fontFamily ?? theme.fontFamily ?? state.fontFamily ?? DEFAULT_CONTENT_THEME.fontFamily,
    fontSize: slide?.fontSize ?? theme.fontSize ?? state.fontSize,
    overlayStyle: slide?.overlayStyle ?? theme.overlayStyle ?? state.overlayStyle,
  }
}
