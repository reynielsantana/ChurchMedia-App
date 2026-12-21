# ChurchMedia - Multitrack Console DAW Integration

## Overview
ChurchMedia is an Electron + React + TypeScript + Vite + Tailwind application (100% offline) for church projections. The **Multitrack** module synchronizes lyrics with another computer over the network (stage laptop → cabin PC), sending only lyric information (never audio).

## Key Features

### Multitrack Module
- **Mixing console**: Master fader + `AnalyserNode` (master + per-stem meters via `getLevelFor`), mute/solo/pan/gain per stem
- **Shows**: `MultitrackShow { id, name, projectIds, autoAdvance, endPauseSec }`; at song end → configurable pause or advance to next project
- **Red synchronization**: Stage laptop sends cues (`POST /multitrack/cue` + `GET /multitrack/status`) to cabin web server; cabin applies slide to `LiveState` (`setLive`); token in `settings.multitrackToken`; active with `settings.multitrackReceive`
- **Letters sync**: Assisted (snap to onsets), not automatic AI
- **Stems**: 6 tracks with color coding, gain faders, meters, mute/solo/pan

### Multi-screen Output
- **Pantallas workspace**: manage extra output windows, assign each one to a monitor, and open/close it independently
- **Modes per screen**: *En vivo* mirrors the program; *Fijo* pins a snapshot; *Negro* blanks the screen; *Logo* shows the idle logo
- **Share bar**: send what's live, the next slide, the current background, or switch every selected screen to logo/black/live at once
- **Content picker** ("Compartir contenido en pantallas"): tabs for *Al aire*, *Show*, *Canciones*, *Biblia*, *Fondos*, *Títulos* and *Texto libre*, with multi-target checkboxes in the footer
- **Per-screen options**: show/hide text, countdown timer and logo independently; duplicate, rename, identify (shows the screen name for 4 s) and open/close
- **Persistence**: screens and their pinned content live in `cps-screens.json` (device-specific) and reopen on startup
- **Monitor safety**: new screens avoid the monitor used by the main program and already-assigned monitors; the main display is marked in the workspace

### Title Designer (canvas)
- **Free canvas**: each text line and the church logo can be dragged anywhere on the 16:9 poster; positions are stored as percentages (`x`, `y`, `width`), so the design scales to any screen
- **Direct editing**: double-click a text to type on the canvas; `Enter` or `Esc` finishes, arrow keys nudge the selection (hold `Shift` for bigger steps)
- **Resize handle**: drag the right handle to change the text box width; the text keeps its alignment inside the box
- **Snapping guides**: the selection snaps to the horizontal center and the top/bottom safe margins while dragging
- **Alignment tools**: 3×3 grid to align the selection (or the whole poster), *Columna* to distribute every line vertically, *Centrar todo* to center all boxes
- **Layers**: reorder lines up/down; every line keeps its own font, size, color, spacing, bold/italic/uppercase
- **Logo**: optional logo with its own position and size, also draggable and resizable on the canvas
- **Legacy designs**: flow-layout designs keep working and can be converted with *Convertir en lienzo libre*, preserving their current position
- **Live output**: the same renderer (`TitleDesignView`) is used by the program output and by the screens module, so the canvas matches what the audience sees

### Lyrics Import (automatic)
- **Smart paste**: pasting into the song editor reformats the text and splits it into ordered sections, detecting title and artist lines, `[Coro]`/`Verso 2`/`Bridge`/`Estribillo` headers (Spanish and English, with or without brackets), inline headers (`Coro: la la la`) and repeated choruses
- **Clean-up**: drops page noise (*Compartir*, *Powered by*, URLs, cookie/ads text), chord lines (`G  D  Em  C`), tablature and `(x2)` marks; blank lines that separate stanzas become section boundaries
- **LRC support**: `[ti:...]`/`[ar:...]` metadata becomes the song title/artist, timestamps are removed and long gaps start a new stanza
- **Files**: import `.txt`, `.lrc` and `.md` by dropping them anywhere in the Songs workspace or with *Archivos*; title/artist are taken from `Artista - Título.txt` when the text doesn't include them
- **Web capture**: the in-app lyrics browser has a *Capturar* button that extracts the lyrics from the open page (letras.com, Genius, Musixmatch, Vagalume and a generic fallback) and fills the import dialog
- **Preview before saving**: the import dialog shows the detected sections, line count, discarded lines and editable title/artist; it can replace the current song's lyrics instead of creating a new one
- **Shared parser**: `src/shared/lyrics.ts` is used by the desktop editor and by the mobile remote, so both import lyrics the same way

### Console DAW Style (integrated)
Within the Multitrack workspace, there's a **DAW mode** (Reaper-style) accessible via a button in the transport bar:
- **Transport**: Play / Pausa / Stop / Record / Loop, large time display (`1.4.00 / 0:02.250`), state `[Playing]` / `[Stopped]`, BPM editable, time sig `4 / 4`, meter with LEDs
- **Arrangement**: Track list with M/S/arm buttons, timeline ruler with ticks (`1.1.00`, `2.1.00`...), colored clips, green playhead (click on ruler = seek)
- **FX strip**: `ReaEQ`, `ReaComp`, `Kontakt 7`, `Delay`, `Reverb`, `Chorus`
- **Mixer**: Master (vertical fader, LED, dB) + channel rack with vertical faders, LEDs, arm buttons, color-coded labels

### Multitrack Performance & Layout
- Transport position and meters live in an external store (`useSyncExternalStore`): only the time readout, playhead and individual meters re-render at 20 Hz, not the whole arrangement/mixer
- `ChannelMeter`, `TrackVu`, `MasterMeter` and `MasterVu` subscribe on their own; channel strips and the master strip no longer re-render on every tick
- Waveforms are computed in slices (`computePeaksAsync`) that yield to the UI, so loading many stems does not freeze the window
- The engine reuses one `Uint8Array` per analyser (`levelBuffers`) and resolves stems with a `Map` in `applyMix`
- Layout uses `min-w-0` + `overflow-hidden` on the control main area, Multitrack root, arrangement row, dock and side panel; the lyrics/show panel is `w-[400px] max-w-[55%]` so it shrinks instead of pushing content off-screen
- Mixer and timeline keep their own scroll containers; the control window opens at `min(1520, screen work area)` with a 1024 px minimum width
- Verified with 12 stems at 1366×768 and 1120×768: `scrollWidth === clientWidth`, no overflowing elements and playback keeps advancing

### Multitrack Audio Output
- The transport bar has a speaker button that opens the **audio output card** selector (modal, so it never pushes the mixer layout)
- Devices come from `navigator.mediaDevices.enumerateDevices()` filtered by `kind === 'audiooutput'`; labels are read directly because Electron grants media access
- The chosen card is applied with `AudioContext.setSinkId()` (`src/renderer/multitrack/audioOutput.ts`); the engine re-applies it every time stems are loaded
- Selection is stored in `settings.multitrackOutputDeviceId` + `multitrackOutputDeviceLabel`, restored on restart, and re-applied after a reload
- If the saved card is disconnected, ChurchMedia falls back to the Windows default, shows an amber warning and keeps waiting for `devicechange` to re-apply it when reconnected
- **ASIO4ALL**: it is an ASIO driver, not a Windows (WASAPI) endpoint, so Chromium cannot list or play through it directly. ChurchMedia detects its installation, explains this in the selector and offers a button to open the ASIO4ALL control panel; the operator should pick the **same physical card** that ASIO4ALL manages
- Verified with `cm-mt-audio.cjs`: 4 outputs enumerated with readable labels, ASIO4ALL detected, `Speakers (2- Realtek(R) Audio)` applied and persisted, applied again after reload, 0 layout overflows at 1366×768 and 1120×768 → **RESULTADO: OK**

### Animated Lyrics
- **Presets**: Sin animación, Suave, Impacto, Cinemático, Alegre and Máquina de escribir; the operator can then fine-tune every value
- **Slide transition** (`lyricsTransition`): `none`, `fade`, `slide-up`, `slide-left`, `zoom`, `blur`, `wipe`, `flip`
- **Line entrance** (`lyricsLineEffect`): `none`, `rise`, `drop`, `blur`, `scale`, `typewriter` (stepped clip reveal), `words` (word-by-word)
- **Continuous motion** (`lyricsMotion`): `none`, `breathe`, `float`, `glow`
- **Timing** (`lyricsTransitionMs`, `lyricsStaggerMs`): slide duration 200–1500 ms and 0–300 ms between lines
- The **Tools → Letras animadas** tab includes six presets, a live 16:9 sample and a **Probar** button to replay it
- Settings are stored in `Settings`, travel through `LiveState` and are applied by the shared `AnimatedLyricLines` component in the output window, operator preview, stage monitor, screen previews and the OBS/vMix overlay
- Non-text slides keep the original `cps-slide-in` animation, so images, videos and lyrics do not interfere with each other
- Respects the operating system's *reduce motion* setting: text appears without animation when enabled
- The whole feature is pure CSS (keyframes + inline delays), so it remains 100% offline and works in the packaged app

### Content Themes (Bible · Lyrics · Background)
- Each content type has its own theme: **Bible**, **Lyrics** and **Background** (titles, media and free text)
- A theme stores its **background**, **font family**, **base size** (cqw) and **text contrast** (shadow / outline / box)
- Configured in **Tools → Temas**; every theme shows a live preview of its values next to its own background selector
- Resolution order when projecting: **slide/song override → content theme → global fallback**, so a background chosen for a specific song or passage always wins
- Themes are stored in `Settings.themes` (`ThemeSet`), travel through `LiveState` and are resolved by `resolveSlideStyle()` in `src/shared/themes.ts`; legacy profiles are completed with sensible defaults on load

### Bible Defaults & Last Reading
- The bundled default translation is **RVR1960** (full text, 31,104 verses); the manifest marks it with `"default": true` and `loadBundledBible()` prefers it
- The last reading (`translationId`, `bookId`, `chapter`, `verse`) is saved in `Settings.bibleLast` on every navigation/projection
- Reopening the Bible tab or restarting the app restores the exact last passage instead of always starting at Genesis 1:1
- The passage footer keeps an optional per-passage background selector; leaving it on **Sin fondo (global)** lets the Bible theme's background apply

### Responsive Navigation
- The workspace bar uses **Lucide icons only**, with accessible `title`/`aria-label` tooltips; full labels appear from 1800 px up, so the bar never crowds the toolbar
- The native Electron menu bar (File/Edit/View/Window/Help) was removed; its actions now live in the **icon menu** of the top bar: Nuevo show, Importar/Exportar paquete, Limpiar todo, Mostrar salida, Monitor de escenario and Pantalla completa
- Secondary controls collapse progressively: global search from 1500 px, offline badge and tools/QR labels from 1400 px, display counter keeps only its icon on narrow windows
- Workspace toolbars wrap their action groups instead of clipping: the Bible header, song editor header and title toolbar keep every button reachable, hiding only the secondary labels below 1400–1500 px
- Widths from **1024×600** to **1920×1080** were verified with no horizontal document, header or workspace-bar overflow; the workspace bar keeps all 8 icons visible
- A dedicated clipping audit ran every workspace (Show, Bible, Songs, Media, Backgrounds, Titles, Multitrack, Screens) plus the Tools modal at **1024×600**, **900×600** and **760×600**, reporting 0 horizontally clipped buttons, selects or inputs
- The audience/preview panel collapses below `md`; the Bible, Songs, Titles, Media and Tools panels keep their own internal scrolling and `min-w-0` layouts

### Network Setup
1. **Cabin**: *Tools → Multitrack by network* → enable *Receive*, copy cabin URL (`http://<IP>:8080`) and generate token if desired
2. **Stage**: Multitrack tab → *Connect to cabin* → enable *Sync lyrics with cabin* → paste URL → *Test connection* → play
3. **Per-line sync**: Auto-advance or manual Space bar press sends the cue to the cabin, which projects the corresponding slide. If the song doesn't exist on the cabin, it uses the sent slide as fallback

### Controls
- **Transport**: Play, Pause, Stop, Record, Loop, BPM, Time Signature
- **Track strips**: Mute (M), Solo (S), Arm, vertical fader (.vfader), LED meter
- **Master**: Vertical fader, LED meter, -6.0 dB display
- **Shows management**: Create, remove, add/remove projects, reorder, end pause

### Build & Distribution
- `npm run build` → Vite production build
- `npm run dist:win` → generates `release\ChurchMedia-Setup-0.1.0.exe` (~100 MB)
- Typecheck: `npx tsc -p tsconfig.json --noEmit` and `npx tsc -p tsconfig.main.json --noEmit` both pass

### Test Results
- E2E test `cm-mt-full.cjs`: **RESULTADO: OK** (full cycle: tab → play → autoadvance → sync → pause → clear → mark → finish)
- `cm-mt-net.cjs`: multitrack network sync verified
- `cm-packaged-probe3.cjs`: Multitrack UI present in packaged app
- `cm-screens-test.cjs`: create screen → output window → pin text → verify output → live mirror → close
- `cm-screens-persist.cjs`: screen config and pinned content restored after restart
- `cm-title-canvas.cjs`: create canvas design → drag (+5.08% / +9.04%) → resize width → inline edit → center → project → verify output text/position → arrow nudge → convert legacy design
- `cm-lyrics-test.cjs`: web paste with chords/noise/headers → 4 ordered sections, title/artist, LRC metadata, repeated chorus, inline headers, serialization round-trip → **RESULTADO: OK**
- `cm-lyrics-capture.cjs`: lyrics extraction from letras.com, Genius, Vagalume, generic article fallback and empty page → **RESULTADO: OK**
- `cm-lyrics-import.cjs`: import dialog (paste 4 sections + title/artist), song created and saved, drop two files (.txt + .lrc) → **RESULTADO: OK**
- `cm-mt-many.cjs`: 12 stems at 1366×768 and 1120×768 → `scrollWidth === clientWidth`, 0 overflowing elements, lyrics/show panel stays inside the window (400 px / 318 px) and 3 s of playback produced 0 long tasks (~8.8 % main-thread time) → **RESULTADO: OK**
- `cm-mt-audio.cjs`: audio outputs enumerated, ASIO4ALL detected, `Speakers (2- Realtek(R) Audio)` applied through `AudioContext.setSinkId`, persisted, re-applied after reload, no layout overflow with the selector modal open → **RESULTADO: OK**
- `cm-lyrics-anim.cjs`: 6 presets, live sample, typewriter `steps()`, word-by-word spans, Cinemático (`blur` + `blur` + `breathe`) persisted and propagated, applied to the real output window, "Sin animación" clears all classes and shows the text, no overflow at 1366×768 / 1120×768 → **RESULTADO: OK**
- `cm-packaged-lyrics.cjs`: same flow in the packaged `release\win-unpacked\ChurchMedia.exe` (16:9 sample, preset persisted, animation applied to the real output window, no overflow) → **RESULTADO: OK**
- `cm-themes-bible.cjs`: RV1960 by default (31,104 verses), last reading persisted (Juan 3:16) and restored after leaving/returning to the Bible tab, icon-only navigation (8 sections), native File/Edit/View menu replaced by the icon menu (7 actions), independent lyrics/bible themes persisted and propagated, lyrics theme size applied to the real output (`6.2cqw`), Bible theme background (`bg-galaxy`) applied to the projected verse and drawn in the output window, song-editor and Bible headers keep every action visible at 1366 px and 1024 px, no document/header/workspace-bar overflow at 1920×1080 / 1600×900 / 1536×864 / 1366×768 / 1280×720 / 1120×768 / 1024×600 → **RESULTADO: OK**
- `cm-clip-audit.cjs`: all 8 workspaces plus the Tools modal audited for horizontally clipped buttons, selects and inputs at 1024×600 / 900×600 / 760×600 → **0 recortes, RESULTADO: OK**
- `cm-media-cjs`: nueva biblioteca de medios: los archivos importados se almacenan en lista organizable con checkboxes; el usuario selecciona cuáles proyectar y pulsa "Añadir al servicio"; auditado 0 recortes en 1024/900/760 px → **RESULTADO: OK**

## Technical Details

### Types (src/shared/types.ts)
- `MultitrackCue`, `MultitrackLink`, `MultitrackProject.key?`, `MultitrackShow`
- `Settings.multitrackReceive`, `Settings.multitrackToken`, `Settings.multitrackOutputDeviceId`, `Settings.multitrackOutputDeviceLabel`, `Slide`, `AsioInfo`
- `Settings.lyricsTransition`, `Settings.lyricsLineEffect`, `Settings.lyricsMotion`, `Settings.lyricsTransitionMs`, `Settings.lyricsStaggerMs`; also mirrored in `LiveState`
- `ContentTheme`, `ThemeSet`, `ThemeKey`, `Settings.themes`, `Settings.bibleLast` (`BibleLastReading`), `LiveState.themes`; resolution helpers in `src/shared/themes.ts` (`resolveThemes`, `resolveBibleLast`, `resolveSlideStyle`, `themeBackgroundId`)
- Animation presets and shared renderer: `src/renderer/components/LyricsAnimation.tsx` (`AnimatedLyricLines`, `LYRICS_PRESETS`)

### Server (src/main/server.ts)
- `GET /multitrack/status`, `POST /multitrack/cue` (X-Multitrack-Token)
- Helper `cueToSlide`, `startServer`

### IPC (src/main/ipc.ts)
- Handlers: `multitrack:syncTest`, `multitrack:sendCue`, `normalizeRemoteBase`
- ASIO detection: `asio:info`, `asio:openPanel` (`detectAsio` checks `Program Files\ASIO4ALL v2\asio4all64.dll`)
- Screens: `screens:list`, `screens:save`, `screens:open`, `screens:close`, `screens:move`, `screens:refresh`; main pushes `screens:changed`

### Multi-screen (src/main/windows.ts, src/main/runtime.ts)
- `ScreenConfig { id, name, displayId, mode, pin, enabled }`, `ScreenPin`, `ScreensInfo`
- One `BrowserWindow` per screen (`?window=output&screen=<id>`); `getScreenLive(screenId)` returns the program state or the pinned snapshot
- `applyScreens()` reconciles open windows, monitors and enabled state; `refreshScreens()` repositions after monitor changes

### Lyrics (src/shared/lyrics.ts)
- `parseSongText` returns `{ sections, title, artist, lrc, removed }`; `parseLyrics` keeps the old sections-only API
- `canonicalSectionLabel` / `matchSectionHeader` handle multilingual aliases (`Coro`, `Chorus`, `Estribillo`, `Puente`, `Bridge`, `Pre-Coro`, …) with optional numbers
- `formatPastedLyrics`, `serializeSections`, `metaFromFilename`, `splitTitleArtist`, `isChordLine`
- `src/renderer/lyricsCapture.ts` holds `extractLyricsFromDocument` and the serialized `LYRIC_EXTRACT_SCRIPT` executed inside the `<webview>`

### Engine (src/renderer/multitrack/engine.ts)
- `MultitrackEngine` with `ctx, master, analyser, trackAnalyzers, clickGain, getLevel, getLevelFor, applyMix, setMaster, setClick, setOutputDevice, play/pause/stop/seek`
- `computeOnsets, snapToOnset, computePeaks, computePeaksAsync, dispose`
- `src/renderer/multitrack/audioOutput.ts`: `listAudioOutputs`, `supportsOutputRouting`, `routeAudioContext`, `describeAudioOutputError`

### CSS (.vfader, .led)
Vertical range inputs with WebKit/moz styling and LED indicators for mix levels