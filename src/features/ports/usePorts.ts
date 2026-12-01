import { useCallback, useEffect, useRef, useState } from 'react'
import { ipc } from '../../lib/ipc'
import type { PortInfo } from './ports'

const EVERY_MS = 3000

/** Portas em escuta, relidas a cada 3 s só enquanto `active` e com a janela visível. */
export function usePorts(active: boolean) {
  const [ports, setPorts] = useState<PortInfo[] | null>(null)
  const [error, setError] = useState<string | null>(null)
  const alive = useRef(true)

  const refresh = useCallback(
    () =>
      ipc.portList().then(
        (list) => {
          if (!alive.current) return
          setPorts(list)
          setError(null)
        },
        (err) => alive.current && setError(String(err)),
      ),
    [],
  )

  useEffect(() => {
    alive.current = true
    return () => {
      alive.current = false
    }
  }, [])

  useEffect(() => {
    if (!active) return
    void refresh()
    const timer = window.setInterval(() => {
      if (!document.hidden) void refresh()
    }, EVERY_MS)
    return () => window.clearInterval(timer)
  }, [active, refresh])

  return { ports, error, refresh }
}
