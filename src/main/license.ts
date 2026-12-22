import crypto from 'node:crypto'

/**
 * Activación de funciones de apoyo con código firmado (Ed25519).
 *
 * «Detectar letras» se habilita con una ofrenda de apoyo mínima de US$25 por
 * PayPal. Al donar, el servidor (churchmediard.vercel.app/api/paypal-ipn)
 * genera un código firmado con la clave privada y lo envía por correo; aquí
 * se verifica sin internet con la clave pública embebida. Nadie puede
 * inventarse un código válido: solo el servidor de Elvis puede firmarlos.
 *
 * Formato: CMDL-XXXX-XXXX-... en base32 (RFC 4648, sin relleno), agrupado de
 * 4 en 4. El cuerpo es payload||firma; payload es el JSON
 * {v:1, feature:'detectar-letras', email, iat} y la firma ocupa los últimos
 * 64 bytes. Debe coincidir exactamente con web/api/_licencia.js del sitio.
 */

export const FEATURE_DETECTAR_LETRAS = 'detectar-letras'

const CLAVE_PUBLICA_PEM = `-----BEGIN PUBLIC KEY-----
MCowBQYDK2VwAyEAPc0ZF5M/RITHfAijzJ9PCAyaRiD7/78U0iJRsDp5nyw=
-----END PUBLIC KEY-----`

const ALFABETO = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ234567'
const BYTES_FIRMA = 64

function base32Decodificar(texto: string): Buffer | null {
  let bits = 0
  let valor = 0
  const bytes: number[] = []
  for (const caracter of texto) {
    const indice = ALFABETO.indexOf(caracter)
    if (indice < 0) return null
    valor = (valor << 5) | indice
    bits += 5
    if (bits >= 8) {
      bytes.push((valor >>> (bits - 8)) & 0xff)
      bits -= 8
    }
  }
  return Buffer.from(bytes)
}

function base32Codificar(buffer: Buffer): string {
  let bits = 0
  let valor = 0
  let salida = ''
  for (const byte of buffer) {
    valor = (valor << 8) | byte
    bits += 8
    while (bits >= 5) {
      salida += ALFABETO[(valor >>> (bits - 5)) & 31]
      bits -= 5
    }
  }
  if (bits > 0) salida += ALFABETO[(valor << (5 - bits)) & 31]
  return salida
}

export interface LicenseCheck {
  ok: boolean
  /** Correo del donante, solo si el código es válido. */
  email?: string
  /** Mensaje claro para el usuario cuando el código no sirve. */
  error?: string
}

/**
 * Verifica un código de activación pegado por el usuario. Tolera espacios,
 * saltos de línea, guiones y minúsculas, porque el código viaja por correo y
 * WhatsApp y se pega a mano.
 */
export function verifyLicenseCode(code: string, feature: string = FEATURE_DETECTAR_LETRAS): LicenseCheck {
  const limpio = String(code || '')
    .trim()
    .toUpperCase()
    .replace(/^CMDL/, '')
    .replace(/[^A-Z2-7]/g, '')
  if (!limpio) return { ok: false, error: 'Pega el código de activación completo.' }

  const cuerpo = base32Decodificar(limpio)
  // Forma canónica: re-codificar debe dar el mismo texto. Sin esto, cambiar
  // los últimos caracteres podría no alterar los bytes (bits de relleno).
  if (!cuerpo || cuerpo.length <= BYTES_FIRMA || base32Codificar(cuerpo) !== limpio) {
    return { ok: false, error: 'Ese código no parece completo. Cópialo entero desde el correo y pégalo de nuevo.' }
  }

  const payload = cuerpo.subarray(0, cuerpo.length - BYTES_FIRMA)
  const firma = cuerpo.subarray(cuerpo.length - BYTES_FIRMA)

  let datos: { v?: unknown; feature?: unknown; email?: unknown }
  try {
    datos = JSON.parse(payload.toString('utf8'))
  } catch {
    return { ok: false, error: 'Ese código no es válido. Revisa que lo copiaste completo, sin cambiar ninguna letra.' }
  }

  let firmaValida = false
  try {
    firmaValida = crypto.verify(null, payload, CLAVE_PUBLICA_PEM, firma)
  } catch {
    firmaValida = false
  }
  if (!firmaValida || datos.v !== 1) {
    return { ok: false, error: 'Ese código no es válido. Revisa que lo copiaste completo, sin cambiar ninguna letra.' }
  }
  if (datos.feature !== feature) {
    return { ok: false, error: 'Ese código corresponde a otra función, no a Detectar letras.' }
  }

  return { ok: true, email: typeof datos.email === 'string' ? datos.email : undefined }
}
