import type { IDisposable, IMarker, Terminal } from '@xterm/xterm'
import { decodeCommand } from '../blocks/blocks'
import { applyLine, classifyLine, finishServer, isServerCommand, type ServerInfo, startServer } from './server'

/** Quanto tempo "Parado" fica na barra antes de a linha de contexto voltar. */
export const STOPPED_LINGER_MS = 3000
/** Parando há tanto tempo sem o processo sair: a barra oferece forçar a parada. */
export const STUCK_AFTER_MS = 3000

export interface ServerWatchOptions {
  onChange: (info: ServerInfo | null) => void
  /** Reiniciar: o processo saiu e o shell voltou ao prompt; rode o comando de novo. */
  onRestart: (command: string) => void
  now?: () => number
  /** Pasta do shell quando o comando começa: dá o nome do projeto. */
  cwd?: () => string | null
}

/**
 * Liga o estado do servidor ao terminal: as marcas do shell (OSC 633;E com o comando, 133;C no início e
 * 133;D no fim) dizem quando um comando de servidor começa e termina, e cada linha nova da saída passa por
 * `classifyLine`. As marcas devolvem `false` para os blocos e o histórico também as receberem.
 */
export class ServerWatch implements IDisposable {
  private info: ServerInfo | null = null
  private pending = ''
  /** Linha absoluta (base + cursor) a partir da qual a saída ainda não foi lida. */
  private nextRow = 0
  private stopRequested = false
  private restartCommand: string | null = null
  private errorMarker: IMarker | null = null
  private warningMarker: IMarker | null = null
  private timers = new Set<ReturnType<typeof setTimeout>>()
  private disposables: IDisposable[]
  private now: () => number

  constructor(
    private term: Terminal,
    private opts: ServerWatchOptions,
  ) {
    this.now = opts.now ?? (() => Date.now())
    this.disposables = [
      term.parser.registerOscHandler(633, (data) => {
        if (data.startsWith('E;')) this.pending = decodeCommand(data.slice(2))
        return false
      }),
      term.parser.registerOscHandler(133, (data) => {
        if (data.startsWith('C')) this.started()
        else if (data.startsWith('D')) {
          this.scan()
          const code = Number.parseInt(data.split(';')[1] ?? '', 10)
          this.ended(Number.isFinite(code) ? code : null)
        }
        return false
      }),
      term.onWriteParsed(() => this.scan()),
    ]
  }

  get current() {
    return this.info
  }

  /** O processo do servidor ainda está rodando (o shell não voltou ao prompt). */
  get isRunning() {
    return this.running
  }

  /** Avisa que a pessoa mandou Ctrl+C (pelo teclado ou pelo botão): a saída do processo não é queda. */
  noteInterrupt() {
    // Já saiu (caiu, parou ou a porta estava ocupada): o Ctrl+C foi para o prompt, não para o servidor.
    if (!this.running || !this.info) return
    this.stopRequested = true
    if (this.info.status !== 'restarting' && this.info.status !== 'stopping') {
      this.set({ ...this.info, status: 'stopping', stuck: false })
      this.later(() => {
        if (this.info?.status === 'stopping') this.set({ ...this.info, stuck: true })
      }, STUCK_AFTER_MS)
    }
  }

  /** Reiniciar: para o processo (quem chama manda o Ctrl+C) e roda o mesmo comando no próximo prompt. */
  restart() {
    const info = this.info
    if (!info) return
    this.restartCommand = info.command
    if (!this.running) {
      // Já saiu: o shell está no prompt.
      this.set({ ...startServer(info.command, this.now()), project: info.project, status: 'restarting' })
      this.promptReady()
      return
    }
    this.stopRequested = true
    this.set({ ...info, status: 'restarting', stuck: false })
    // Ignorou o Ctrl+C: a barra oferece forçar a parada, como no Parar.
    this.later(() => {
      if (this.running && this.info?.status === 'restarting') this.set({ ...this.info, stuck: true })
    }, STUCK_AFTER_MS)
  }

  /** Chamado quando o shell volta ao prompt ocioso: roda o reinício pendente. */
  promptReady() {
    const command = this.restartCommand
    if (!command || this.running) return
    this.restartCommand = null
    this.opts.onRestart(command)
  }

  /** Rola até o primeiro erro (ou aviso) desde a última compilação que passou. */
  jumpTo(kind: 'error' | 'warning') {
    const marker = kind === 'error' ? this.errorMarker : this.warningMarker
    if (!marker || marker.isDisposed || marker.line < 0) {
      // "Ver erro" de uma queda sem linha de erro reconhecida: o motivo está no fim da saída.
      if (kind === 'error' && this.info?.status === 'crashed') this.term.scrollToBottom()
      return
    }
    this.term.scrollToLine(Math.max(0, marker.line - 2))
  }

  /** O comando que está rodando é este servidor (entre o 133;C e o 133;D). */
  private running = false

  private started() {
    const command = this.pending.trim()
    this.pending = ''
    const buf = this.term.buffer.active
    this.nextRow = buf.baseY + buf.cursorY
    this.clearMarkers()
    this.stopRequested = false
    if (isServerCommand(command)) {
      this.running = true
      this.set(startServer(command, this.now(), this.opts.cwd?.() ?? null))
    } else {
      this.running = false
      // Outro comando: a barra de "Caiu" ou "Parado" sai, e um reinício pendente perde o sentido.
      this.restartCommand = null
      if (this.info) this.set(null)
    }
  }

  private ended(code: number | null) {
    if (!this.running || !this.info) return
    this.running = false
    const restarting = this.info.status === 'restarting'
    const done = finishServer(this.info, code, this.stopRequested)
    this.stopRequested = false
    if (restarting && this.restartCommand) {
      this.set({ ...startServer(this.info.command, this.now()), project: this.info.project, status: 'restarting' })
      // O prompt (133;A/B) chega logo depois do 133;D; promptReady roda o comando.
      return
    }
    this.set(done)
    if (done.status === 'stopped') {
      this.later(() => {
        if (this.info === done) this.set(null)
      }, STOPPED_LINGER_MS)
    }
  }

  /** Lê as linhas completas novas (até a anterior ao cursor), juntando as quebradas pela largura. */
  private scan() {
    if (!this.running || !this.info) return
    const buf = this.term.buffer.active
    if (buf.type === 'alternate') return
    const cursorRow = buf.baseY + buf.cursorY
    // O scrollback descartou linhas antigas: começa do que ainda existe.
    if (this.nextRow > cursorRow) this.nextRow = cursorRow
    let info = this.info
    let row = this.nextRow
    while (row < cursorRow) {
      const start = row
      let text = buf.getLine(row)?.translateToString(true) ?? ''
      row++
      while (row < cursorRow && buf.getLine(row)?.isWrapped) {
        text += buf.getLine(row)?.translateToString(true) ?? ''
        row++
      }
      const line = classifyLine(text)
      if (line.kind === 'error' && info.errors === 0) this.errorMarker = this.mark(start, this.errorMarker)
      if (line.kind === 'warning' && info.warnings === 0) this.warningMarker = this.mark(start, this.warningMarker)
      if (line.kind === 'ok' && info.errors > 0) {
        this.errorMarker?.dispose()
        this.errorMarker = null
      }
      info = applyLine(info, line, this.now())
    }
    this.nextRow = row
    if (info !== this.info) this.set(info)
  }

  private mark(row: number, old: IMarker | null): IMarker | null {
    old?.dispose()
    const buf = this.term.buffer.active
    return this.term.registerMarker(row - (buf.baseY + buf.cursorY)) ?? null
  }

  private clearMarkers() {
    this.errorMarker?.dispose()
    this.warningMarker?.dispose()
    this.errorMarker = null
    this.warningMarker = null
  }

  private set(info: ServerInfo | null) {
    this.info = info
    this.opts.onChange(info)
  }

  private later(fn: () => void, ms: number) {
    const t = setTimeout(() => {
      this.timers.delete(t)
      fn()
    }, ms)
    this.timers.add(t)
  }

  dispose() {
    for (const d of this.disposables) d.dispose()
    for (const t of this.timers) clearTimeout(t)
    this.timers.clear()
    this.clearMarkers()
  }
}
