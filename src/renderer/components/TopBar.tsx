import { useEffect, useRef, useState } from 'react'
import { AudioLines, BookOpen, Copy, Download, FilePlus, FolderOpen, Image, Layers, ListMusic, Maximize2, Menu, Monitor, MonitorPlay, Music2, QrCode, Search, Settings2, Smartphone, Trash2, Type, Upload, WifiOff } from 'lucide-react'
import { QRCodeSVG } from 'qrcode.react'
import type { LiveState, RemoteInfo } from '../../shared/types'
import { useApp } from '../context/AppContext'
import { Btn, cx } from './ui'
import { ToolsModal } from './ToolsModal'
import { useAppVersion } from '../useAppVersion'

interface Props {
  status: string
  onStatus: (message: string) => void
  live: LiveState
  updateLive: (patch: Partial<LiveState>) => void
  activeWorkspace: 'service' | 'bible' | 'songs' | 'media' | 'backgrounds' | 'titles' | 'multitrack' | 'screens'
  onWorkspaceChange: (ws: 'service' | 'bible' | 'songs' | 'media' | 'backgrounds' | 'titles' | 'multitrack' | 'screens') => void
  onNext: () => void
}

interface DisplayInfo {
  index: number
  id: number
  label: string
  primary: boolean
  width: number
  height: number
}

const MENU_DROPDOWN = 'absolute right-0 top-full z-50 mt-1 min-w-[196px] rounded-lg border border-cab-600 bg-cab-800 py-1 shadow-2xl'
const MENU_ITEM = 'flex w-full items-center gap-2 px-3 py-1.5 text-left text-[11px] text-slate-300 hover:bg-accent-600/25 hover:text-white'
const MENU_LABEL = 'px-3 py-1 text-[11px] font-bold uppercase tracking-wider text-slate-400'

export function TopBar({ status, onStatus, live, updateLive, activeWorkspace, onWorkspaceChange, onNext }: Props) {
  const { data, setData } = useApp()
  const appVersion = useAppVersion()
  const [displays, setDisplays] = useState<DisplayInfo[] | null>(null)
  const [globalSearch, setGlobalSearch] = useState('')
  const [displaysOpen, setDisplaysOpen] = useState(false)
  const [remoteInfo, setRemoteInfo] = useState<RemoteInfo | null>(null)
  const [remoteOpen, setRemoteOpen] = useState(false)
  const [remoteBusy, setRemoteBusy] = useState(false)
  const [remoteMessage, setRemoteMessage] = useState('')

  const boothBase = remoteInfo?.running && remoteInfo.ips[0] ? `http://${remoteInfo.ips[0]}:${remoteInfo.port}` : ''
  const [toolsOpen, setToolsOpen] = useState(false)
  const [menuOpen, setMenuOpen] = useState(false)
  const displaysRef = useRef<HTMLDivElement | null>(null)
  const menuRef = useRef<HTMLDivElement | null>(null)

  useEffect(() => {
    if (!window.electronAPI) return
    let alive = true
    window.electronAPI.displayList().then((list) => {
      if (alive) setDisplays(list)
    })
    window.electronAPI.remoteInfo().then((info) => {
      if (alive) {
        setRemoteInfo(info)
        if (info.error) setRemoteMessage(`Error del servidor: ${info.error}`)
      }
    }).catch(() => { /* servidor opcional */ })
    return () => { alive = false }
  }, [])

  useEffect(() => {
    if (!displaysOpen) return
    const onClick = (event: MouseEvent) => {
      if (displaysRef.current && !displaysRef.current.contains(event.target as Node)) setDisplaysOpen(false)
    }
    window.addEventListener('mousedown', onClick)
    return () => window.removeEventListener('mousedown', onClick)
  }, [displaysOpen])

  useEffect(() => {
    if (!menuOpen) return
    const onClick = (event: MouseEvent) => {
      if (menuRef.current && !menuRef.current.contains(event.target as Node)) setMenuOpen(false)
    }
    window.addEventListener('mousedown', onClick)
    return () => window.removeEventListener('mousedown', onClick)
  }, [menuOpen])

  const exportPackage = async () => {
    if (!window.electronAPI) { onStatus('Exportación no disponible en el navegador'); return }
    try {
      await window.electronAPI.exportPackage()
      onStatus('Paquete exportado correctamente')
    } catch (e) {
      onStatus(`Error al exportar: ${String(e)}`)
    }
  }

  const importPackage = async () => {
    if (!window.electronAPI) { onStatus('Importación no disponible en el navegador'); return }
    try {
      const imported = await window.electronAPI.importPackage()
      if (imported) {
        setData(imported)
        onStatus('Paquete importado correctamente')
      }
    } catch (e) {
      onStatus(`Error al importar: ${String(e)}`)
    }
  }

  const openRemote = async () => {
    if (!window.electronAPI) return
    try {
      setRemoteInfo(await window.electronAPI.remoteInfo())
    } catch {
      setRemoteInfo(null)
    }
    setRemoteMessage('')
    setRemoteOpen(true)
  }

  const toggleRemote = async () => {
    if (!window.electronAPI || !remoteInfo || remoteBusy) return
    setRemoteBusy(true)
    try {
      const next = await window.electronAPI.remoteSetEnabled(!remoteInfo.enabled)
      setRemoteInfo(next)
      if (next.error) setRemoteMessage(`Error del servidor: ${next.error}`)
      else setRemoteMessage(next.enabled ? 'Control remoto encendido.' : 'Control remoto apagado.')
    } catch {
      setRemoteMessage('No se pudo cambiar el estado del servidor.')
    } finally {
      setRemoteBusy(false)
    }
  }

  const copyRemoteUrl = async () => {
    if (!remoteInfo?.url) return
    try {
      await navigator.clipboard.writeText(remoteInfo.url)
      setRemoteMessage('Enlace copiado.')
    } catch {
      setRemoteMessage('Selecciona el enlace y cópialo manualmente.')
    }
  }

  const workspaces: Array<{
    id: 'service' | 'bible' | 'songs' | 'media' | 'backgrounds' | 'titles' | 'multitrack' | 'screens'
    label: string
    icon: typeof Layers
  }> = [
    { id: 'service', label: 'Show / Run of Show', icon: ListMusic },
    { id: 'bible', label: 'Biblia', icon: BookOpen },
    { id: 'songs', label: 'Canciones', icon: Music2 },
    { id: 'media', label: 'Medios', icon: FolderOpen },
    { id: 'backgrounds', label: 'Fondos', icon: Image },
    { id: 'titles', label: 'Títulos', icon: Type },
    { id: 'multitrack', label: 'Multitrack', icon: AudioLines },
    { id: 'screens', label: 'Pantallas', icon: MonitorPlay },
  ]

  return (
    <>
    <header className="flex h-11 shrink-0 items-center justify-between gap-2 border-b border-cab-700 bg-cab-950 px-2 sm:px-3">
      {/* Menús y nombre del proyecto */}
      <div className="flex min-w-0 items-center gap-2 sm:gap-3">
        <div className="flex items-center gap-1.5">
          <img src="/logo.jpg" alt="ChurchMedia" className="h-6 w-6 rounded object-cover" />
          {appVersion && (
            <span className="shrink-0 text-[11px] font-semibold text-slate-400" title={`ChurchMedia ${appVersion}`}>
              v{appVersion}
            </span>
          )}
          <input
            className="w-24 rounded bg-transparent px-1 py-0.5 text-xs font-bold text-slate-100 outline-none hover:bg-cab-800 focus:bg-cab-800 focus:ring-1 focus:ring-accent-500 sm:w-44"
            value={data.serviceTitle}
            onChange={(e) => setData((d) => ({ ...d, serviceTitle: e.target.value }))}
            title="Nombre del servicio o presentación"
          />
        </div>
      </div>

      {/* Pestañas de Workspace estilo ProPresenter (centro) */}
      <div className="flex h-full min-w-0 items-center gap-0.5 overflow-x-auto px-1 sm:gap-1 sm:px-2">
        {workspaces.map((ws) => {
          const Icon = ws.icon
          return (
            <button
              key={ws.id}
              type="button"
              onClick={() => onWorkspaceChange(ws.id)}
              title={ws.label}
              aria-label={ws.label}
              aria-current={activeWorkspace === ws.id ? 'page' : undefined}
              className={cx(
                'flex h-full shrink-0 items-center gap-1.5 border-b-2 px-2 text-[11px] font-semibold transition-colors sm:px-2.5 sm:text-xs',
                activeWorkspace === ws.id
                  ? 'border-accent-500 text-accent-400 bg-cab-900/60'
                  : 'border-transparent text-slate-400 hover:text-slate-200',
              )}
            >
              <Icon size={15} className="shrink-0" />
              <span className="hidden min-[1800px]:inline">{ws.label}</span>
            </button>
          )
        })}
      </div>

      {/* Acciones derechas y estado */}
      <div className="flex shrink-0 items-center gap-1.5 sm:gap-2">
        <div className="relative hidden min-[1500px]:block">
          <Search size={12} className="absolute left-2.5 top-2.5 text-slate-400" />
          <input
            className="w-40 rounded-full bg-cab-900 py-1 pl-7 pr-3 text-xs text-slate-200 outline-none ring-1 ring-cab-700 placeholder:text-slate-400 focus:ring-accent-500"
            placeholder="Búsqueda global…"
            value={globalSearch}
            onChange={(e) => setGlobalSearch(e.target.value)}
          />
        </div>

        <span className="hidden items-center gap-1 rounded bg-emerald-950 px-2 py-1 text-[11px] text-emerald-400 border border-emerald-800 min-[1280px]:flex">
          <WifiOff size={11} /> 100% Offline
        </span>

        <div className="relative" ref={menuRef}>
          <Btn
            className="h-7 w-8 p-0"
            title="Menú: archivo, edición y salida"
            aria-haspopup="menu"
            aria-expanded={menuOpen}
            onClick={() => setMenuOpen((open) => !open)}
          >
            <Menu size={14} />
          </Btn>
          {menuOpen && (
            <div className={MENU_DROPDOWN} role="menu">
              <div className={MENU_LABEL}>Archivo</div>
              <button
                className={MENU_ITEM}
                type="button"
                role="menuitem"
                onClick={() => { setMenuOpen(false); setData((d) => ({ ...d, service: [], serviceTitle: 'Nuevo show' })) }}
              >
                <FilePlus size={12} className="shrink-0 text-slate-400" /> Nuevo show
              </button>
              {window.electronAPI && (
                <>
                  <button className={MENU_ITEM} type="button" role="menuitem" onClick={() => { setMenuOpen(false); void importPackage() }}>
                    <Upload size={12} className="shrink-0 text-slate-400" /> Importar paquete…
                  </button>
                  <button className={MENU_ITEM} type="button" role="menuitem" onClick={() => { setMenuOpen(false); void exportPackage() }}>
                    <Download size={12} className="shrink-0 text-slate-400" /> Exportar paquete…
                  </button>
                </>
              )}

              <div className="my-1 border-t border-cab-700" />
              <div className={MENU_LABEL}>Edición</div>
              <button
                className={MENU_ITEM}
                type="button"
                role="menuitem"
                onClick={() => { setMenuOpen(false); updateLive({ blackout: false, textVisible: true }) }}
              >
                <Trash2 size={12} className="shrink-0 text-slate-400" /> Limpiar todo
              </button>

              {window.electronAPI && (
                <>
                  <div className="my-1 border-t border-cab-700" />
                  <div className={MENU_LABEL}>Salida</div>
                  <button className={MENU_ITEM} type="button" role="menuitem" onClick={() => { setMenuOpen(false); void window.electronAPI!.showOutput() }}>
                    <Monitor size={12} className="shrink-0 text-slate-400" /> Mostrar salida
                  </button>
                  <button className={MENU_ITEM} type="button" role="menuitem" onClick={() => { setMenuOpen(false); void window.electronAPI!.stageShow() }}>
                    <MonitorPlay size={12} className="shrink-0 text-slate-400" /> Monitor de escenario
                  </button>
                  <button className={MENU_ITEM} type="button" role="menuitem" onClick={() => { setMenuOpen(false); void window.electronAPI!.fullscreen(true) }}>
                    <Maximize2 size={12} className="shrink-0 text-slate-400" /> Pantalla completa
                  </button>
                </>
              )}
            </div>
          )}
        </div>

        <Btn className="h-7 w-8 p-0" title="Siguiente" onClick={onNext}><Layers size={13} /></Btn>
        <Btn className="h-7 px-2" title="Cuenta regresiva, OBS/vMix y apariencia" onClick={() => setToolsOpen(true)}>
          <Settings2 size={13} />
          <span className="hidden min-[1400px]:inline">Herramientas</span>
        </Btn>
        {window.electronAPI && (
          <button
            type="button"
            onClick={() => void openRemote()}
            className={cx(
              'flex h-7 items-center gap-1 rounded px-2 text-[11px] font-semibold ring-1 transition-colors',
              remoteInfo?.enabled && remoteInfo.running
                ? 'bg-emerald-950 text-emerald-300 ring-emerald-800 hover:text-emerald-200'
                : 'bg-cab-900 text-slate-400 ring-cab-700 hover:text-slate-200',
            )}
            aria-label="Control remoto y código QR" title="Control remoto y código QR"
          >
            <QrCode size={12} /> <span className="hidden min-[1400px]:inline">QR</span>
          </button>
        )}
        {window.electronAPI && (
          <div className="relative" ref={displaysRef}>
            <button
              type="button"
              onClick={() => setDisplaysOpen((open) => !open)}
              className="flex items-center gap-1.5 rounded bg-cab-900 px-2.5 py-1 text-[11px] font-semibold text-slate-400 ring-1 ring-cab-700 transition-colors hover:text-slate-200 hover:ring-accent-500"
              aria-label="Pantallas conectadas" title="Pantallas conectadas"
            >
              <Monitor size={12} />
              <span className="min-[1400px]:hidden">{displays ? displays.length : '…'}</span>
              <span className="hidden min-[1400px]:inline">{displays ? `${displays.length} disp.` : '… disp.'}</span>
            </button>
            {displaysOpen && displays && (
              <div className="absolute right-0 top-full z-40 mt-1 w-64 rounded border border-cab-600 bg-cab-800 py-1 shadow-2xl">
                <div className="px-3 py-1.5 text-[11px] font-bold uppercase tracking-wider text-slate-400">Pantallas detectadas</div>
                {displays.map((d) => (
                  <div key={d.id} className="flex items-center justify-between px-3 py-1.5">
                    <span className="text-[11px] text-slate-200">{d.label}</span>
                    <span className="text-[11px] text-slate-400">
                      {Math.round(d.width)}×{Math.round(d.height)} {d.primary ? '· Principal' : ''}
                    </span>
                  </div>
                ))}
                <div className="mt-1 border-t border-cab-700 px-3 py-1.5">
                  <button
                    type="button"
                    className="text-[11px] font-semibold text-accent-400 hover:text-accent-300"
                    onClick={() => {
                      setDisplaysOpen(false)
                      onWorkspaceChange('screens')
                    }}
                  >
                    Gestionar pantallas…
                  </button>
                </div>
              </div>
            )}
          </div>
        )}
      </div>
    </header>

    {remoteOpen && (
      <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/80 p-3">
        <div className="w-full max-w-md overflow-hidden rounded-xl border border-cab-600 bg-cab-900 shadow-2xl">
          <div className="flex items-center gap-2 border-b border-cab-700 bg-cab-950 px-4 py-3">
            <QrCode size={16} className="text-accent-400" />
            <span className="text-sm font-bold text-white">Control remoto</span>
            <Btn className="ml-auto h-8 px-2" onClick={() => setRemoteOpen(false)}>Cerrar</Btn>
          </div>

          <div className="space-y-4 p-4">
            <div className="flex items-center justify-between rounded-xl border border-cab-700 bg-cab-950 px-3 py-3">
              <div>
                <div className="text-[12px] font-bold text-slate-100">Servidor web</div>
                <div className="text-[11px] text-slate-400">
                  {remoteInfo?.running ? `Activo en puerto ${remoteInfo.port}` : 'Apagado'}
                </div>
              </div>
              <button
                type="button"
                onClick={() => void toggleRemote()}
                disabled={remoteBusy}
                className={cx(
                  'relative h-7 w-12 rounded-full transition-colors disabled:opacity-50',
                  remoteInfo?.enabled ? 'bg-accent-500' : 'bg-cab-700',
                )}
                aria-label={remoteInfo?.enabled ? 'Apagar control remoto' : 'Encender control remoto'} title={remoteInfo?.enabled ? 'Apagar control remoto' : 'Encender control remoto'}
              >
                <span className={cx('absolute top-1 h-5 w-5 rounded-full bg-white transition-all', remoteInfo?.enabled ? 'left-6' : 'left-1')} />
              </button>
            </div>

            {remoteInfo?.enabled && remoteInfo.url ? (
              <>
                <div className="flex justify-center rounded-xl bg-white p-4">
                  <QRCodeSVG value={remoteInfo.url} size={196} level="M" includeMargin={false} />
                </div>
                <div className="text-center">
                  <div className="flex items-center justify-center gap-1 text-[11px] font-bold text-slate-300">
                    <Smartphone size={13} /> Escanea desde tu celular
                  </div>
                  <div className="mt-1 text-[11px] text-slate-400">El celular debe estar en la misma Wi‑Fi.</div>
                  <div className="mt-1 text-[12px] text-slate-300">
                    PIN de control: <span className="font-bold tracking-widest text-slate-100">{remoteInfo.pin}</span>
                  </div>
                  <div className="mt-0.5 text-[11px] text-slate-400">El QR ya lo incluye; solo se teclea si escribes la dirección a mano.</div>
                </div>
                <div className="flex gap-2">
                  <input
                    readOnly
                    value={remoteInfo.url}
                    onFocus={(e) => e.target.select()}
                    className="min-w-0 flex-1 rounded-lg bg-cab-950 px-2 py-2 text-[11px] text-accent-300 outline-none ring-1 ring-cab-700"
                  />
                  <Btn className="h-9 px-3" onClick={() => void copyRemoteUrl()}><Copy size={13} /> Copiar</Btn>
                </div>
                {remoteInfo.ips.length > 1 && (
                  <div className="text-[11px] text-slate-400">
                    Otras IPs detectadas: {remoteInfo.ips.slice(1).join(', ')}
                  </div>
                )}
              </>
            ) : (
              <div className="rounded-xl border border-dashed border-cab-700 bg-cab-950 px-3 py-6 text-center text-[11px] text-slate-400">
                {remoteInfo?.enabled
                  ? 'No se detectó una IP de red. Conecta la PC a Wi‑Fi o Ethernet.'
                  : 'Enciende el servidor para mostrar el código QR.'}
              </div>
            )}

            {remoteMessage && <div className="text-center text-[11px] text-accent-400">{remoteMessage}</div>}

            <div className="border-t border-cab-700 pt-3">
              <div className="mb-1 text-[12px] font-bold text-slate-100">Multitrack por red (escenario → cabina)</div>
              <div className="mb-2 text-[11px] leading-relaxed text-slate-400">
                La laptop del escenario reproduce el audio multitrack y envía <b>solo la sincronización de letras</b> a esta
                computadora para que las proyecte. No se transmite audio.
              </div>
              <div className="mb-2 flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => setData((d) => ({ ...d, settings: { ...d.settings, multitrackReceive: !d.settings.multitrackReceive } }))}
                  className={cx(
                    'relative h-7 w-12 shrink-0 rounded-full transition-colors',
                    data.settings.multitrackReceive ? 'bg-accent-500' : 'bg-cab-700',
                  )}
                  title="Aceptar sincronización de multitrack desde el escenario"
                >
                  <span className={cx('absolute top-1 h-5 w-5 rounded-full bg-white transition-all', data.settings.multitrackReceive ? 'left-6' : 'left-1')} />
                </button>
                <span className="text-[11px] text-slate-300">{data.settings.multitrackReceive ? 'Recibiendo' : 'No recibiendo'}</span>
              </div>
              {remoteInfo?.running ? (
                <div className="mb-2 flex items-center gap-2">
                  <input
                    readOnly
                    value={boothBase}
                    className="min-w-0 flex-1 rounded-lg bg-cab-950 px-2 py-2 text-[11px] text-accent-300 outline-none ring-1 ring-cab-700"
                  />
                  <Btn
                    className="h-9 px-2"
                    onClick={async () => {
                      try {
                        await navigator.clipboard.writeText(boothBase)
                        setRemoteMessage('URL de la cabina copiada.')
                      } catch {
                        setRemoteMessage('Selecciona la URL y cópiala manualmente.')
                      }
                    }}
                  >
                    <Copy size={13} /> Copiar
                  </Btn>
                </div>
              ) : (
                <div className="mb-2 rounded-lg border border-dashed border-cab-700 bg-cab-950 px-2 py-2 text-[11px] text-slate-400">
                  Enciende el servidor web para habilitar la recepción de multitrack.
                </div>
              )}
              <div className="flex items-center gap-2">
                <input
                  value={data.settings.multitrackToken ?? ''}
                  onChange={(e) => setData((d) => ({ ...d, settings: { ...d.settings, multitrackToken: e.target.value } }))}
                  placeholder="Token opcional"
                  className="min-w-0 flex-1 rounded-lg bg-cab-950 px-2 py-2 text-[11px] text-slate-200 outline-none ring-1 ring-cab-700 focus:ring-accent-500"
                />
                <Btn
                  className="h-9 shrink-0 px-2"
                  onClick={() =>
                    setData((d) => ({
                      ...d,
                      settings: { ...d.settings, multitrackToken: `mt-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 8)}` },
                    }))
                  }
                >
                  Generar
                </Btn>
              </div>
              <p className="mt-2 text-[11px] leading-relaxed text-slate-400">
                En la laptop del escenario: Multitrack → Enlace con la cabina → URL de la cabina → Probar conexión.
                La línea activa se envía automáticamente; el audio no sale por red.
              </p>
            </div>
          </div>
        </div>
      </div>
    )}

    <ToolsModal open={toolsOpen} onClose={() => setToolsOpen(false)} live={live} updateLive={updateLive} />
    </>
  )
}
