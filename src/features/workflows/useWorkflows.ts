import { type Dispatch, type MutableRefObject, type SetStateAction, useEffect, useState } from 'react'
import type { Settings, Workflow } from '../../shared/types'
import { SAVE_WORKFLOW_EVENT } from '../blocks/commandBlocks'
import type { TerminalActions } from '../context-menu/types'

interface Options {
  setSettings: Dispatch<SetStateAction<Settings>>
  updateSettings: (patch: Partial<Settings>) => void
  active: number | null
  actionsRef: MutableRefObject<Map<number, TerminalActions>>
}

/** Workflows: comandos salvos com {{parâmetros}} (paleta, Ctrl+Shift+R e "salvar como workflow" dos blocos). */
export function useWorkflows({ setSettings, updateSettings, active, actionsRef }: Options) {
  const [dialog, setDialog] = useState<{ open: boolean; initial: Workflow | null }>({ open: false, initial: null })
  const [manager, setManager] = useState<{ open: boolean; draft: string | null }>({ open: false, draft: null })
  /** Põe o comando na linha do shell da aba ativa (`run`: também executa). */
  const send = (command: string, run: boolean) => {
    if (active != null) actionsRef.current.get(active)?.command?.(command, run)
  }
  const save = (workflows: Workflow[]) => {
    // Na hora na tela (vários cliques seguidos partem da lista nova); o Rust valida e devolve a versão final.
    setSettings((s) => ({ ...s, workflows }))
    updateSettings({ workflows })
  }
  useEffect(() => {
    const onSave = (e: Event) => {
      const command = (e as CustomEvent<{ command?: unknown }>).detail?.command
      if (typeof command === 'string' && command.trim()) setManager({ open: true, draft: command })
    }
    window.addEventListener(SAVE_WORKFLOW_EVENT, onSave)
    return () => window.removeEventListener(SAVE_WORKFLOW_EVENT, onSave)
  }, [])
  const open = (initial: Workflow | null = null) => setDialog({ open: true, initial })

  return { dialog, setDialog, manager, setManager, send, save, open }
}
