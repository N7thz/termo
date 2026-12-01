import type { IMarker, Terminal } from '@xterm/xterm'
import type { FinishedBlock } from '../blocks/commandBlocks'
import { parseProblems } from './parse'
import type { Problem, ProblemGroup } from './store'
import './problems.css'

/** Quanto tempo a linha fica destacada depois de "Ver na saída". */
const FLASH_MS = 1400

/**
 * Lê os problemas da saída de cada comando que termina e entrega ao painel. Cada problema guarda um marcador
 * na linha dele (para "Ver na saída"); os marcadores do mesmo comando, rodado de novo, são descartados.
 */
export function problemReporter(term: Terminal, report: (group: ProblemGroup | null) => void) {
  const markers = new Map<string, IMarker[]>()
  let reported = false

  const reveal = (marker: IMarker) => () => {
    if (marker.isDisposed || marker.line < 0) return false
    term.scrollToLine(Math.max(0, marker.line - 3))
    const deco = term.registerDecoration({ marker, x: 0, width: term.cols, layer: 'top' })
    deco?.onRender((el) => {
      el.classList.add('termo-problem-flash')
      el.style.pointerEvents = 'none'
    })
    window.setTimeout(() => deco?.dispose(), FLASH_MS)
    return true
  }

  const finished = (b: FinishedBlock) => {
    const failed = b.exitCode != null && b.exitCode !== 0
    const parsed = parseProblems(
      b.lines.map((l) => l.text),
      failed,
    )
    for (const m of markers.get(b.command) ?? []) m.dispose()
    markers.delete(b.command)
    // Nada achado e nada a apagar: não acorda o painel a cada `ls`.
    if (parsed.length === 0 && !reported) return
    const buf = term.buffer.normal
    const cursor = buf.baseY + buf.cursorY
    const own: IMarker[] = []
    const problems: Problem[] = []
    for (const p of parsed) {
      const marker = term.registerMarker(b.lines[p.row].line - cursor)
      if (marker) own.push(marker)
      problems.push({ ...p, reveal: marker ? reveal(marker) : () => false })
    }
    if (own.length) markers.set(b.command, own)
    if (problems.length) reported = true
    report({ command: b.command, cwd: b.cwd, at: Date.now(), problems })
  }

  return {
    finished,
    dispose() {
      for (const list of markers.values()) for (const m of list) m.dispose()
      markers.clear()
      if (reported) report(null)
    },
  }
}
