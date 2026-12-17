import type { Terminal } from '@xterm/xterm'
import { useRef, useState } from 'react'
import { ipc } from '../../lib/ipc'
import type { PathSuggestion } from '../../shared/types'
import type { SuggestionsPosition } from '../autocomplete/PathSuggestions'
import { extractQuery } from '../autocomplete/query'
import type { ShellIntegration } from '../autocomplete/shellIntegration'
import { suggestionsPosition } from './geometry'
import type { ShellFamily } from './notes'
import { eraseInput } from './shellInput'

interface AttachOptions {
  term: Terminal
  wrap: HTMLElement
  shell: ShellIntegration
  send: (data: string) => void
  family: () => ShellFamily
  disposed: () => boolean
}

/** Sugestões de pasta: lê a linha digitada depois do prompt e lista `cd` clicáveis. */
export function useSuggestions() {
  const [suggestions, setSuggestions] = useState<PathSuggestion[]>([])
  const [position, setPosition] = useState<SuggestionsPosition>({ left: 0, bottom: 0 })
  const suggestionsRef = useRef(suggestions)
  suggestionsRef.current = suggestions
  const pickRef = useRef<(item: PathSuggestion) => void>(() => {})
  const dismissRef = useRef<() => void>(() => {})

  const attach = ({ term, wrap, shell, send, family, disposed }: AttachOptions) => {
    let refreshTimer: ReturnType<typeof setTimeout> | undefined
    let requestSeq = 0
    /** Linha em que a pessoa apertou Esc: não mostra de novo até ela digitar outra coisa. */
    let dismissedInput: string | null = null

    const hide = () => {
      requestSeq++
      setSuggestions([])
    }

    const computePosition = (): SuggestionsPosition => {
      const screen = term.element?.querySelector('.xterm-screen')
      if (!screen) return { left: 0, bottom: 0 }
      return suggestionsPosition(screen.getBoundingClientRect(), wrap.getBoundingClientRect(), {
        cols: term.cols,
        rows: term.rows,
        cursorY: term.buffer.active.cursorY,
        inputColumn: shell.inputColumn,
      })
    }

    const refresh = () => {
      clearTimeout(refreshTimer)
      refreshTimer = setTimeout(async () => {
        const input = shell.readInput()
        const query = extractQuery(input)
        const dir = shell.cwd
        if (query == null || !dir || input === dismissedInput) return hide()
        dismissedInput = null
        const seq = ++requestSeq
        const items = await ipc.suggestPaths(dir, query, family()).catch(() => [])
        if (disposed() || seq !== requestSeq) return
        setPosition(computePosition())
        setSuggestions(items)
      }, 60)
    }

    /** Apaga o que foi digitado e executa o `cd` escolhido. */
    pickRef.current = (item) => {
      const typed = shell.readInput() ?? ''
      send(`${eraseInput(typed)}${item.command}\r`)
      shell.commandSubmitted()
      hide()
      term.focus()
    }

    /** Esc: fecha a lista e não reabre até a linha digitada mudar. */
    dismissRef.current = () => {
      dismissedInput = shell.readInput()
      hide()
      term.focus()
    }

    return { hide, refresh, dispose: () => clearTimeout(refreshTimer) }
  }

  return { suggestions, position, suggestionsRef, pickRef, dismissRef, attach }
}
