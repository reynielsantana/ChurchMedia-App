import React from 'react'
import { createRoot } from 'react-dom/client'
import { AppProvider, useApp } from './context/AppContext'
import { ControlApp } from './ControlApp'
import { MobileControlApp } from './MobileControlApp'
import { OverlayApp } from './OverlayApp'
import { StageApp } from './StageApp'
import { OutputApp } from './OutputApp'
import { ErrorBoundary } from './components/ErrorBoundary'
import './index.css'

const root = document.getElementById('root')!
const params = new URLSearchParams(window.location.search)
const isOutput = params.get('window') === 'output'
const isStage = params.get('window') === 'stage'
const isOverlay = params.get('window') === 'overlay'
const isRemote = !window.electronAPI

createRoot(root).render(
  <React.StrictMode>
    {isOutput ? (
      <OutputApp />
    ) : isOverlay ? (
      <OverlayApp />
    ) : isStage ? (
      <AppProvider>
        <ReadyGate>
          <StageApp />
        </ReadyGate>
      </AppProvider>
    ) : (
      <AppProvider>
        <ReadyGate>
          {isRemote ? (
            <MobileControlApp />
          ) : (
            <ErrorBoundary>
              <ControlApp />
            </ErrorBoundary>
          )}
        </ReadyGate>
      </AppProvider>
    )}
  </React.StrictMode>,
)

function ReadyGate({ children }: { children: React.ReactNode }) {
  const { ready } = useApp()
  if (!ready) {
    return (
      <div className="flex h-screen items-center justify-center bg-cab-950 text-sm text-slate-400">
        Cargando ChurchMedia…
      </div>
    )
  }
  return <>{children}</>
}

// Errores del renderer al log de la app (solo cabina de escritorio).
if (window.electronAPI) {
  window.addEventListener('error', (event) => {
    void window.electronAPI
      .logError({ source: 'renderer:onerror', message: event.message, stack: event.error?.stack })
      .catch(() => undefined)
  })
  window.addEventListener('unhandledrejection', (event) => {
    const reason = event.reason as { message?: string; stack?: string } | undefined
    void window.electronAPI
      .logError({
        source: 'renderer:unhandledrejection',
        message: reason?.message ?? String(event.reason),
        stack: reason?.stack,
      })
      .catch(() => undefined)
  })
}
