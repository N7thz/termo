import { useEffect, useMemo, useRef, useState } from 'react'
import { ipc } from '../../lib/ipc'
import type { Tab } from '../tabs/tabs'
import { type PeerSession, sessionEntriesOf } from './sessionEntries'
import { FOCUS_TAB_EVENT, setSessionDirectory } from './sessionLinks'

/** Links de sessão: "aba 6", o id curto e o nome de recado levam à aba (terminal, painel, termo focus). */
export function useSessionDirectory(
  claudeSessions: ReadonlyMap<number, string>,
  tabs: Tab[],
  focusTab: (key: number) => void,
) {
  /** Sessões vivas do Claude Code (de ~/.claude/sessions), para ligar nome de recado e id à aba. */
  const [peers, setPeers] = useState<PeerSession[]>([])
  useEffect(() => {
    let alive = true
    const load = () => {
      if (document.hidden) return
      ipc
        .sessionNames()
        .then((list) =>
          setPeers((cur) => {
            const next = list.map((x) => ({ sessionId: x.sessionId, name: x.name }))
            return alive && JSON.stringify(cur) !== JSON.stringify(next) ? next : cur
          }),
        )
        .catch(() => {})
    }
    load()
    const timer = window.setInterval(load, 10_000)
    return () => {
      alive = false
      window.clearInterval(timer)
    }
  }, [])
  const entries = useMemo(() => sessionEntriesOf(peers, claudeSessions), [peers, claudeSessions])
  const entriesRef = useRef(entries)
  entriesRef.current = entries
  useEffect(() => {
    setSessionDirectory({ entries, openTabs: new Set(tabs.map((t) => t.key)) })
  }, [entries, tabs])
  const focusRef = useRef(focusTab)
  focusRef.current = focusTab
  useEffect(() => {
    const onFocus = (e: Event) => {
      const key = (e as CustomEvent<{ key?: unknown }>).detail?.key
      if (typeof key === 'number') focusRef.current(key)
    }
    window.addEventListener(FOCUS_TAB_EVENT, onFocus)
    return () => window.removeEventListener(FOCUS_TAB_EVENT, onFocus)
  }, [])

  return entriesRef
}
