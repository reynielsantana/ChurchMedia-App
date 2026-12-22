/**
 * PIN del control remoto web. El QR de la cabina lo lleva en la URL
 * (?pin=123456); se guarda en el teléfono para las siguientes visitas.
 * Si el operador escribió la dirección a mano sin PIN, se le pide una vez
 * cuando el servidor responde 401.
 */
const PIN_KEY = 'cps-remote-pin'

export function remotePin(): string {
  const fromUrl = new URLSearchParams(window.location.search).get('pin')?.trim()
  if (fromUrl) {
    try {
      localStorage.setItem(PIN_KEY, fromUrl)
    } catch {
      // Sin almacenamiento: el PIN de la URL vale para esta sesión.
    }
    return fromUrl
  }
  try {
    return localStorage.getItem(PIN_KEY) ?? ''
  } catch {
    return ''
  }
}

export function remotePinHeaders(): Record<string, string> {
  const pin = remotePin()
  return pin ? { 'X-Remote-Pin': pin } : {}
}

/** Pide el PIN al operador y lo guarda. Devuelve '' si cancela. */
export function askRemotePin(): string {
  const entered = window.prompt('PIN del control remoto (se ve en la cabina, junto al código QR):')?.trim() ?? ''
  if (entered) {
    try {
      localStorage.setItem(PIN_KEY, entered)
    } catch {
      // Se usará solo en este intento.
    }
  }
  return entered
}
