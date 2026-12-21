import { ImagePlus, Settings2 } from 'lucide-react'
import { useEffect, useState } from 'react'
import { useApp } from '../context/AppContext'
import { Btn, Field, Panel, inputClass } from './ui'

/** Ajustes de apariencia de la salida. Las acciones principales están en LiveDock. */
export function LiveControls() {
  const { data, setData } = useApp()
  const [displays, setDisplays] = useState<Array<{ index: number; label: string; primary: boolean; width: number; height: number }>>([])

  useEffect(() => {
    if (!window.electronAPI) return
    void window.electronAPI.displayList().then(setDisplays).catch(() => setDisplays([]))
  }, [])

  const patchSettings = (patch: Partial<typeof data.settings>) =>
    setData((d) => ({ ...d, settings: { ...d.settings, ...patch } }))

  const importLogo = async () => {
    const media = await window.electronAPI.mediaPick('image')
    if (media) setData((d) => ({ ...d, logoPath: media.url }))
  }

  const toggleTransparent = async () => {
    const next = !data.settings.transparentOutput
    patchSettings({ transparentOutput: next })
    await window.electronAPI.setTransparent(next)
  }

  return (
    <Panel title="Apariencia de salida" icon={<Settings2 size={13} />} className="min-h-0 flex-1">
      <div className="space-y-3 p-3">
        <label className="flex cursor-pointer items-center gap-2 text-[11px] text-slate-300">
          <input
            type="checkbox"
            checked={data.settings.dualVersion}
            onChange={(e) => patchSettings({ dualVersion: e.target.checked })}
            className="accent-accent-500"
          />
          Mostrar dos versiones en pantalla dividida
        </label>

        <div className="rounded-lg border border-cab-700 bg-cab-950 px-3 py-2 text-[11px] leading-relaxed text-slate-400">
          La tipografía, el tamaño y el contraste se configuran por tipo de contenido en
          <b className="text-slate-200"> Herramientas → Temas</b> (Biblia, letras y fondo).
        </div>

        <div className="grid grid-cols-2 gap-2 border-t border-cab-700 pt-2">
          <Btn onClick={() => void importLogo()}><ImagePlus size={13} /> Cambiar logo</Btn>
          <Btn active={data.settings.transparentOutput} onClick={() => void toggleTransparent()}>
            Fondo transparente
          </Btn>
        </div>

        <div className="grid grid-cols-2 gap-2">
          <Field label="Líneas por diapositiva">
            <input
              className="w-full rounded bg-cab-950 px-2 py-1 text-xs outline-none ring-1 ring-cab-600"
              type="number"
              min={1}
              max={8}
              value={data.settings.maxLinesPerSlide}
              onChange={(e) => patchSettings({ maxLinesPerSlide: Number(e.target.value) })}
            />
          </Field>
          <Field label="Caracteres por línea">
            <input
              className="w-full rounded bg-cab-950 px-2 py-1 text-xs outline-none ring-1 ring-cab-600"
              type="number"
              min={20}
              max={90}
              value={data.settings.maxCharsPerLine}
              onChange={(e) => patchSettings({ maxCharsPerLine: Number(e.target.value) })}
            />
          </Field>
        </div>
        <div className="border-t border-cab-700 pt-2">
          <div className="mb-1 text-[11px] font-bold uppercase tracking-wide text-slate-400">Pantallas</div>
          <div className="grid grid-cols-2 gap-2">
            <Field label="Salida principal">
              <select className={inputClass} defaultValue={0} onChange={(e) => void window.electronAPI?.moveOutputToDisplay(Number(e.target.value))}>
                {displays.map((display) => (
                  <option key={display.index} value={display.index}>{display.label}{display.primary ? ' (principal)' : ''}</option>
                ))}
              </select>
            </Field>
            <Field label="Monitor de escenario">
              <select className={inputClass} defaultValue={0} onChange={(e) => void window.electronAPI?.moveStageToDisplay(Number(e.target.value))}>
                {displays.map((display) => (
                  <option key={display.index} value={display.index}>{display.label}{display.primary ? ' (principal)' : ''}</option>
                ))}
              </select>
            </Field>
          </div>
        </div>
      </div>
    </Panel>
  )
}
