/** Modelo de dominio compartido entre el proceso principal (Electron) y el renderer. */

export type SlideKind = 'lyrics' | 'bible' | 'text' | 'image' | 'video' | 'audio' | 'presentation' | 'title'

export interface Slide {
  id: string
  kind: SlideKind
  title: string
  /** Referencia corta mostrada encima del texto (p. ej. "Juan 3:16" o "Coro"). */
  caption?: string
  lines: string[]
  /** Segunda versión bíblica / traducción, se muestra lado a lado. */
  secondaryLines?: string[]
  section?: string
  backgroundId?: string
  /** Archivo proyectado (imagen, vídeo, audio o diapositiva de presentación). */
  mediaUrl?: string
  /** Todas las imágenes extraídas de una diapositiva de PowerPoint. */
  mediaUrls?: string[]
  mediaKind?: 'image' | 'video' | 'audio' | 'presentation'
  mediaName?: string
  /** Diseño enriquecido de una diapositiva de PowerPoint (posiciones y formato). */
  layout?: PptxLayout
  /** Diseño del creador de títulos (afiche del servicio). */
  titleDesign?: TitleDesign
  /** Ajustes visuales propios de esta diapositiva (sobrescriben los globales). */
  fontSize?: number
  overlayStyle?: OverlayStyle
  fontFamily?: string
}

export interface ServiceItem {
  id: string
  type: SlideKind
  title: string
  sourceId?: string
  slides: Slide[]
  backgroundId?: string
  notes?: string
}

export interface SongSection {
  id: string
  label: string
  lines: string[]
}

export interface Song {
  id: string
  title: string
  artist?: string
  tags: string[]
  sections: SongSection[]
  backgroundId?: string
  /** Ajustes visuales propios de esta canción. */
  fontSize?: number
  overlayStyle?: OverlayStyle
  fontFamily?: string
  updatedAt: number
}

/* ------------------------------------------------------------------------- */
/* Reproductor multitrack                                                    */
/* ------------------------------------------------------------------------- */

export type MultitrackRole = 'music' | 'vocals' | 'click' | 'guide' | 'other'

/** Una pista (stem) del multitrack. El audio vive en userData/media. */
export interface MultitrackStem {
  id: string
  name: string
  url: string
  gain: number
  muted: boolean
  solo: boolean
  pan: number
  role: MultitrackRole
}

/** Una línea de la letra con su tiempo dentro del audio. */
export interface LyricCue {
  id: string
  /** Índice de la línea en la canción aplanada (secciones en orden). */
  lineIndex: number
  text: string
  sectionLabel: string
  /** Tiempo de inicio en ms; -1 = todavía sin asignar. */
  startMs: number
  endMs?: number
}

export interface MultitrackProject {
  id: string
  name: string
  /** Canción de la biblioteca que aporta la letra. */
  songId?: string
  bpm: number
  /** Tonalidad / clave de la canción (p. ej. "G mayor"). */
  key?: string
  /** Desplazamiento global de las letras respecto al audio (ms). */
  offsetMs: number
  masterGain: number
  clickEnabled: boolean
  clickVolume: number
  stems: MultitrackStem[]
  cues: LyricCue[]
  durationMs: number
  updatedAt: number
  /** Enlace con la computadora de cabina para enviar solo la sincronización de letras. */
  remote?: MultitrackLink
}

/** Programa de multitracks: orden de canciones (proyectos) para un show. */
export interface MultitrackShow {
  id: string
  name: string
  /** Identificadores de proyectos en orden. */
  projectIds: string[]
  /** Al terminar una canción, pasa automáticamente a la siguiente. */
  autoAdvance: boolean
  /** Segundos de pausa al finalizar una canción (0 = ir directo a la siguiente). */
  endPauseSec: number
}

/** Configuración del enlace de red del multitrack con la cabina. */
export interface MultitrackLink {
  enabled: boolean
  /** URL base de la cabina, p. ej. http://192.168.1.10:8080 */
  url: string
  /** Token opcional mostrado en la cabina. */
  token: string
  /** Proyectar también en esta computadora además de enviar a la cabina. */
  localProjection: boolean
}

/** Mensaje que la laptop de escenario envía a la cabina: solo texto/tiempo, nunca audio. */
export interface MultitrackCue {
  projectId: string
  projectName: string
  songId?: string
  songTitle: string
  lineIndex: number
  text: string
  sectionLabel: string
  positionMs: number
  playing: boolean
  /** Copia de la diapositiva para cabinas que no tengan la canción. */
  slide?: Slide
}


export type BibleCategory = 'law' | 'history' | 'poetry' | 'prophets' | 'gospels' | 'epistles' | 'revelation'

export interface BibleBook {
  id: string
  name: string
  abbr: string
  chapters: number
  category: BibleCategory
}

/** Metadatos de una traducción empaquetada (sin el texto completo). */
export interface BibleCatalogEntry {
  id: string
  name: string
  abbr?: string
  language: string
  copyright?: string
  /** Cantidad de versículos incluidos. */
  verses: number
  /** Traducción que la app carga y proyecta por defecto. */
  default?: boolean
}

export interface BibleModule {
  id: string
  name: string
  /** Abreviatura de la traducción, p. ej. "RVR1960". */
  abbr?: string
  language: string
  /** Aviso de derechos de autor de la traducción. */
  copyright?: string
  /** Clave: "libro:capitulo:versiculo", p. ej. "john:3:16". */
  verses: Record<string, string>
  /** Ajustes visuales propios de esta Biblia. */
  fontSize?: number
  overlayStyle?: OverlayStyle
  fontFamily?: string
}

/* ---------------------------------------------------------------------------
 * PowerPoint: estructura mínima para reproducir la diapositiva tal cual.
 * Las coordenadas están normalizadas (0..1) respecto al tamaño de la diapositiva.
 * ------------------------------------------------------------------------- */

export interface PptxRun {
  text: string
  bold?: boolean
  italic?: boolean
  underline?: boolean
  /** Tamaño en puntos (pt). */
  sizePt?: number
  /** Color en formato hexadecimal, p. ej. "#FF0000". */
  color?: string
  font?: string
}

export interface PptxParagraph {
  runs: PptxRun[]
  align?: 'left' | 'center' | 'right' | 'justify'
  level?: number
  bullet?: boolean
}

export interface PptxTextShape {
  kind: 'text'
  x: number
  y: number
  w: number
  h: number
  paragraphs: PptxParagraph[]
  fill?: string
  /** Rotación en grados. */
  rotation?: number
  valign?: 'top' | 'middle' | 'bottom'
}

export interface PptxImageShape {
  kind: 'image'
  x: number
  y: number
  w: number
  h: number
  /** Índice dentro de la lista de imágenes de la diapositiva. */
  imageIndex: number
  rotation?: number
}

export type PptxShape = PptxTextShape | PptxImageShape

export interface PptxLayout {
  /** Tamaño de la diapositiva en EMU (para conservar la proporción). */
  width: number
  height: number
  /** Color o degradado CSS de fondo. */
  background?: string
  shapes: PptxShape[]
}

export interface Background {
  id: string
  name: string
  kind: 'gradient' | 'animated' | 'image' | 'video'
  /** CSS gradient, identificador de animación o URL media:///... */
  value: string
  /** Miniatura (solo para vídeos/imágenes). */
  thumb?: string
}

/* ---------------------------------------------------------------------------
 * Creador de títulos: afiche del servicio con líneas de texto y un fondo.
 * ------------------------------------------------------------------------- */

export interface TitleLine {
  id: string
  text: string
  /** Tamaño en unidades cqw (ancho del contenedor). */
  fontSize: number
  fontFamily: string
  color: string
  bold: boolean
  italic: boolean
  uppercase: boolean
  /** Espaciado entre letras en em. */
  letterSpacing: number
  /** Posición libre en el lienzo (0-100 % del ancho/alto). */
  x?: number
  y?: number
  /** Ancho de la caja de texto en % del lienzo. */
  width?: number
}

export type TitleAlign = 'left' | 'center' | 'right'
export type TitleVAlign = 'top' | 'center' | 'bottom'

export interface TitleDesign {
  id: string
  name: string
  backgroundId: string | null
  lines: TitleLine[]
  align: TitleAlign
  valign: TitleVAlign
  /** Relleno interior en cqw. */
  padding: number
  /** Oscurecido del fondo de 0 a 0.85 para mejorar el contraste. */
  scrim: number
  logoEnabled: boolean
  /** Lienzo libre: cada línea se coloca con x/y en lugar de fluir en columna. */
  canvas?: boolean
  /** Logo en el lienzo: centro horizontal y borde superior en % del lienzo. */
  logoX?: number
  logoY?: number
  /** Altura máxima del logo en cqw. */
  logoSize?: number
  updatedAt: number
}

/* ---------------------------------------------------------------------------
 * Acción automática al terminar la cuenta regresiva.
 * ------------------------------------------------------------------------- */

export type TimerEndType = 'none' | 'image' | 'slide' | 'text' | 'background' | 'title'

export interface TimerEndAction {
  type: TimerEndType
  /** Imagen a proyectar (acción "image"). */
  mediaUrl?: string
  mediaName?: string
  /** Texto a proyectar (acción "text"). */
  text?: string
  caption?: string
  /** Diapositiva del show (acción "slide"). */
  slideId?: string
  /** Tema/fondo a mostrar (acción "background"). */
  backgroundId?: string
  /** Afiche del creador de títulos (acción "title"). */
  titleDesignId?: string
}

export type OverlayStyle = 'shadow' | 'outline' | 'box'

/* ---------------------------------------------------------------------------
 * Temas por tipo de contenido: cada tema combina un fondo y un estilo de
 * texto. La Biblia, las letras y el fondo general pueden verse distintos.
 * ------------------------------------------------------------------------- */

export type ThemeKey = 'bible' | 'lyrics' | 'background'

export interface ContentTheme {
  /** Fondo propio del tema; null = usar el fondo global. */
  backgroundId: string | null
  fontFamily: string
  /** Tamaño base del texto en unidades cqw. */
  fontSize: number
  overlayStyle: OverlayStyle
}

export interface ThemeSet {
  bible: ContentTheme
  lyrics: ContentTheme
  background: ContentTheme
}

/* ---------------------------------------------------------------------------
 * Letras animadas: transición de diapositiva, entrada de líneas y movimiento
 * continuo. Se guardan en Settings y viajan en LiveState hasta la salida.
 * ------------------------------------------------------------------------- */

export type LyricsTransition =
  | 'none'
  | 'fade'
  | 'slide-up'
  | 'slide-left'
  | 'zoom'
  | 'blur'
  | 'wipe'
  | 'flip'

export type LyricsLineEffect = 'none' | 'rise' | 'drop' | 'blur' | 'scale' | 'typewriter' | 'words'

export type LyricsMotion = 'none' | 'breathe' | 'float' | 'glow'

export type TimerMode = 'countdown' | 'countup'
export type TimerPosition = 'top-left' | 'top-right' | 'bottom-left' | 'bottom-right'

/** Cuenta regresiva / cronómetro proyectado. */
export interface LiveTimer {
  visible: boolean
  mode: TimerMode
  /** Duración configurada en segundos (solo para cuenta regresiva). */
  durationSec: number
  /** Epoch ms del inicio de la ejecución actual; null si está en pausa. */
  startedAt: number | null
  /** Tiempo acumulado de ejecuciones anteriores, en milisegundos. */
  elapsedMs: number
  /** Etiqueta opcional (p. ej. "Comenzamos en"). */
  label: string
  position: TimerPosition
  /** Se marca cuando la cuenta regresiva llega a cero. */
  finished: boolean
}

export interface LiveState {
  slide: Slide | null
  background: Background | null
  textVisible: boolean
  blackout: boolean
  logoVisible: boolean
  logoUrl: string | null
  /** Muestra el logo centrado cuando no hay ningún diapositiva en proyección. */
  idleLogoEnabled: boolean
  dualVersion: boolean
  overlayStyle: OverlayStyle
  /** Tamaño base del texto en unidades cqw (container query width). */
  fontSize: number
  /** Familia tipográfica preferida para el texto proyectado. */
  fontFamily?: string
  /** Temas por tipo de contenido (Biblia, letras y fondo). */
  themes: ThemeSet
  /** Animación de entrada entre diapositivas. */
  lyricsTransition: LyricsTransition
  /** Animación de entrada de cada línea de letra. */
  lyricsLineEffect: LyricsLineEffect
  /** Movimiento continuo mientras la diapositiva está al aire. */
  lyricsMotion: LyricsMotion
  /** Duración de la transición de diapositiva, en ms. */
  lyricsTransitionMs: number
  /** Retardo entre líneas, en ms. */
  lyricsStaggerMs: number
  /** Cuenta regresiva / cronómetro de la salida. */
  timer: LiveTimer
  updatedAt: number
  /** Contador incremental útil para depurar la sincronización. */
  revision: number
}

/**
 * Mensaje privado para la tarima. Viaja en un canal SEPARADO del LiveState:
 * la salida a congregación y la superposición OBS/vMix nunca lo reciben ni
 * lo renderizan; solo lo ven la cabina y el monitor de escenario.
 */
export interface StageMessage {
  text: string
  visible: boolean
  updatedAt: number
}

/** Última referencia bíblica abierta por el operador. */
export interface BibleLastReading {
  translationId: string
  bookId: string
  chapter: number
  verse: number
}

export interface Settings {
  maxLinesPerSlide: number
  maxCharsPerLine: number
  dualVersion: boolean
  overlayStyle: OverlayStyle
  fontSize: number
  fontFamily: string
  /** Temas independientes para Biblia, letras y fondo. */
  themes: ThemeSet
  /** Última lectura bíblica usada (se restaura al abrir la Biblia). */
  bibleLast: BibleLastReading
  /** Animación de entrada entre diapositivas. */
  lyricsTransition: LyricsTransition
  /** Animación de entrada de cada línea de letra. */
  lyricsLineEffect: LyricsLineEffect
  /** Movimiento continuo mientras la diapositiva está al aire. */
  lyricsMotion: LyricsMotion
  /** Duración de la transición de diapositiva, en ms. */
  lyricsTransitionMs: number
  /** Retardo entre líneas, en ms. */
  lyricsStaggerMs: number
  transparentOutput: boolean
  remoteEnabled: boolean
  /** PIN del control remoto web. Vacío = se genera uno al arrancar el servidor. */
  remotePin: string
  idleLogoEnabled: boolean
  /** Aceptar la sincronización de letras enviada por un multitrack en red. */
  multitrackReceive: boolean
  /** Token opcional para autorizar el multitrack remoto (vacío = sin token). */
  multitrackToken: string
  /** Código de activación firmado de «Detectar letras» (vacío = sin activar). */
  licenseDetectarLetras: string
  /** Tarjeta de salida del multitrack (`default` = la del sistema). */
  multitrackOutputDeviceId: string
  /** Nombre legible de la salida elegida, para mostrarla si se desconecta. */
  multitrackOutputDeviceLabel: string
  /** Plantilla de texto para OBS/vMix. Admite {reference}, {title}, {section}, {lines}, {text}. */
  textTemplate: string
  /** Qué proyectar automáticamente cuando la cuenta regresiva llega a cero. */
  timerEnd: TimerEndAction
}

export interface RemoteInfo {
  enabled: boolean
  running: boolean
  port: number
  ips: string[]
  url: string | null
  /** PIN que exige el servidor para controlar; viaja dentro de la URL del QR. */
  pin: string
  error?: string | null
}

/** Qué pasó con el archivo de datos al arrancar, si hubo que recuperarlo. */
export interface DataRecoveryInfo {
  kind: 'restored' | 'corrupt'
  /** Nombre del respaldo restaurado (solo en kind 'restored'). */
  backupName?: string
  /** Nombre donde se conservó el archivo dañado (solo en kind 'corrupt'). */
  preservedName?: string
}

/** Presencia del driver ASIO4ALL en el equipo (solo informativa). */
export interface AsioInfo {
  installed: boolean
  description?: string
  dllPath?: string
  panelPath?: string
}

/* ---------------------------------------------------------------------------
 * Multipantalla: salidas auxiliares que pueden espejar el programa o mostrar
 * un contenido fijo distinto (canción, versículo, fondo, título, etc.).
 * ------------------------------------------------------------------------- */

export type ScreenMode = 'live' | 'pinned' | 'black' | 'logo'

/** Contenido fijo asignado a una pantalla auxiliar. */
export interface ScreenPin {
  /** Etiqueta legible para el operador. */
  label: string
  /** Diapositiva fija (instantánea completa). */
  slide: Slide | null
  /** Fondo fijo; null = sin fondo. */
  background: Background | null
  updatedAt: number
}

export interface ScreenConfig {
  id: string
  name: string
  /** Monitor de Electron asignado; null = ventana libre. */
  displayId: number | null
  mode: ScreenMode
  pin: ScreenPin | null
  /** La ventana de esta pantalla debe permanecer abierta. */
  enabled: boolean
  /** Mostrar el texto de la diapositiva (por defecto sí). */
  showText?: boolean
  /** Mostrar la cuenta regresiva / cronómetro (por defecto sí). */
  showTimer?: boolean
  /** Mostrar el logo de la iglesia (por defecto sí). */
  showLogo?: boolean
}

export interface ScreenDisplayInfo {
  index: number
  id: number
  label: string
  primary: boolean
  width: number
  height: number
}

export interface ScreensInfo {
  screens: ScreenConfig[]
  displays: ScreenDisplayInfo[]
  /** ids de pantallas con ventana abierta ahora mismo. */
  open: string[]
  /** Monitor donde está ahora la salida principal del programa. */
  mainDisplayId: number | null
}

export type MediaAssetKind = 'image' | 'video' | 'audio'

/** Archivo de la biblioteca multimedia (el archivo vive en userData/media). */
export interface MediaAsset {
  id: string
  name: string
  kind: MediaAssetKind
  url: string
  /** Miniatura JPEG (data URL pequeña) capturada del vídeo. */
  thumb?: string
  tags: string[]
  favorite: boolean
  /** Marcado como fondo (también existe en backgrounds). */
  isBackground?: boolean
  size?: number
  durationMs?: number
  /** Huella ligera para detectar duplicados: nombre+tamaño+muestra. */
  fingerprint?: string
  addedAt: number
}

/** Lista del culto: orden de multimedia para proyectar en secuencia. */
export interface MediaPlaylist {
  id: string
  name: string
  assetIds: string[]
  updatedAt: number
}

export interface AppData {
  serviceTitle: string
  songs: Song[]
  bibles: BibleModule[]
  backgrounds: Background[]
  service: ServiceItem[]
  /** Diseños del creador de títulos (afiches del servicio). */
  titleDesigns: TitleDesign[]
  /** Proyectos del reproductor multitrack. */
  multitracks: MultitrackProject[]
  /** Programas de multitrack (orden de canciones). */
  multitrackShows: MultitrackShow[]
  /** Biblioteca multimedia y listas del culto. */
  mediaLibrary: MediaAsset[]
  mediaPlaylists: MediaPlaylist[]
  activeBackgroundId: string | null
  logoPath: string | null
  settings: Settings
}

export interface PickedMedia {
  id: string
  name: string
  kind: 'image' | 'video' | 'audio'
  url: string
}

/** Diapositiva extraída de un .pptx. Las imágenes ya están guardadas como media:///. */
export interface PresentationSlideImport {
  title: string
  lines: string[]
  images: string[]
  /** Diseño enriquecido (posiciones y formato original de PowerPoint). */
  layout?: PptxLayout
}

export interface PresentationImport {
  name: string
  slides: PresentationSlideImport[]
}

export type WindowKind = 'control' | 'output' | 'stage' | 'overlay'

/**
 * Estado de la actualización para el aviso de la cabina.
 * - `available`: hay una versión más nueva. Si `auto` es true (Windows),
 *   se puede descargar e instalar desde el programa; si no, descarga manual.
 * - `downloading`: descargando dentro del programa (`percent` 0–100).
 * - `ready`: descargada; falta reiniciar para instalar.
 * - `error`: la descarga automática falló; queda la descarga manual.
 */
export interface UpdateInfo {
  version: string
  url: string
  notas?: string
  phase: 'available' | 'downloading' | 'ready' | 'error'
  auto: boolean
  percent?: number
  error?: string
}

/** Resultado de verificar un código de activación firmado. */
export interface LicenseCheck {
  ok: boolean
  /** Correo del donante, solo si el código es válido. */
  email?: string
  /** Mensaje claro para el usuario cuando el código no sirve. */
  error?: string
}

/** Estado del motor de voz local (whisper.cpp + modelo) de las funciones inteligentes. */
export interface WhisperStatus {
  /** Binario y modelo ya descargados y verificados. */
  ready: boolean
  /** La plataforma tiene binario oficial disponible para descargar. */
  supported: boolean
  /** Hay una descarga del motor en curso ahora mismo. */
  downloading?: boolean
  /** Mensaje claro cuando no está listo o no hay soporte. */
  message?: string
}

export interface WhisperProgress {
  phase: 'binary' | 'model' | 'verify' | 'done' | 'error'
  /** 0..1 dentro de la fase. */
  percent: number
  message: string
}

/** Palabra transcrita con su tiempo dentro del audio. */
export interface TranscribedWord {
  text: string
  startMs: number
  endMs: number
}

export interface TranscribeResult {
  ok: boolean
  words: TranscribedWord[]
  error?: string
}
