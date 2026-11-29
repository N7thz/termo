import { useEffect, useState } from 'react'

const KEY = 'termo.claudeBar.collapsed'
const EVENT = 'termo:claude-bar-collapsed'

function read(): boolean {
  try {
    return localStorage.getItem(KEY) === '1'
  } catch {
    return false
  }
}

/**
 * Barra do Claude recolhida ou aberta. Vale para todas as abas (recolher numa recolhe nas outras) e fica
 * guardada no navegador do app; sem acesso a ele, começa aberta.
 */
export function useBarCollapsed(): [boolean, (next: boolean) => void] {
  const [collapsed, setCollapsed] = useState(read)
  useEffect(() => {
    const sync = () => setCollapsed(read())
    window.addEventListener(EVENT, sync)
    window.addEventListener('storage', sync)
    return () => {
      window.removeEventListener(EVENT, sync)
      window.removeEventListener('storage', sync)
    }
  }, [])
  const set = (next: boolean) => {
    setCollapsed(next)
    try {
      localStorage.setItem(KEY, next ? '1' : '0')
    } catch {}
    window.dispatchEvent(new Event(EVENT))
  }
  return [collapsed, set]
}
