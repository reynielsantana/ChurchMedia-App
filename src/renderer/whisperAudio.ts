import { mediaSrc } from './media'

/**
 * Convierte audio a WAV 16 kHz mono PCM16, el formato que espera whisper.cpp.
 * Reutiliza la decodificación Web Audio que ya usa el motor multitrack.
 */

export function encodeWav16k(samples: Float32Array): ArrayBuffer {
  const buffer = new ArrayBuffer(44 + samples.length * 2)
  const view = new DataView(buffer)
  const writeText = (offset: number, text: string) => {
    for (let i = 0; i < text.length; i++) view.setUint8(offset + i, text.charCodeAt(i))
  }
  writeText(0, 'RIFF')
  view.setUint32(4, 36 + samples.length * 2, true)
  writeText(8, 'WAVE')
  writeText(12, 'fmt ')
  view.setUint32(16, 16, true)
  view.setUint16(20, 1, true) // PCM
  view.setUint16(22, 1, true) // mono
  view.setUint32(24, 16000, true)
  view.setUint32(28, 32000, true)
  view.setUint16(32, 2, true)
  view.setUint16(34, 16, true)
  writeText(36, 'data')
  view.setUint32(40, samples.length * 2, true)
  for (let i = 0; i < samples.length; i++) {
    const clamped = Math.max(-1, Math.min(1, samples[i]))
    view.setInt16(44 + i * 2, clamped < 0 ? clamped * 0x8000 : clamped * 0x7fff, true)
  }
  return buffer
}

/** Decodifica un stem (media:/// o URL) y lo deja en WAV 16 kHz mono. */
export async function stemToWav16k(url: string): Promise<ArrayBuffer> {
  const source = mediaSrc(url) ?? url
  const response = await fetch(source)
  if (!response.ok) throw new Error('No se pudo leer la pista de audio elegida.')
  const data = await response.arrayBuffer()
  const ctx = new AudioContext()
  try {
    const decoded = await ctx.decodeAudioData(data)
    const length = Math.ceil(decoded.duration * 16000)
    const offline = new OfflineAudioContext(1, length, 16000)
    const bufferSource = offline.createBufferSource()
    bufferSource.buffer = decoded
    bufferSource.connect(offline.destination)
    bufferSource.start()
    const rendered = await offline.startRendering()
    return encodeWav16k(rendered.getChannelData(0))
  } finally {
    void ctx.close().catch(() => {})
  }
}
