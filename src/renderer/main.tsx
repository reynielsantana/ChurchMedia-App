import React from 'react'
import { createRoot } from 'react-dom/client'
import { AppProvider, useApp } from './context/AppContext'
import { ControlApp } from './ControlApp'
import { MobileControlApp } from './MobileControlApp'
import { OverlayApp } from './OverlayApp'
import { StageApp } from './StageApp'
import { OutputApp } from './OutputApp'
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
          {isRemote ? <MobileControlApp /> : <ControlApp />}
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
