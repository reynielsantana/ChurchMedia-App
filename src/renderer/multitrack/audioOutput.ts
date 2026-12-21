/**
 * Utilidades para elegir la tarjeta de audio de salida del multitrack.
 *
 * Chromium expone los endpoints de Windows (WASAPI) mediante
 * `navigator.mediaDevices.enumerateDevices()` y permite dirigir un
 * `AudioContext` a uno concreto con `AudioContext.setSinkId()`. Los drivers
 * ASIO (incluido ASIO4ALL) no son endpoints de Windows y por eso no aparecen
 * en la lista: para usar la misma tarjeta hay que elegir su salida WASAPI.
 */

export interface AudioOutputOption {
  deviceId: string
  label: string
}

/** ¿Puede este Chromium dirigir el audio a una tarjeta concreta? */
export function supportsOutputRouting(): boolean {
  return typeof AudioContext !== 'undefined' && 'setSinkId' in AudioContext.prototype
}

/**
 * Lista las salidas de audio disponibles. Las etiquetas solo llegan si el
 * renderer tiene permiso de medios (Electron lo concede por defecto).
 */
export async function listAudioOutputs(): Promise<AudioOutputOption[]> {
  if (typeof navigator === 'undefined' || !navigator.mediaDevices?.enumerateDevices) return []
  const devices = await navigator.mediaDevices.enumerateDevices()
  return devices
    .filter((device) => device.kind === 'audiooutput')
    .map((device, index) => ({
      deviceId: device.deviceId || 'default',
      label: device.label || `Salida de audio ${index + 1}`,
    }))
}

/** Envía la salida de un AudioContext a una tarjeta concreta. */
export async function routeAudioContext(ctx: AudioContext, deviceId: string): Promise<void> {
  const target = ctx as AudioContext & { setSinkId?: (sinkId: string) => Promise<void> }
  if (typeof target.setSinkId !== 'function') {
    throw new Error('Este equipo no permite elegir la tarjeta de salida (Chromium sin soporte setSinkId).')
  }
  await target.setSinkId(deviceId || 'default')
}

/** Mensaje entendible para los errores habituales de setSinkId. */
export function describeAudioOutputError(error: unknown): string {
  const text = String(error)
  if (/NotFoundError/i.test(text)) return 'La tarjeta ya no está conectada. Elige otra salida o reconéctala.'
  if (/NotAllowedError/i.test(text)) return 'Windows no autorizó el cambio de salida. Revisa la configuración de privacidad de audio.'
  if (/NotSupportedError/i.test(text)) return 'Esa tarjeta no admite reproducción desde la aplicación.'
  if (/InvalidStateError/i.test(text)) return 'El motor de audio se reinició. Vuelve a intentarlo.'
  return text.replace(/^Error:\s*/, '')
}
