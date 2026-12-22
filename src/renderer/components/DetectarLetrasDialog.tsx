import { useState } from 'react'
import { Heart, KeyRound, Sparkles, X } from 'lucide-react'
import { Btn, inputClass } from './ui'

const PAYPAL_OFRENDA_URL = 'https://www.paypal.com/donate/?hosted_button_id=YHVTEB6E6TGXA'

interface Props {
  open: boolean
  onClose: () => void
  /** Se llama con el código ya verificado para guardarlo en los ajustes. */
  onActivated: (code: string) => void
}

/**
 * Activación de las funciones inteligentes («Detectar letras» y «Seguir lectura»): se habilitan con una ofrenda de
 * apoyo mínima de US$25 por PayPal. Al donar, el código de activación llega
 * por correo; aquí se pega y se verifica sin internet (firma Ed25519 en el
 * proceso principal, ver src/main/license.ts).
 */
export function DetectarLetrasDialog({ open, onClose, onActivated }: Props) {
  const [code, setCode] = useState('')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [done, setDone] = useState(false)

  if (!open) return null

  const activate = async () => {
    setBusy(true)
    setError(null)
    try {
      const result = await window.electronAPI.licenseVerify(code)
      if (result.ok) {
        onActivated(code.trim())
        setDone(true)
      } else {
        setError(result.error || 'Ese código no es válido. Revisa que lo copiaste completo.')
      }
    } catch {
      setError('No se pudo verificar el código. Inténtalo de nuevo.')
    } finally {
      setBusy(false)
    }
  }

  return (
    <div className="fixed inset-0 z-[60] flex items-center justify-center bg-black/80 p-3" onClick={onClose}>
      <div
        className="flex w-full max-w-md flex-col overflow-hidden rounded-xl border border-cab-600 bg-cab-900 shadow-2xl"
        onClick={(event) => event.stopPropagation()}
      >
        <header className="flex shrink-0 items-center gap-2 border-b border-cab-700 bg-cab-950 px-4 py-3">
          <Sparkles size={16} className="text-accent-400" />
          <div className="min-w-0 flex-1">
            <div className="text-sm font-bold text-white">Funciones inteligentes</div>
            <div className="truncate text-xs text-slate-400">Detectar letras en secuencias y Seguir lectura bíblica por voz</div>
          </div>
          <Btn className="h-8 px-2" onClick={onClose} title="Cerrar">
            <X size={14} />
          </Btn>
        </header>

        {done ? (
          <div className="flex flex-col gap-3 p-4">
            <p className="text-xs leading-relaxed text-slate-200">
              ¡Gracias por tu ofrenda de apoyo! Las <strong className="text-white">funciones inteligentes</strong> (Detectar letras y Seguir lectura) quedaron activadas en esta computadora.
            </p>
            <Btn variant="primary" className="h-9 text-xs" onClick={onClose}>
              Listo
            </Btn>
          </div>
        ) : (
          <div className="flex flex-col gap-3 p-4">
            <p className="text-xs leading-relaxed text-slate-200">
              ChurchMedia es gratuito. Las funciones inteligentes —<strong className="text-white">Detectar letras</strong> en las secuencias y <strong className="text-white">Seguir lectura</strong> bíblica por voz— se habilitan con una{' '}
              <strong className="text-white">ofrenda de apoyo mínima de US$25</strong> por PayPal, que ayuda a que el
              programa siga llegando gratis a las iglesias.
            </p>
            <Btn
              variant="primary"
              className="h-9 text-xs"
              onClick={() => void window.electronAPI.openExternal(PAYPAL_OFRENDA_URL)}
            >
              <Heart size={13} /> Dar ofrenda
            </Btn>
            <p className="text-xs leading-relaxed text-slate-400">
              Al completar tu ofrenda, te enviaremos el código de activación al correo de tu cuenta de PayPal. Pégalo
              aquí para habilitar las funciones:
            </p>
            <textarea
              className={`${inputClass} min-h-[72px] resize-none font-mono`}
              placeholder="CMDL-XXXX-XXXX-…"
              value={code}
              onChange={(event) => setCode(event.target.value)}
              spellCheck={false}
              aria-label="Código de activación"
            />
            {error && (
              <div className="rounded-lg border border-red-500/30 bg-red-500/10 p-3 text-xs leading-relaxed text-red-200">
                {error}
              </div>
            )}
            <Btn variant="primary" className="h-9 text-xs" onClick={() => void activate()} disabled={busy || !code.trim()}>
              <KeyRound size={13} /> {busy ? 'Verificando…' : 'Activar'}
            </Btn>
            <p className="text-xs leading-relaxed text-slate-400">
              ¿Ya donaste y no te llegó el código? Revisa el correo no deseado o escríbenos por WhatsApp al +1
              809-827-2959 con tu comprobante.
            </p>
          </div>
        )}
      </div>
    </div>
  )
}
