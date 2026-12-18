import { useEffect, useState } from 'react'
import { pushRecent, RECENT_MAX } from './claude'

const KEY = 'termo.claudeBar.recentCommands'
const EVENT = 'termo:claude-recent-commands'

function read(): string[] {
  try {
    const v: unknown = JSON.parse(localStorage.getItem(KEY) ?? '[]')
    return Array.isArray(v) ? v.filter((c): c is string => typeof c === 'string').slice(0, RECENT_MAX) : []
  } catch {
    return []
  }
}

/**
 * Comandos usados pelo menu Comandos da barra do Claude, o mais recente primeiro. Valem para todas as abas e
 * ficam guardados no navegador do app; sem acesso a ele, a lista começa vazia.
 */
export function useRecentCommands(): [string[], (command: string) => void] {
  const [recent, setRecent] = useState(read)
  useEffect(() => {
    const sync = () => setRecent(read())
    window.addEventListener(EVENT, sync)
    window.addEventListener('storage', sync)
    return () => {
      window.removeEventListener(EVENT, sync)
      window.removeEventListener('storage', sync)
    }
  }, [])
  const add = (command: string) => {
    const next = pushRecent(read(), command)
    setRecent(next)
    try {
      localStorage.setItem(KEY, JSON.stringify(next))
    } catch {}
    window.dispatchEvent(new Event(EVENT))
  }
  return [recent, add]
}
