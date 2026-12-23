import { useEffect, useState } from 'react'
import { Check, Copy, ExternalLink, MonitorUp, Radio, X } from 'lucide-react'
import type { RemoteInfo, Slide } from '../../shared/types'
import { DEFAULT_TEXT_TEMPLATE, formatSlideText } from '../../shared/utils'
import { Btn, Field, inputClass } from './ui'

interface Props {
  template: string
  slide: Slide | null
  onChange: (value: string) => void
}

const PRESETS: Array<{ label: string; value: string }> = [
  { label: 'Referencia + letra', value: '{reference}\n{text}' },
  { label: 'Una línea', value: '{reference}: {text}' },
  { label: 'Título + letra', value: '{title} — {text}' },
  { label: 'Solo letra', value: '{text}' },
]

export function TextOutputPanel({ template, slide, onChange }: Props) {
  const [remote, setRemote] = useState<RemoteInfo | null>(null)
  const [copied, setCopied] = useState('')
  const [file, setFile] = useState<string | null>(null)

  useEffect(() => {
    if (!window.electronAPI) return
    void window.electronAPI.remoteInfo().then(setRemote).catch(() => setRemote(null))
    void window.electronAPI.textCurrentFile().then(setFile).catch(() => setFile(null))
  }, [])

  const port = remote?.port ?? 8080
  const host = remote?.ips[0] ?? '127.0.0.1'
  const origin = `http://${host}:${port}`
  const preview = formatSlideText(slide, template || DEFAULT_TEXT_TEMPLATE)

  const copy = async (label: string, value: string) => {
    try {
      await navigator.clipboard.writeText(value)
      setCopied(label)
      window.setTimeout(() => setCopied(''), 1800)
    } catch {
      setCopied('')
    }
  }

  const rows: Array<{ label: string; url: string; hint: string }> = [
    { label: 'Salida transparente OBS/vMix (recomendada)', url: `${origin}/overlay?box=0`, hint: 'Solo letra y logo, sin fondo ni caja' },
    { label: 'Transparente a pantalla completa', url: `${origin}/overlay?style=full&box=0`, hint: 'Letra centrada, sin fondo' },
    { label: 'Superposición con caja oscura', url: `${origin}/overlay`, hint: 'Letra abajo sobre caja semitransparente' },
    { label: 'Texto plano', url: `${origin}/text`, hint: 'Para OBS Text o vMix Data Source' },
    { label: 'Texto JSON', url: `${origin}/text.json`, hint: 'Campos title, reference, text…' },
  ]

  return (
    <div className="space-y-4 p-3">
      <div className="rounded-xl border border-cab-700 bg-cab-900/60 p-3 text-[11px] leading-relaxed text-slate-400">
        <p>
          <span className="font-bold text-slate-200">Transparencia real, sin pantalla verde.</span> En OBS añade una
          fuente <span className="font-bold text-slate-200">Navegador</span> (1920×1080) y en vMix una entrada
          <span className="font-bold text-slate-200"> Web Browser</span> con la primera dirección: solo viajan la
          letra y el logo, con fondo transparente, sobre tu cámara.
        </p>
        <p className="mt-1.5">
          Alternativa: abre la <span className="font-bold text-slate-200">ventana transparente</span> de abajo y
          captúrala en OBS con «Captura de ventana» (método Windows Graphics Capture y «Permitir transparencia»).
        </p>
        <p className="mt-1.5">
          <span className="font-bold text-amber-300">NDI:</span> ChurchMedia todavía no emite NDI nativo. Para llevar
          esta salida por NDI, convierte la ventana transparente con <span className="font-bold text-slate-200">NDI
          Scan Converter</span> (NDI Tools, gratis) o usa la salida NDI de OBS; en vMix, la entrada Web Browser ya
          entra con transparencia sin NDI.
        </p>
      </div>

      {window.electronAPI && (
        <div className="flex flex-wrap gap-1.5">
          <Btn className="min-h-9 flex-1 px-3 text-[11px]" onClick={() => void window.electronAPI.alphaShow('lower')}>
            <MonitorUp size={13} /> Abrir ventana transparente
          </Btn>
          <Btn className="min-h-9 flex-1 px-3 text-[11px]" onClick={() => void window.electronAPI.alphaShow('full')}>
            <MonitorUp size={13} /> Transparente pantalla completa
          </Btn>
          <Btn className="min-h-9 px-3 text-[11px]" onClick={() => void window.electronAPI.alphaClose()}>
            <X size={13} /> Cerrar
          </Btn>
        </div>
      )}

      <div className="space-y-2">
        {rows.map((row) => (
          <div key={row.label} className="rounded-lg border border-cab-700 bg-cab-950/70 p-2">
            <div className="mb-1 flex items-center justify-between gap-2">
              <div>
                <div className="text-[11px] font-bold text-slate-200">{row.label}</div>
                <div className="text-[11px] text-slate-400">{row.hint}</div>
              </div>
              <Btn className="min-h-9 px-2 text-[11px]" onClick={() => void copy(row.label, row.url)}>
                {copied === row.label ? <Check size={12} /> : <Copy size={12} />}
                {copied === row.label ? 'Copiado' : 'Copiar'}
              </Btn>
            </div>
            <input
              readOnly
              value={row.url}
              onFocus={(e) => e.target.select()}
              className="w-full rounded bg-cab-900 px-2 py-1 font-mono text-[11px] text-accent-300 outline-none ring-1 ring-cab-700"
            />
          </div>
        ))}
      </div>

      {window.electronAPI && (
        <div className="rounded-lg border border-cab-700 bg-cab-950/70 p-2">
          <div className="mb-1 flex items-center justify-between gap-2">
            <div>
              <div className="text-[11px] font-bold text-slate-200">Archivo para OBS Text</div>
              <div className="text-[11px] text-slate-400">
                Úsalo en una fuente «Texto (GDI+)» que lea desde archivo.
              </div>
            </div>
            <div className="flex gap-1">
              <Btn
                className="min-h-9 px-2 text-[11px]"
                onClick={async () => {
                  if (!window.electronAPI) return
                  const next = await window.electronAPI.textPickFile()
                  setFile(next)
                }}
              >
                Elegir…
              </Btn>
              {file && (
                <Btn
                  className="min-h-9 px-2 text-[11px]"
                  onClick={async () => {
                    if (!window.electronAPI) return
                    await window.electronAPI.textClearFile()
                    setFile(null)
                  }}
                >
                  Quitar
                </Btn>
              )}
            </div>
          </div>
          <div className="truncate font-mono text-[11px] text-accent-300">
            {file ? file : 'Sin archivo seleccionado.'}
          </div>
        </div>
      )}

      <div className="flex items-center gap-2 text-[11px] text-slate-400">
        <Radio size={12} className={remote?.running ? 'text-emerald-400' : 'text-slate-500'} />
        {remote?.running
          ? `Servidor activo en el puerto ${remote.port}.`
          : 'El servidor web está apagado: enciéndelo desde el botón QR para que OBS pueda leer el texto.'}
      </div>

      <Field label="Formato personalizado">
        <textarea
          className={`${inputClass} min-h-[92px] resize-y font-mono text-[11px] leading-relaxed`}
          value={template}
          onChange={(e) => onChange(e.target.value)}
          placeholder={DEFAULT_TEXT_TEMPLATE}
        />
      </Field>

      <div className="flex flex-wrap gap-1.5">
        {PRESETS.map((preset) => (
          <Btn
            key={preset.label}
            className="min-h-9 px-2 text-[11px]"
            active={template === preset.value}
            onClick={() => onChange(preset.value)}
          >
            {preset.label}
          </Btn>
        ))}
      </div>

      <div className="text-[11px] leading-relaxed text-slate-400">
        Marcadores: <span className="font-mono text-slate-300">{'{reference}'}</span>{' '}
        <span className="font-mono text-slate-300">{'{title}'}</span>{' '}
        <span className="font-mono text-slate-300">{'{section}'}</span>{' '}
        <span className="font-mono text-slate-300">{'{lines}'}</span>{' '}
        <span className="font-mono text-slate-300">{'{text}'}</span>
      </div>

      <div>
        <div className="mb-1 text-[11px] font-bold uppercase tracking-wide text-slate-400">Vista previa</div>
        <pre className="min-h-[64px] whitespace-pre-wrap rounded-lg border border-cab-700 bg-black/60 p-3 font-mono text-[11px] leading-relaxed text-emerald-200">
{preview || 'Sin diapositiva al aire.'}
        </pre>
      </div>

      <div className="flex gap-2">
        <Btn className="min-h-9 flex-1 text-[11px]" onClick={() => void copy('texto', preview)}>
          {copied === 'texto' ? <Check size={13} /> : <Copy size={13} />} Copiar texto actual
        </Btn>
        {window.electronAPI && (
          <Btn
            className="min-h-9 flex-1 text-[11px]"
            onClick={() => void window.electronAPI.openExternal(rows[0].url)}
          >
            <ExternalLink size={13} /> Abrir superposición
          </Btn>
        )}
      </div>
    </div>
  )
}
