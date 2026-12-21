import { useEffect } from 'react'
import { useLiveState } from './hooks/useLiveState'
import { OutputStage } from './components/OutputStage'

export function OutputApp() {
  const screenId = new URLSearchParams(window.location.search).get('screen') ?? undefined
  const { live } = useLiveState(screenId)

  useEffect(() => {
    document.body.style.overflow = 'hidden'
    document.body.style.background = 'transparent'
    document.documentElement.style.background = 'transparent'
    document.title = 'ChurchMedia — Salida en vivo'
  }, [])

  return <OutputStage state={live} />
}
