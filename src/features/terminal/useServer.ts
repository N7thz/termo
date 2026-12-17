import type { Terminal } from '@xterm/xterm'
import { type MutableRefObject, useRef, useState } from 'react'
import { ipc } from '../../lib/ipc'
import type { ServerAction, ServerInfo } from '../server/server'
import { ServerWatch } from '../server/serverWatch'

interface Options {
  ptyId: number | null
  sendRef: MutableRefObject<(data: string) => void>
  termRef: MutableRefObject<Terminal | null>
}

interface AttachOptions {
  term: Terminal
  onServer: (info: ServerInfo | null) => void
  onRestart: (command: string) => void
  cwd: () => string | null
}

/** Servidor na aba: comando de servidor rodando, endereço, erros e reinício. */
export function useServer({ ptyId, sendRef, termRef }: Options) {
  /** Servidor rodando na aba: troca a linha de contexto pela barra do servidor. */
  const [server, setServer] = useState<ServerInfo | null>(null)
  const serverRef = useRef<ServerWatch | null>(null)
  const actionRef = useRef<(action: ServerAction) => void>(() => undefined)

  /** Ações do servidor: da barra no terminal e, pelo `onActions`, do cartão da lateral e do painel de servidores. */
  const action = (action: ServerAction) => {
    const watch = serverRef.current
    if (!watch) return
    if (action === 'error' || action === 'warning') {
      watch.jumpTo(action)
      return
    }
    if (action === 'restart') {
      // Só manda Ctrl+C se o servidor ainda roda; já saído (inclusive "porta ocupada"), o shell está no prompt.
      const running = watch.isRunning
      watch.restart()
      if (running) sendRef.current('\x03')
    } else if (action === 'stop') {
      watch.noteInterrupt()
      sendRef.current('\x03')
    } else if (ptyId != null) {
      // Encerra o que o shell abriu (o servidor e os filhos dele); o shell e a aba continuam.
      void ipc.killChildren(ptyId).catch(() => sendRef.current('\x03'))
    } else sendRef.current('\x03')
    termRef.current?.focus()
  }
  actionRef.current = action

  const attach = ({ term, onServer, onRestart, cwd }: AttachOptions) => {
    const watch = new ServerWatch(term, {
      onChange: (info) => {
        setServer(info)
        onServer(info)
      },
      onRestart,
      cwd,
    })
    serverRef.current = watch
    return {
      watch,
      dispose: () => {
        watch.dispose()
        serverRef.current = null
        onServer(null)
      },
    }
  }

  return { server, action, actionRef, attach }
}
