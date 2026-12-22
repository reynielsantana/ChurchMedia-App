// Pruebas sintéticas de la alineación (Detectar letras + Seguir lectura).
// Ejecutar: node --experimental-strip-types tests/align.test.mjs
import assert from 'node:assert'
import { alignLyrics, matchPassage, normalizeWord } from '../src/shared/align.ts'

assert.equal(normalizeWord('¡Gloria!'), 'gloria')
assert.equal(normalizeWord('Señor'), 'señor')

// --- Detectar letras: transcripción simulada con errores de canto ---
const lines = [
  'Gloria a Dios en las alturas',
  'y en la tierra paz',
  'Gloria a Dios en las alturas',
  'te adoramos Señor',
  'línea que no se cantó jamás',
]
// Cada línea cantada dura ~4 s; la 3ª es repetición del coro (8-12 s).
const sung = [
  ['gloria', 'a', 'dios', 'en', 'las', 'alturas'], // 0s, con error: "alturas" bien
  ['y', 'en', 'la', 'tierra', 'pas'], // 4s, error paz->pas
  ['gloria', 'a', 'dios', 'en', 'las', 'alturas'], // 8s coro repetido
  ['te', 'adoramos', 'senor'], // 12s, sin ñ
]
const heard = []
sung.forEach((words, lineIdx) => {
  words.forEach((text, i) => {
    const startMs = lineIdx * 4000 + i * 500
    heard.push({ text, startMs, endMs: startMs + 450 })
  })
})
// Ruido: palabra inventada entre líneas.
heard.splice(6, 0, { text: 'eh', startMs: 3600, endMs: 3800 })

const aligned = alignLyrics(lines, heard)
assert.ok(Math.abs(aligned[0].startMs - 0) <= 600, `línea 1: ${aligned[0].startMs}`)
assert.ok(Math.abs(aligned[1].startMs - 4000) <= 600, `línea 2: ${aligned[1].startMs}`)
assert.ok(Math.abs(aligned[2].startMs - 8000) <= 600, `coro repetido: ${aligned[2].startMs}`)
assert.ok(Math.abs(aligned[3].startMs - 12000) <= 600, `línea 4: ${aligned[3].startMs}`)
assert.equal(aligned[4].startMs, null, 'línea no cantada queda sin tiempo')

// --- Seguir lectura: pasaje conocido, transcripción con errores ---
const verses = [
  'En el principio creó Dios los cielos y la tierra',
  'Y la tierra estaba desordenada y vacía y las tinieblas estaban sobre la faz del abismo',
  'Y dijo Dios sea la luz y fue la luz',
  'Y vio Dios que la luz era buena y separó Dios la luz de las tinieblas',
]
let match = matchPassage(verses, 'y la tierra estaba desordenada y vacia y las tinieblas', 0)
assert.ok(match && match.verseIndex === 1, `avanza al v2: ${JSON.stringify(match)}`)
match = matchPassage(verses, 'y dijo dios sea la lus y fue la luz', 1)
assert.ok(match && match.verseIndex === 2, `avanza al v3 con error: ${JSON.stringify(match)}`)
// Ruido / predicación que no es el pasaje: no debe avanzar.
match = matchPassage(verses, 'hermanos vamos a orar por las familias de la iglesia', 2)
assert.equal(match, null, 'sin coincidencia clara no avanza')
// Sigue en el mismo versículo: no salta.
match = matchPassage(verses, 'en el principio creo dios los cielos', 0)
assert.ok(match && match.verseIndex === 0, `se queda en v1: ${JSON.stringify(match)}`)


// Línea saltada por whisper entre dos anclas: se estima, no queda sin tiempo.
const skipped = alignLyrics(
  ['gloria a dios en las alturas', 'cantamos aleluya al rey', 'tu nombre es santo siempre'],
  [
    ...['gloria','a','dios','en','las','alturas'].map((text,i)=>({text,startMs:6000+i*300,endMs:6300+i*300})),
    ...['tu','nombre','es','santo','siempre'].map((text,i)=>({text,startMs:14000+i*300,endMs:14300+i*300})),
  ],
)
assert.ok(skipped[1].startMs !== null && skipped[1].estimated, 'línea saltada estimada entre anclas')
assert.ok(skipped[1].startMs > skipped[0].startMs && skipped[1].startMs < skipped[2].startMs, 'estimada en orden')

console.log('align.test.mjs: todas las pruebas pasaron')
