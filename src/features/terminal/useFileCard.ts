import type { Terminal } from '@xterm/xterm'
import { useCallback, useRef, useState } from 'react'
import { ipc } from '../../lib/ipc'
import type { FileCardTarget } from '../files/FileCard'
import { pathFromSelection } from '../highlights/matchers'

/** Tempo parado num caminho até o card do arquivo aparecer. */
const FILE_CARD_DELAY = 350
/** Tempo para o mouse chegar ao card depois de sair do caminho. */
const HIDE_DELAY = 300

type CardFile = { path: string; line?: number; column?: number }

interface AttachOptions {
  term: Terminal
  wrap: HTMLElement
  /** Pasta do shell (vazia no Claude Code, que não tem integração). */
  shellCwd: () => string | null | undefined
  /** Pasta com que a aba abriu. */
  tabCwd: string | undefined
  claudeRunning: () => boolean
  ptyId: () => number | null
}

/** Card do arquivo sob o mouse (ou do texto selecionado); os refs o seguram aberto enquanto o mouse está nele. */
export function useFileCard() {
  const [fileCard, setFileCard] = useState<FileCardTarget | null>(null)
  const keepRef = useRef<() => void>(() => {})
  const hideRef = useRef<() => void>(() => {})
  /** Abre o card de arquivo para o texto selecionado (o menu do botão direito). */
  const openSelectionRef = useRef<() => void>(() => {})
  /** O mouse está no card: nada do terminal (saída do link, rolagem, outro link) o fecha ou troca. */
  const insideRef = useRef(false)
  const close = useCallback(() => {
    // O card sai da tela sem avisar que o mouse saiu dele.
    insideRef.current = false
    setFileCard(null)
  }, [])

  const attach = ({ term, wrap, shellCwd, tabCwd, claudeRunning, ptyId }: AttachOptions) => {
    let fileShow: ReturnType<typeof setTimeout> | undefined
    let fileHide: ReturnType<typeof setTimeout> | undefined
    /** Muda a cada hover e saída: um card que esperava a pasta do Claude não abre depois que o mouse saiu. */
    let fileSeq = 0
    /** Com o menu do terminal aberto o card não aparece: abriria embaixo dele, em cima do link. */
    let menuOpen = false
    // Sai do caminho: o card espera um pouco, para dar tempo de o mouse chegar nele.
    const leave = () => {
      // O xterm avisa que o mouse saiu do link depois de ele já ter entrado no card.
      if (insideRef.current) return
      fileSeq++
      clearTimeout(fileShow)
      clearTimeout(fileHide)
      fileHide = setTimeout(close, HIDE_DELAY)
    }
    keepRef.current = () => {
      insideRef.current = true
      fileSeq++
      clearTimeout(fileShow)
      clearTimeout(fileHide)
    }
    hideRef.current = () => {
      insideRef.current = false
      leave()
    }
    term.onScroll(() => {
      if (insideRef.current) return
      clearTimeout(fileShow)
      close()
    })
    /** Pasta para resolver um caminho relativo da saída. */
    const fileCwd = async () => {
      // O Claude Code não tem integração de shell: a pasta dele vem da linha de status (a mesma da barra).
      const id = ptyId()
      const claudeCwd =
        !shellCwd() && claudeRunning() && id != null
          ? await ipc.claudeLine(id).then(
              (l) => l?.cwd || null,
              () => null,
            )
          : null
      return shellCwd() ?? claudeCwd ?? tabCwd ?? null
    }
    /** Mostra o card do arquivo junto da coluna `clientX`, embaixo (ou em cima) da linha `row` da tela. */
    const show = (file: CardFile, folder: string | null, clientX: number, row: number) => {
      const area = wrap.getBoundingClientRect()
      const screen = term.element?.querySelector('.xterm-screen')?.getBoundingClientRect()
      if (!screen || screen.height <= 0) return
      const cell = screen.height / term.rows
      const lineTop = screen.top + row * cell - area.top
      setFileCard({
        ...file,
        cwd: folder,
        x: clientX - area.left,
        lineTop,
        lineBottom: lineTop + cell,
        width: area.width,
        height: area.height,
      })
    }
    // Abrir a seleção como arquivo: para o nome que a detecção automática não pegou ("meu arquivo lorem.pdf").
    openSelectionRef.current = async () => {
      const file = pathFromSelection(term.getSelection())
      const sel = term.getSelectionPosition()
      if (!file || !sel) return
      const screen = term.element?.querySelector('.xterm-screen')?.getBoundingClientRect()
      if (!screen) return
      fileSeq++
      clearTimeout(fileShow)
      clearTimeout(fileHide)
      const folder = await fileCwd()
      // O card fica embaixo do fim da seleção (ou na borda da tela, se ela rolou para fora).
      const row = Math.min(Math.max(sel.end.y - term.buffer.active.viewportY, 0), term.rows - 1)
      const x = screen.left + ((sel.start.x + sel.end.x) / 2) * (screen.width / term.cols)
      show(file, folder, x, row)
    }

    return {
      hover: (m: { path?: string; text: string; line?: number; column?: number }, e: MouseEvent) => {
        if (insideRef.current) return
        clearTimeout(fileHide)
        clearTimeout(fileShow)
        if (menuOpen) return
        // Um instante parado em cima: passar o mouse pela saída não abre card nenhum.
        const seq = ++fileSeq
        fileShow = setTimeout(async () => {
          const folder = await fileCwd()
          if (seq !== fileSeq) return
          const screen = term.element?.querySelector('.xterm-screen')?.getBoundingClientRect()
          if (!screen || screen.height <= 0) return
          const row = Math.floor((e.clientY - screen.top) / (screen.height / term.rows))
          show({ path: m.path ?? m.text, line: m.line, column: m.column }, folder, e.clientX, row)
        }, FILE_CARD_DELAY)
      },
      leave,
      menuOpenChange: (open: boolean) => {
        menuOpen = open
        if (!open) return
        fileSeq++
        clearTimeout(fileShow)
        close()
      },
      dispose: () => {
        clearTimeout(fileShow)
        clearTimeout(fileHide)
      },
    }
  }

  return { fileCard, close, keepRef, hideRef, openSelectionRef, attach }
}
