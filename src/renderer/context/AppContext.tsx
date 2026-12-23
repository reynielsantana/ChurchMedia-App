import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useRef,
  useState,
  type Dispatch,
  type ReactNode,
  type SetStateAction,
} from 'react'
import type { AppData, Background, BibleCatalogEntry, BibleModule } from '../../shared/types'
import { DEFAULT_APP_DATA } from '../../shared/seed'
import { resolveBibleLast, resolveThemes } from '../../shared/themes'

interface AppContextValue {
  data: AppData
  setData: Dispatch<SetStateAction<AppData>>
  ready: boolean
  /** Carga bajo demanda una traducción empaquetada (su texto no se guarda en el almacén). */
  loadBible: (id: string) => Promise<BibleModule | null>
}

const AppContext = createContext<AppContextValue | null>(null)

/** Traducciones de ejemplo incluidas en el seed: se marcan como muestra. */
const SAMPLE_NAMES: Record<string, string> = {
  rvr1960: 'RV1960 (muestra)',
  nvi: 'NVI (muestra)',
  ntv: 'NTV (muestra)',
}

function isSample(module: BibleModule): boolean {
  return Object.keys(module.verses).length < 500
}

/** Añade fondos nuevos a perfiles guardados antes de que existieran. */
function withDefaultBackgrounds(backgrounds: Background[]): Background[] {
  const ids = new Set(backgrounds.map((background) => background.id))
  const missing = DEFAULT_APP_DATA.backgrounds.filter((background) => !ids.has(background.id))
  return [...missing, ...backgrounds]
}

/** Módulo vacío para una traducción del catálogo; el texto se carga al elegirla. */
function catalogStub(entry: BibleCatalogEntry): BibleModule {
  return {
    id: entry.id,
    name: entry.name,
    abbr: entry.abbr,
    language: entry.language,
    copyright: entry.copyright,
    verses: {},
  }
}

function hasText(module: BibleModule | undefined): boolean {
  return Boolean(module && Object.keys(module.verses ?? {}).length > 0)
}

export function AppProvider({ children }: { children: ReactNode }) {
  const [data, setData] = useState<AppData>(DEFAULT_APP_DATA)
  const [ready, setReady] = useState(false)
  const dataRef = useRef(data)
  dataRef.current = data
  const bundledIds = useRef<Set<string>>(new Set())

  const loadBible = useCallback(async (id: string): Promise<BibleModule | null> => {
    const existing = dataRef.current.bibles.find((bible) => bible.id === id)
    if (hasText(existing)) return existing ?? null

    const loaded: BibleModule | null = window.electronAPI
      ? await window.electronAPI.bibleBundledById(id).catch(() => null)
      : await fetch(`/bible/${encodeURIComponent(id)}`)
          .then((response) => (response.ok ? (response.json() as Promise<BibleModule>) : null))
          .catch(() => null)

    if (!loaded?.verses) return null

    setData((current) => ({
      ...current,
      bibles: current.bibles.some((bible) => bible.id === loaded.id)
        ? current.bibles.map((bible) => (bible.id === loaded.id ? loaded : bible))
        : [loaded, ...current.bibles],
    }))
    return loaded
  }, [])

  useEffect(() => {
    let mounted = true
    async function boot() {
      const hasElectron = Boolean(window.electronAPI)
      if (hasElectron) {
        const [stored, catalog, primary] = await Promise.all([
          window.electronAPI.storeGet(),
          window.electronAPI.bibleCatalog().catch(() => [] as BibleCatalogEntry[]),
          window.electronAPI.bibleBundled().catch(() => null),
        ])
        if (!mounted) return

        bundledIds.current = new Set(catalog.map((entry) => entry.id))
        if (primary?.id) bundledIds.current.add(primary.id)

        const base: AppData = stored
          ? {
              ...DEFAULT_APP_DATA,
              ...stored,
              backgrounds: withDefaultBackgrounds(stored.backgrounds ?? []),
              titleDesigns: stored.titleDesigns ?? DEFAULT_APP_DATA.titleDesigns,
              mediaLibrary: stored.mediaLibrary ?? [],
              mediaPlaylists: stored.mediaPlaylists ?? [],
              settings: {
                ...DEFAULT_APP_DATA.settings,
                ...stored.settings,
                themes: resolveThemes(stored.settings?.themes),
                bibleLast: resolveBibleLast(stored.settings?.bibleLast),
              },
            }
          : DEFAULT_APP_DATA

        // Traducciones importadas por el usuario (no empaquetadas con la app).
        const existing = base.bibles
          .filter((bible) => !bundledIds.current.has(bible.id))
          .map((bible) =>
            SAMPLE_NAMES[bible.id] && isSample(bible) ? { ...bible, name: SAMPLE_NAMES[bible.id] } : bible,
          )

        const stubs = catalog.filter((entry) => entry.id !== primary?.id).map(catalogStub)

        const bibles = [
          ...(primary ? [primary] : []),
          ...stubs,
          ...existing.filter((bible) => !stubs.some((stub) => stub.id === bible.id)),
        ]

        setData({ ...base, bibles })
      } else {
        // Modo web / control remoto: catálogo ligero y texto de la versión principal.
        let bibles = DEFAULT_APP_DATA.bibles
        try {
          const [catalog, primary] = await Promise.all([
            fetch('/bibles')
              .then((response) => (response.ok ? (response.json() as Promise<BibleCatalogEntry[]>) : []))
              .catch(() => [] as BibleCatalogEntry[]),
            fetch('/bible')
              .then((response) => (response.ok ? (response.json() as Promise<BibleModule>) : null))
              .catch(() => null),
          ])
          if (Array.isArray(catalog) && catalog.length) {
            bundledIds.current = new Set(catalog.map((entry) => entry.id))
            if (primary?.id) bundledIds.current.add(primary.id)
            const stubs = catalog.filter((entry) => entry.id !== primary?.id).map(catalogStub)
            bibles = [...(primary ? [primary] : []), ...stubs]
          } else if (primary?.verses) {
            bibles = [primary, ...DEFAULT_APP_DATA.bibles.filter((bible) => bible.id !== primary.id)]
          }
        } catch {
          // Sin catálogo disponible: se usan las muestras.
        }
        if (!mounted) return
        setData({ ...DEFAULT_APP_DATA, bibles })
      }
      if (mounted) setReady(true)
    }
    void boot()
    return () => {
      mounted = false
    }
  }, [])

  // Persistencia local con pequeño debounce. Las traducciones empaquetadas no se
  // guardan: se cargan bajo demanda desde los recursos de la app.
  useEffect(() => {
    if (!ready) return
    if (!window.electronAPI) return
    const timer = window.setTimeout(() => {
      void window.electronAPI.storeSet({
        ...data,
        bibles: data.bibles.filter((bible) => !bundledIds.current.has(bible.id)),
      })
    }, 150)
    return () => window.clearTimeout(timer)
  }, [data, ready])

  return <AppContext.Provider value={{ data, setData, ready, loadBible }}>{children}</AppContext.Provider>
}

export function useApp(): AppContextValue {
  const ctx = useContext(AppContext)
  if (!ctx) throw new Error('useApp debe usarse dentro de AppProvider')
  return ctx
}
