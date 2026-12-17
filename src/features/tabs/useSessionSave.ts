import { useEffect, useRef } from 'react'
import { ipc } from '../../lib/ipc'
import type { SessionKind, Settings } from '../../shared/types'
import { outputIdFor, type SessionSnapshot, snapshot, type TabsState } from './tabs'

interface Options {
  state: TabsState
  cwdOf: (key: number) => string | null | undefined
  settings: Settings
  ready: boolean
  isMain: boolean
}

/** Salva abas, grupos e divisões (com a pasta atual de cada aba) logo depois de cada mudança. */
export function useSessionSave({ state, cwdOf, settings, ready, isMain }: Options) {
  /** Id da saída guardada de cada aba nova (as restauradas já trazem o seu em `tab.outputId`). */
  const outputIds = useRef(new Map<number, string>())
  // Com "reabrir com o texto", cada aba de shell da janela principal guarda o fim da saída num id próprio.
  const keepOutput = isMain && settings.restoreSession && settings.restoreOutput
  const outputIdOf = (tab: { key: number; kind: SessionKind; outputId?: string }) =>
    keepOutput && tab.kind === 'shell' ? outputIdFor(outputIds.current, tab) : undefined
  const session = ready ? JSON.stringify(snapshot(state, (t) => cwdOf(t.key) ?? t.cwd, outputIdOf)) : ''
  // No máximo um salvamento a cada 400 ms, sempre com a foto mais nova. Não é um debounce: mudanças
  // seguidas (um título que muda sem parar) não adiam o salvamento para sempre.
  const pendingSession = useRef('')
  const saveTimer = useRef<number | undefined>(undefined)
  // Sem abas a janela continua aberta, na tela vazia com "Nova aba" e "Claude Code". A sessão vazia
  // também é salva, então a próxima abertura não reabre o que foi fechado de propósito.
  useEffect(() => {
    if (!session || !settings.restoreSession || !isMain) return
    pendingSession.current = session
    if (saveTimer.current !== undefined) return
    saveTimer.current = window.setTimeout(() => {
      saveTimer.current = undefined
      const snap = JSON.parse(pendingSession.current) as SessionSnapshot
      ipc
        .saveSession(snap)
        // O texto das abas fechadas (ou de todas, com a opção desligada) sai do disco.
        .then(() => ipc.pruneScrollback(snap.tabs.flatMap((t) => (t.output ? [t.output] : []))))
        .catch((err) => console.error('[termo] falha ao salvar a sessão', err))
    }, 400)
  }, [session, settings.restoreSession, isMain])

  return { keepOutput, outputIdOf }
}
