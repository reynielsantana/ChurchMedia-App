import { Component, type ReactNode } from 'react'

interface Props {
  children: ReactNode
}

interface State {
  failed: boolean
}

/**
 * Barrera de errores de la cabina: si un render falla en pleno culto, en vez
 * de pantalla en blanco se muestra una recuperación sobria con botón de
 * recargar, y el error queda registrado en el log de la app.
 */
export class ErrorBoundary extends Component<Props, State> {
  state: State = { failed: false }

  static getDerivedStateFromError(): State {
    return { failed: true }
  }

  componentDidCatch(error: Error): void {
    try {
      void window.electronAPI?.logError({
        source: 'renderer:ErrorBoundary',
        message: error.message,
        stack: error.stack,
      })
    } catch {
      // El registro nunca debe romper la recuperación.
    }
  }

  render(): ReactNode {
    if (!this.state.failed) return this.props.children
    return (
      <div className="flex h-screen flex-col items-center justify-center gap-3 bg-cab-950 px-6 text-center">
        <div className="text-base font-bold text-slate-100">ChurchMedia encontró un problema</div>
        <p className="max-w-md text-[13px] leading-relaxed text-slate-400">
          La cabina se detuvo por un error inesperado. Tus canciones y el servicio están guardados.
          Recarga la cabina para seguir; la proyección no se cierra.
        </p>
        <button
          type="button"
          onClick={() => window.location.reload()}
          className="mt-1 min-h-9 rounded-lg bg-accent-500 px-4 text-[13px] font-semibold text-white hover:bg-accent-600"
        >
          Recargar la cabina
        </button>
      </div>
    )
  }
}
