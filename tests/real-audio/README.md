# Prueba con audio real (Detectar letras / Seguir lectura)

Reproduce la medición del 2026-12-22 que encontró el fallo de sincronía:
los offsets normales de whisper.cpp reparten las palabras desde el inicio de
cada ventana de 30 s ignorando intros y silencios; los tiempos DTW
(`-dtw small -nfa -ojf`, `t_dtw` en centisegundos) sí son reales.

## Cómo repetirla

1. Descarga el binario oficial de whisper.cpp (release b5454) y el modelo
   `ggml-small.bin` de Hugging Face (ggerganov/whisper.cpp), igual que hace
   la app en `src/main/whisper.ts`.
2. Genera voz en español con tiempos conocidos (p. ej. Piper,
   voz es_ES-davefx-medium): una línea por archivo, ensambla con intro de
   6 s, huecos de 1,2 s y una base musical mezclada encima. Guarda los
   inicios reales de cada línea como verdad.
3. Transcribe la mezcla de dos formas y compara contra la verdad con
   `alignLyrics` de `src/shared/align.ts`:
   - Antes: `whisper-cli -m ggml-small.bin -f mezcla.wav -l es -ml 1 -sow -sns -oj --prompt "<letra>"`
   - Ahora: `whisper-cli -m ggml-small.bin -f mezcla.wav -l es -sns -ojf -dtw small -nfa -tp 0 -nf --prompt "<letra>"`
     y agrupa los tokens en palabras usando `t_dtw * 10` ms.

## Resultados medidos (2026-12-22, voz sintética sobre música, intro 6 s)

| Pipeline | Error medio por línea | Líneas colocadas |
| --- | --- | --- |
| Antes (-ml 1, con prompt) | 3,19 s | 7/8 (una repetida por alucinación) |
| Antes (-ml 1, sin prompt) | 2,87 s | 7/8 |
| DTW (sin prompt) | 0,44 s | 7/8 |
| DTW + prompt + corrección de sesgo −350 ms + estimación entre anclas | 0,21 s | 8/8 |

El sesgo DTW medido fue +0,35…+0,64 s por línea; `alignLyrics` adelanta
350 ms. La línea que whisper se salta entre dos anclas se estima repartiendo
el hueco por palabras.

## Seguir lectura

Misma voz leyendo Génesis 1:1-4, clara y con eco/ruido simulados.
Archivo completo: transcripción casi perfecta en ambos casos con el modelo
small (no hace falta medium). El fallo estaba en las ventanas: 4 s sin
solape y sin prompt cortaban las frases; ahora ventana ~8 s con solape de
4 s, prompt con los versículos vecinos y cancelación de eco activada.
