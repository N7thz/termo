import type { IBufferCell, IBufferLine, IDecoration, IDisposable, ILink, IMarker, Terminal } from '@xterm/xterm'
import { copyText } from '../../lib/clipboard'
import { ipc } from '../../lib/ipc'
import { toast } from '../../lib/toast'
import type { HighlightSettings } from '../../shared/types'
import { openLink } from '../browser/links'
import { isPrimaryClick, linkRange, logicalLine, touchesRow } from '../terminal/lineLinks'
import { openViewer } from '../viewer/store'
import {
  type CompiledRule,
  classifyLine,
  compileRules,
  diffLine,
  errorBlock,
  type FrameState,
  findCustom,
  findLinks,
  findTokens,
  findTriggers,
  folderLength,
  type Severity,
  stackFrame,
  type TextMatch,
  type TokenKind,
  type TriggerHit,
  triggerGate,
} from './matchers'
import './highlights.css'

export interface HighlightColors {
  error: string
  warning: string
}

interface Options {
  settings: HighlightSettings
  colors: HighlightColors
  /** Pasta atual da aba (para resolver caminhos relativos). */
  cwd: () => string | null
  /** Linha de erro/aviso nova (para o contador da aba). */
  onSeverity: (severity: Severity) => void
  /** Uma regra com avisar/marcar casou com uma linha nova (já limitado a um por regra a cada 5 s). */
  onTrigger?: (hit: TriggerHit) => void
  /** O mouse parou num caminho de arquivo (card do arquivo) e saiu dele. */
  onFileHover?: (file: TextMatch, event: MouseEvent) => void
  onFileLeave?: () => void
  /** Botão de informações na linha de erro/aviso: o erro com o stack trace logo abaixo. */
  onErrorInfo?: (text: string, severity: Severity) => void
}

/** Quantas linhas para trás olhar depois de uma saída grande (o resto fica sem marca). */
const MAX_SCAN = 2000
/** Intervalo da varredura: com saída contínua ela roda a cada SCAN_MS, sem esperar a saída parar. */
const SCAN_MS = 80

const COPY_ICON =
  '<svg viewBox="0 0 16 16" width="12" height="12" aria-hidden="true"><rect x="5.5" y="5.5" width="8" height="8" rx="1.5" fill="none" stroke="currentColor" stroke-width="1.4"/><path d="M10.5 3.5v-.5a1 1 0 0 0-1-1h-6a1 1 0 0 0-1 1v6a1 1 0 0 0 1 1h.5" fill="none" stroke="currentColor" stroke-width="1.4"/></svg>'

const INFO_ICON =
  '<svg viewBox="0 0 16 16" width="12" height="12" aria-hidden="true"><circle cx="8" cy="8" r="6" fill="none" stroke="currentColor" stroke-width="1.4"/><path d="M8 7.2v4M8 4.8v.1" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round"/></svg>'

const hexAlpha = (hex: string, alpha: number) => {
  const n = Number.parseInt(hex.slice(1), 16)
  return `rgb(${(n >> 16) & 255} ${(n >> 8) & 255} ${n & 255} / ${alpha * 100}%)`
}

/**
 * Destaques na saída do terminal:
 * - links: `arquivo:linha:coluna` (abre no VS Code), `localhost:porta` (abre no navegador),
 *   IPs e hashes do git (copiam);
 * - linhas de erro/aviso: fundo tingido, barra à esquerda, marca na régua da direita e botões para copiar o erro e abrir as informações dele;
 * - níveis de log (INFO, WARN...), datas/horas e UUIDs coloridos;
 * - linhas de diff (+/-) tingidas de verde/vermelho, só dentro de um diff;
 * - stack traces: as linhas de bibliotecas e do runtime em tom discreto, para as do projeto saltarem;
 * - caminhos: a pasta em tom discreto, o nome do arquivo na cor normal;
 * - regras próprias: trechos coloridos.
 *
 * As cores novas vêm da paleta ANSI do tema do terminal (term.options.theme), então seguem o tema. O tom
 * discreto (stack traces, pastas) só cobre o texto que o programa deixou na cor padrão: não apaga cor nenhuma.
 *
 * Só linhas que já passaram (acima do cursor) são marcadas, uma vez cada; o buffer alternativo
 * (vim, less, htop) é ignorado.
 */
export class TerminalHighlights implements IDisposable {
  private opts: Options
  private rules: CompiledRule[]
  /**
   * Até onde já foi varrido. É um marcador (e não um número de linha) porque, com o histórico de rolagem
   * cheio, cada linha nova descarta uma antiga e os índices absolutos param de crescer; o marcador acompanha.
   */
  private scanned: IMarker | undefined
  /** A saída está dentro de um diff (para não tingir "- item" de listas comuns). */
  private inDiff = false
  /** Linha anterior de stack trace (o Python põe o código do frame na linha de baixo). */
  private frame: FrameState | null = null
  /** Célula reaproveitada para ler a cor de cada coluna. */
  private cell: IBufferCell | undefined
  private timer: ReturnType<typeof setTimeout> | undefined
  /** Set: com o histórico cheio cada linha nova descarta decorações, e tirar de um array custaria O(n) cada. */
  private decorations = new Set<IDecoration>()
  private disposables: IDisposable[] = []
  private gate = triggerGate()

  constructor(
    private term: Terminal,
    opts: Options,
  ) {
    this.opts = opts
    this.rules = compileRules(opts.settings.rules)
    this.disposables.push(
      term.registerLinkProvider({ provideLinks: (y, cb) => cb(this.linksAt(y)) }),
      term.onWriteParsed(() => this.schedule()),
    )
  }

  /** Troca configurações/cores; regras novas e marcas valem para a saída daqui em diante. */
  update(opts: Partial<Options>) {
    this.opts = { ...this.opts, ...opts }
    if (opts.settings) this.rules = compileRules(opts.settings.rules)
  }

  private linksAt(y: number): ILink[] | undefined {
    const { settings } = this.opts
    const line = logicalLine(this.term.buffer.active, y)
    if (!line.text) return undefined
    const allowed = (m: TextMatch) =>
      (m.kind === 'file' && settings.fileLinks) ||
      (m.kind === 'hash' && settings.gitHashes) ||
      ((m.kind === 'address' || m.kind === 'ip') && settings.network)
    const links = findLinks(line.text)
      .filter(allowed)
      .map((m) => ({ m, range: linkRange(line, m.start, m.end) }))
      .filter(({ range }) => touchesRow(range, y))
      .map<ILink>(({ m, range }) => ({
        range,
        text: m.text,
        decorations: { underline: true, pointerCursor: true },
        activate: (event: MouseEvent) => isPrimaryClick(event) && this.activate(m, event),
        ...(m.kind === 'file' && {
          hover: (event: MouseEvent) => this.opts.onFileHover?.(m, event),
          leave: () => this.opts.onFileLeave?.(),
        }),
      }))
    return links.length ? links : undefined
  }

  private activate(m: TextMatch, event?: MouseEvent) {
    switch (m.kind) {
      case 'file':
        // Clique: visualizador do Termo. Ctrl+clique: VS Code.
        if (event?.ctrlKey || event?.metaKey) {
          void ipc
            .openInEditor(m.path ?? m.text, m.line, m.column, this.opts.cwd())
            .catch((err) => this.term.write(`\r\n\x1b[33m⚠ ${String(err)}\x1b[0m\r\n`))
        } else openViewer({ path: m.path ?? m.text, line: m.line, column: m.column, cwd: this.opts.cwd() })
        return
      case 'address':
        openLink(`http://${m.text.replace('0.0.0.0', 'localhost')}`, event?.ctrlKey || event?.metaKey)
        return
      case 'hash':
      case 'ip':
        void copyText(m.text)
        return
    }
  }

  /** Limita a frequência sem adiar: saída contínua (build, `tail -f`) é varrida a cada SCAN_MS. */
  private schedule() {
    if (this.timer !== undefined) return
    this.timer = setTimeout(() => {
      this.timer = undefined
      this.scan()
    }, SCAN_MS)
  }

  /**
   * Pula o que já está no buffer (o texto da sessão anterior, restaurado ao reabrir): ele fica sem
   * contador de erros e sem gatilhos, que são para saída nova.
   */
  skipExisting() {
    clearTimeout(this.timer)
    this.timer = undefined
    this.markScanned()
  }

  private markScanned() {
    this.scanned?.dispose()
    this.scanned = this.term.registerMarker(0)
  }

  private scan() {
    const { settings, colors, onSeverity } = this.opts
    const buf = this.term.buffer.active
    if (buf.type === 'alternate') return
    const cursorRow = buf.baseY + buf.cursorY
    // Marcador descartado: a linha saiu do histórico (saída maior que ele) ou houve um `clear`.
    const last = this.scanned && !this.scanned.isDisposed ? this.scanned.line : -1
    const from =
      last >= 0 && last <= cursorRow ? Math.max(last, cursorRow - MAX_SCAN) : Math.max(0, cursorRow - MAX_SCAN)
    const tokens = { logLevels: settings.logLevels, timestamps: settings.timestamps, uuids: settings.uuids }
    const anyToken = tokens.logLevels || tokens.timestamps || tokens.uuids
    const quiet = settings.stackTraces || settings.fileNames
    if (!settings.severity && !settings.diffs && !anyToken && !quiet && this.rules.length === 0) {
      this.markScanned()
      return
    }

    for (let row = from; row < cursorRow; row++) {
      const line = buf.getLine(row)
      // Linha quebrada continua a anterior: já foi tratada junto.
      if (!line || line.isWrapped) continue
      const text = line.translateToString(true)
      // Um marcador por linha, criado só se algo for marcado nela, e dividido entre as decorações.
      let rowMarker: IMarker | undefined
      const marker = () => {
        rowMarker ??= this.term.registerMarker(row - cursorRow)
        return rowMarker
      }
      if (settings.diffs) {
        const diff = diffLine(text, this.inDiff)
        this.inDiff = diff.inDiff
        if (diff.kind === 'added' || diff.kind === 'removed') {
          this.tintLine(marker(), this.ansi(diff.kind === 'added' ? 'green' : 'red'))
          continue
        }
        if (diff.kind === 'hunk') {
          this.paint(marker(), 0, text.length, this.ansi('cyan'))
          continue
        }
      }
      if (!text.trim()) {
        this.frame = null
        continue
      }
      // A linha lógica inteira (com as continuações quebradas) para classificar e para os gatilhos: um
      // "error" que caiu na segunda linha física também conta. As cores ficam na primeira linha física.
      const full = logicalText(buf, row, cursorRow, text)

      let library = false
      if (settings.stackTraces) {
        this.frame = stackFrame(full, this.frame)
        if (this.frame?.kind === 'library') {
          library = true
          this.quietRows(row, cursorRow)
        }
      }
      if (settings.fileNames && !library) {
        for (const m of findLinks(text)) {
          if (m.kind !== 'file') continue
          const folder = folderLength(m.path ?? m.text)
          if (folder > 0) this.quiet(line, marker, m.start, m.start + folder)
        }
      }

      if (settings.severity) {
        const severity = classifyLine(full)
        if (severity) {
          this.markLine(marker(), severity === 'error' ? colors.error : colors.warning)
          this.errorButtons(marker(), severity)
          onSeverity(severity)
        }
      }
      if (anyToken) {
        for (const t of findTokens(text, tokens))
          this.paint(marker(), t.start, t.end - t.start, this.tokenColor(t.kind))
      }
      if (this.opts.onTrigger) {
        for (const t of findTriggers(full, this.rules)) if (this.gate(t.pattern)) this.opts.onTrigger(t)
      }
      for (const hit of findCustom(text, this.rules)) {
        this.paint(marker(), hit.start, Math.max(1, hit.end - hit.start), hit.color)
      }
    }
    this.markScanned()
  }

  /** Cor da paleta ANSI do tema atual do terminal (com uma reserva neutra se o tema não tiver). */
  private ansi(name: 'red' | 'green' | 'yellow' | 'blue' | 'cyan' | 'magenta' | 'brightBlack'): string {
    const theme = this.term.options.theme ?? {}
    const value = theme[name]
    return typeof value === 'string' && /^#[0-9a-f]{6}$/i.test(value) ? value : (theme.foreground ?? '#888888')
  }

  private tokenColor(kind: TokenKind): string {
    switch (kind) {
      case 'level-error':
        return this.opts.colors.error
      case 'level-warning':
        return this.opts.colors.warning
      case 'level-info':
        return this.ansi('blue')
      case 'level-debug':
      case 'timestamp':
        return this.ansi('brightBlack')
      case 'uuid':
        return this.ansi('magenta')
    }
  }

  /**
   * Tom discreto nas colunas [start, end) da linha, só onde o programa deixou a cor padrão (sem apagar a
   * cor de um erro, de um diff do git etc.).
   */
  private quiet(line: IBufferLine, marker: () => IMarker | undefined, start: number, end: number) {
    const color = this.ansi('brightBlack')
    this.cell ??= line.getCell(0)
    const cell = this.cell
    if (!cell) return
    let runStart = -1
    for (let x = start; x <= end; x++) {
      const plain = x < end && line.getCell(x, cell) !== undefined && cell.isFgDefault()
      if (plain && runStart < 0) runStart = x
      else if (!plain && runStart >= 0) {
        this.paint(marker(), runStart, x - runStart, color)
        runStart = -1
      }
    }
  }

  /** Tom discreto na linha `row` inteira e nas continuações quebradas dela. */
  private quietRows(row: number, cursorRow: number) {
    const buf = this.term.buffer.active
    for (let r = row; r < cursorRow && r <= row + MAX_WRAPPED; r++) {
      const line = buf.getLine(r)
      if (!line || (r > row && !line.isWrapped)) break
      let rowMarker: IMarker | undefined
      this.quiet(line, () => (rowMarker ??= this.term.registerMarker(r - cursorRow)), 0, this.term.cols)
    }
  }

  /** Pinta o texto de um trecho da linha (por cima das cores que o programa já mandou). */
  private paint(marker: IMarker | undefined, x: number, width: number, color: string) {
    if (width <= 0 || !marker) return
    const deco = this.term.registerDecoration({ marker, x, width, foregroundColor: color, layer: 'top' })
    if (deco) this.track(deco)
  }

  /** Fundo levemente tingido na linha inteira, sem barra nem régua (linhas de diff). */
  private tintLine(marker: IMarker | undefined, color: string) {
    if (!marker) return
    const deco = this.term.registerDecoration({ marker, x: 0, width: this.term.cols, layer: 'bottom' })
    if (!deco) return
    deco.onRender((el) => {
      el.style.background = hexAlpha(color, 0.14)
      el.style.pointerEvents = 'none'
    })
    this.track(deco)
  }

  private markLine(marker: IMarker | undefined, color: string) {
    if (!marker) return
    const deco = this.term.registerDecoration({
      marker,
      x: 0,
      width: this.term.cols,
      layer: 'bottom',
      overviewRulerOptions: { color, position: 'right' },
    })
    if (!deco) return
    deco.onRender((el) => {
      el.style.background = hexAlpha(color, 0.12)
      el.style.boxShadow = `inset 3px 0 0 ${color}`
      el.style.pointerEvents = 'none'
    })
    this.track(deco)
  }

  /**
   * Botões no fim da linha de erro/aviso: copiar o erro com o stack trace logo abaixo e abrir o painel de
   * informações dele. O texto é lido na hora do clique.
   */
  private errorButtons(marker: IMarker | undefined, severity: Severity) {
    if (!marker) return
    const deco = this.term.registerDecoration({ marker, anchor: 'right', x: 0, width: 6, layer: 'top' })
    if (!deco) return
    const what = severity === 'error' ? 'o erro' : 'o aviso'
    const done = severity === 'error' ? 'Erro copiado' : 'Aviso copiado'
    deco.onRender((el) => {
      if (el.firstChild) return
      el.classList.add('termo-error-copy')
      // O mouse nos botões não pode começar uma seleção no terminal.
      el.addEventListener('mousedown', (e) => e.stopPropagation())
      const button = (icon: string, label: string, run: (text: string, event: MouseEvent) => void) => {
        const b = document.createElement('button')
        b.type = 'button'
        b.title = label
        b.setAttribute('aria-label', label)
        b.innerHTML = icon
        b.addEventListener('click', (e) => {
          e.stopPropagation()
          if (!marker.isDisposed) run(this.errorAt(marker.line), e)
        })
        el.append(b)
      }
      button(COPY_ICON, `Copiar ${what}`, (text) => {
        void copyText(text).then((ok) => ok && toast.success(done, { id: 'copy' }))
      })
      const info = this.opts.onErrorInfo
      if (info) button(INFO_ICON, `Mais informações sobre ${what}`, (text) => info(text, severity))
    })
    this.track(deco)
  }

  /** As linhas lógicas a partir de `row` (continuações quebradas juntas), para `errorBlock`. */
  private errorAt(row: number): string {
    const buf = this.term.buffer.active
    const end = buf.length
    const lines: string[] = []
    for (let r = row; r < end && lines.length <= 41; r++) {
      const line = buf.getLine(r)
      if (!line) break
      if (line.isWrapped && lines.length) lines[lines.length - 1] += line.translateToString(true)
      else lines.push(line.translateToString(true))
    }
    return errorBlock(lines)
  }

  private track(deco: IDecoration) {
    this.decorations.add(deco)
    deco.onDispose(() => this.decorations.delete(deco))
  }

  dispose() {
    clearTimeout(this.timer)
    this.scanned?.dispose()
    for (const d of [...this.decorations]) d.dispose()
    for (const d of this.disposables) d.dispose()
  }
}

/** Limite de linhas físicas juntadas numa linha lógica (uma linha gigante não vira uma string gigante). */
const MAX_WRAPPED = 8

/** A linha `row` com as continuações quebradas que já passaram (antes de `end`). */
function logicalText(buf: Terminal['buffer']['active'], row: number, end: number, first: string): string {
  let text = first
  for (let r = row + 1; r < end && r <= row + MAX_WRAPPED; r++) {
    const next = buf.getLine(r)
    if (!next?.isWrapped) break
    text += next.translateToString(true)
  }
  return text
}
