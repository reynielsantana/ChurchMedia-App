import { BookOpen, Image as ImageIcon, Music2 } from 'lucide-react'
import type { ContentTheme, OverlayStyle, ThemeKey } from '../../shared/types'
import { useApp } from '../context/AppContext'
import { Btn, Field, inputClass } from './ui'

const FONTS = [
  ['Inter, system-ui, sans-serif', 'Inter'],
  ['Georgia, serif', 'Georgia'],
  ["'Times New Roman', serif", 'Times New Roman'],
  ['Arial, sans-serif', 'Arial'],
  ["'Trebuchet MS', sans-serif", 'Trebuchet'],
  ["'Courier New', monospace", 'Courier'],
] as const

const THEME_META: Array<{ key: ThemeKey; label: string; hint: string; icon: typeof BookOpen }> = [
  { key: 'bible', label: 'Biblia', hint: 'Versículos proyectados', icon: BookOpen },
  { key: 'lyrics', label: 'Letras', hint: 'Canciones y letras animadas', icon: Music2 },
  { key: 'background', label: 'Fondo', hint: 'Títulos, medios y contenido general', icon: ImageIcon },
]

/**
 * Temas independientes por tipo de contenido. Cada tema guarda su fondo,
 * tipografía, tamaño y contraste; la diapositiva puede sobrescribirlo.
 */
export function ThemePanel() {
  const { data, setData } = useApp()
  const themes = data.settings.themes

  const patchTheme = (key: ThemeKey, patch: Partial<ContentTheme>) =>
    setData((d) => ({
      ...d,
      settings: {
        ...d.settings,
        themes: { ...d.settings.themes, [key]: { ...d.settings.themes[key], ...patch } },
      },
    }))

  return (
    <div className="space-y-2 p-2">
      <p className="rounded-lg border border-cab-700 bg-cab-950 px-3 py-2 text-[11px] leading-relaxed text-slate-400">
        Cada contenido tiene su propio tema. El fondo de la diapositiva o de la canción siempre tiene prioridad sobre el
        fondo del tema.
      </p>

      <div className="grid gap-2 lg:grid-cols-3">
        {THEME_META.map(({ key, label, hint, icon: Icon }) => {
          const theme = themes[key]
          return (
            <section key={key} className="min-w-0 rounded-xl border border-cab-700 bg-cab-950 p-2.5">
              <header className="mb-2 flex items-center gap-2">
                <span className="flex h-7 w-7 shrink-0 items-center justify-center rounded-lg bg-accent-500/15 text-accent-400">
                  <Icon size={15} />
                </span>
                <div className="min-w-0">
                  <div className="text-[12px] font-bold text-slate-100">{label}</div>
                  <div className="truncate text-[11px] text-slate-400">{hint}</div>
                </div>
              </header>

              <Field label="Fondo">
                <select
                  className={inputClass}
                  value={theme.backgroundId ?? ''}
                  onChange={(e) => patchTheme(key, { backgroundId: e.target.value || null })}
                >
                  <option value="">Fondo global</option>
                  {data.backgrounds.map((bg) => (
                    <option key={bg.id} value={bg.id}>{bg.name}</option>
                  ))}
                </select>
              </Field>

              <div className="mt-2">
                <Field label="Fuente">
                  <select
                    className={inputClass}
                    value={theme.fontFamily}
                    onChange={(e) => patchTheme(key, { fontFamily: e.target.value })}
                  >
                    {FONTS.map(([value, name]) => (
                      <option key={value} value={value}>{name}</option>
                    ))}
                  </select>
                </Field>
              </div>

              <div className="mt-2">
                <Field label={`Tamaño: ${theme.fontSize.toFixed(1)}`}>
                  <input
                    type="range"
                    min={2.5}
                    max={7}
                    step={0.1}
                    value={theme.fontSize}
                    onChange={(e) => patchTheme(key, { fontSize: Number(e.target.value) })}
                  />
                </Field>
              </div>

              <div className="mt-2">
                <div className="mb-1 text-[11px] font-bold uppercase tracking-wide text-slate-400">Contraste</div>
                <div className="grid grid-cols-3 gap-1">
                  {(['shadow', 'outline', 'box'] as OverlayStyle[]).map((style) => (
                    <Btn
                      key={style}
                      className="px-1 text-[11px]"
                      active={theme.overlayStyle === style}
                      onClick={() => patchTheme(key, { overlayStyle: style })}
                    >
                      {style === 'shadow' ? 'Sombra' : style === 'outline' ? 'Contorno' : 'Caja'}
                    </Btn>
                  ))}
                </div>
              </div>
            </section>
          )
        })}
      </div>
    </div>
  )
}
