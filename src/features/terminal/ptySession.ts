import type { FitAddon } from '@xterm/addon-fit'
import type { Terminal } from '@xterm/xterm'
import { ipc } from '../../lib/ipc'
import type { SessionKind, TabLaunch } from '../../shared/types'
import type { AgentState } from '../agent-status/agentState'
import type { TerminalHighlights } from '../highlights/terminalHighlights'
import type { attachScrollback } from '../scrollback/scrollback'
import { dim, warn } from './theme'

/** A sessão do pty vista pelas partes do terminal. */
export interface Pty {
  id: number | null
  /** O processo encerrou (ou nem abriu). */
  exited: boolean
  /** O terminal foi desmontado. */
  disposed: boolean
  send: (data: string) => void
}

export function createPty(): Pty {
  const pty: Pty = {
    id: null,
    exited: false,
    disposed: false,
    send: (data) => {
      // Falha só entre o fim do processo e o aviso de saída: o texto não tem para onde ir.
      if (pty.id != null) void ipc.write(pty.id, data).catch(() => undefined)
    },
  }
  return pty
}

interface Options {
  pty: Pty
  term: Terminal
  fit: FitAddon
  highlights: TerminalHighlights
  /** Texto guardado da aba, quando ela guarda a saída. */
  scroll: ReturnType<typeof attachScrollback> | null
  restoreOutput: boolean | undefined
  fontSize: number
  session: { kind: SessionKind; cwd?: string; shell?: string; launch?: TabLaunch }
  /** Primeira saída do processo: o esqueleto do prompt pode sair. */
  onStarted: () => void
  onAgent: (state: AgentState) => void
  /** O processo encerrou; devolve `true` se a aba já foi fechada. */
  onExit: () => boolean
  onOpened: (result: { id: number; kind: SessionKind; shell: string }) => void
  /** Não abriu. */
  onFail: () => void
}

/** Abre o processo do terminal e liga a saída dele ao xterm, com a confirmação (vazão) e o tamanho. */
export async function startSession(o: Options) {
  const { pty, term, fit } = o
  // Espera a fonte para medir as células certo antes de abrir o processo.
  await document.fonts.load(`${o.fontSize}px 'JetBrains Mono'`).catch(() => undefined)
  if (pty.disposed) return
  fit.fit()
  // Texto da última vez (sessão restaurada), antes do shell novo.
  if (o.restoreOutput) {
    await o.scroll?.restore()
    // Depois do texto restaurado (e do separador, escrito em seguida): ele não conta erros nem dispara gatilhos.
    term.write('', () => o.highlights.skipExisting())
  }
  if (pty.disposed) return
  // Tamanho pedido ao abrir: se o terminal mudar enquanto o shell abre (o resize só vai ao backend
  // depois que a sessão existe), o tamanho certo é mandado em seguida.
  const opened = { cols: term.cols, rows: term.rows }
  // Bytes desenhados antes de a sessão ter id: confirmados de uma vez quando ela tiver.
  let earlyAck = 0
  let firstOutput = true
  try {
    const { kind, cwd, shell, launch } = o.session
    const res = await ipc.createSession({ kind, ...opened, cwd, shell, launch }, (ev) => {
      if (ev.kind !== 'agent' && firstOutput) {
        firstOutput = false
        o.onStarted()
      }
      if (ev.kind === 'data') {
        // Confirma só depois de desenhar: é o que segura o backend quando a saída é enorme.
        const bytes = ev.data.length
        term.write(ev.data, () => {
          if (pty.id != null) void ipc.ack(pty.id, bytes).catch(() => undefined)
          else earlyAck += bytes
        })
      } else if (ev.kind === 'agent') {
        o.onAgent(ev.state)
      } else {
        pty.exited = true
        if (o.onExit()) return
        const code = ev.code == null ? '' : ` (código ${ev.code})`
        term.write(`\r\n${dim(`[processo encerrado${code}: pressione qualquer tecla para fechar a aba]`)}\r\n`)
      }
    })
    if (pty.disposed) return void ipc.kill(res.id).catch(() => undefined)
    pty.id = res.id
    if (earlyAck > 0) void ipc.ack(res.id, earlyAck).catch(() => undefined)
    if (term.cols !== opened.cols || term.rows !== opened.rows) {
      void ipc.resize(res.id, term.cols, term.rows).catch(() => undefined)
    }
    for (const w of res.warnings) term.write(warn(w))
    o.onOpened(res)
    term.focus()
  } catch (err) {
    pty.exited = true
    o.onFail()
    term.write(`\x1b[31m✖ Não foi possível abrir o terminal: ${String(err)}\x1b[0m\r\n`)
    term.write(dim('[pressione qualquer tecla para fechar a aba]'))
  }
}
