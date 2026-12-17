import type { Terminal } from '@xterm/xterm'
import { type MutableRefObject, useRef, useState } from 'react'
import type { ShellIntegration } from '../autocomplete/shellIntegration'
import type { LoggedCommand } from '../history-search/history'
import type { InputEditorApi } from '../input/InputEditor'
import { asTypedLines, eraseInput } from './shellInput'

interface AttachOptions {
  term: Terminal
  shell: ShellIntegration
  send: (data: string) => void
  /** Fecha a lista de sugestões. */
  hide: () => void
}

/**
 * O que escreve na linha do shell sem passar pelo teclado do xterm: a caixa de entrada, a linha de contexto,
 * o histórico (Ctrl+R) e os workflows.
 */
export function useShellInput(showEditorRef: MutableRefObject<boolean>) {
  const inputRef = useRef<HTMLTextAreaElement>(null)
  const editorApi = useRef<InputEditorApi | null>(null)
  const historyRef = useRef<string[]>([])
  const commandLog = useRef<LoggedCommand[]>([])
  /** Busca no histórico (Ctrl+R): aberta com a busca inicial, ou null. */
  const [historySearch, setHistorySearch] = useState<{ query: string } | null>(null)
  /** O Ctrl+R pode abrir a busca agora: shell no prompt, fora do buffer alternativo (vim, less). */
  const historyReadyRef = useRef(false)
  const submitRef = useRef<(text: string) => void>(() => {})
  const clearRef = useRef<() => void>(() => {})
  const runRef = useRef<(command: string) => void>(() => {})
  /** Põe o comando na linha do shell (ou na caixa do editor), rodando ou não. */
  const putCommandRef = useRef<(command: string, run: boolean) => void>(() => {})
  const openHistoryRef = useRef<() => void>(() => {})

  const attach = ({ term, shell, send, hide }: AttachOptions) => {
    // Editor de entrada: manda a caixa para o pty pelo mesmo caminho do teclado do xterm.
    submitRef.current = (text) => {
      send(asTypedLines(text))
      shell.commandSubmitted()
      hide()
      term.focus()
    }
    clearRef.current = () => send('\x0c')
    // Comando vindo da linha de contexto (trocar o Node): apaga o que estiver digitado no prompt e executa.
    runRef.current = (command) => {
      const typed = shell.readInput() ?? ''
      send(`${eraseInput(typed)}${command}\r`)
      shell.commandSubmitted()
      hide()
      if (showEditorRef.current) inputRef.current?.focus()
      else term.focus()
    }
    // Histórico e workflows: põe o comando na linha sem rodar (apagando o que estava digitado) ou roda.
    putCommandRef.current = (command, run) => {
      if (showEditorRef.current && editorApi.current) {
        if (run) submitRef.current(command)
        else {
          editorApi.current.set(command)
          inputRef.current?.focus()
        }
        return
      }
      const clear = eraseInput(shell.readInput() ?? '')
      if (!command.includes('\n')) {
        send(`${clear}${command}${run ? '\r' : ''}`)
        if (run) {
          shell.commandSubmitted()
          hide()
        }
      } else {
        // Várias linhas: como colagem, para o shell não rodar cada linha ao receber o Enter.
        send(clear)
        term.paste(command)
        if (run) {
          window.setTimeout(() => {
            send('\r')
            shell.commandSubmitted()
            hide()
          }, 120)
        }
      }
      term.focus()
    }
    openHistoryRef.current = () => {
      if (!historyReadyRef.current) return
      hide()
      setHistorySearch({ query: showEditorRef.current ? (editorApi.current?.get() ?? '') : (shell.readInput() ?? '') })
    }
  }

  return {
    inputRef,
    editorApi,
    historyRef,
    commandLog,
    historySearch,
    setHistorySearch,
    historyReadyRef,
    submitRef,
    clearRef,
    runRef,
    putCommandRef,
    openHistoryRef,
    attach,
  }
}
