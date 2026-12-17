import type { Terminal } from '@xterm/xterm'
import { type MutableRefObject, useRef, useState } from 'react'
import { ipc } from '../../lib/ipc'
import type { Settings } from '../../shared/types'
import type { AiPanelState } from '../ai/AiPanel'
import type { BlockExportAnchor } from '../blocks/BlockExportMenu'
import type { ExportBlock } from '../blocks/blockExport'
import type { BlockCallbacks } from '../blocks/commandBlocks'
import { detectData, type OutputData } from '../blocks/dataView'
import type { ImagePreviewAnchor } from '../blocks/ImagePreview'
import type { ErrorPanelState } from '../highlights/ErrorPanel'
import type { Severity } from '../highlights/matchers'

interface AttachOptions {
  term: Terminal
  wrap: HTMLElement
  shellCwd: () => string | null
  settingsRef: MutableRefObject<Settings>
}

/** Os painéis que os botões dos blocos (e das linhas de erro) abrem: IA, dados, filtro, exportar e imagens. */
export function useBlockPanels() {
  /** Explicação de erro pedida ao Claude pelo botão do bloco (null: painel fechado). */
  const [ai, setAi] = useState<AiPanelState | null>(null)
  const aiSeq = useRef(0)
  /** Painel de informações de uma linha de erro/aviso (botão no fim dela). */
  const [errorPanel, setErrorPanel] = useState<ErrorPanelState | null>(null)
  const errorSeq = useRef(0)
  /** Prévia das imagens citadas por um bloco (botão da imagem na barra do bloco). */
  const [images, setImages] = useState<{ paths: string[]; anchor: ImagePreviewAnchor } | null>(null)
  /** Menu de exportar os blocos (botão do bloco ou E com blocos selecionados). */
  const [exporting, setExporting] = useState<{ blocks: ExportBlock[]; anchor: BlockExportAnchor } | null>(null)
  /** Filtro da saída de um bloco (botão do bloco ou `/` com o bloco selecionado). */
  const [blockFilter, setBlockFilter] = useState<{ command: string; output: string } | null>(null)
  /**
   * Saída de um bloco vista como dados (árvore JSON ou tabela). `docked`: aberta sozinha ao fim do comando,
   * encaixada à direita e sem pegar o foco, para continuar digitando no terminal; fecha no próximo comando.
   */
  const [dataView, setDataView] = useState<{ command: string; view: OutputData; docked: boolean } | null>(null)

  /** Esconde o painel da IA sem descartar o pedido em andamento. */
  const hideAi = () => setAi(null)
  const closeAi = () => {
    aiSeq.current++
    setAi(null)
  }
  const closeError = () => {
    errorSeq.current++
    setErrorPanel(null)
  }
  const showError = (text: string, severity: Severity, cwd: string | null) => {
    errorSeq.current++
    setErrorPanel({ text, severity, cwd })
  }
  const explainError = () => {
    if (!errorPanel) return
    const seq = ++errorSeq.current
    const done = (status: 'done' | 'error', text: string) =>
      seq === errorSeq.current && setErrorPanel((cur) => cur && { ...cur, explain: { status, text } })
    setErrorPanel((cur) => cur && { ...cur, explain: { status: 'loading', text: '' } })
    ipc
      .aiAsk('explain', `Erro na saída de um programa rodando no terminal:\n${errorPanel.text}`, errorPanel.cwd)
      .then((text) => done('done', text))
      .catch((err) => done('error', String(err)))
  }

  /** Os callbacks dos blocos que abrem (ou fecham) os painéis. */
  const blockCallbacks = ({ term, wrap, shellCwd, settingsRef }: AttachOptions) =>
    ({
      filter: (b) => setBlockFilter(b),
      viewData: ({ command, output }) => {
        const view = detectData(output)
        if (view) setDataView({ command, view, docked: false })
      },
      jsonFound: ({ command, view }) => {
        if (!settingsRef.current.autoOpenJson) return
        // Aba ou painel escondido: fica só o botão do bloco.
        if (document.hidden || !wrap.isConnected || wrap.offsetParent === null) return
        setDataView({ command, view, docked: true })
      },
      // O próximo comando fecha a árvore que abriu sozinha (a aberta pelo botão fica até o Esc).
      commandStarted: () => setDataView((d) => (d?.docked ? null : d)),
      reopen: (command) => {
        term.paste(command)
        term.focus()
      },
      exportBlocks: (list, button) => {
        const w = wrap.getBoundingClientRect()
        const b = button?.getBoundingClientRect()
        setExporting({
          blocks: list,
          anchor: b ? { right: Math.max(8, w.right - b.right), top: b.bottom - w.top + 6 } : { right: 12, top: 12 },
        })
      },
      showImages: (paths, button) => {
        const b = button.getBoundingClientRect()
        const w = wrap.getBoundingClientRect()
        setImages({ paths, anchor: { right: Math.max(8, w.right - b.right), top: b.bottom - w.top + 6 } })
      },
      explain: (block) => {
        const { command, output, exitCode } = block
        const seq = ++aiSeq.current
        setAi({ command, block, status: 'loading', text: '' })
        const input = [`Comando: ${command}`, `Código de saída: ${exitCode}`, 'Saída:', output].join('\n')
        ipc
          .aiAsk('explain', input, shellCwd())
          .then((text) => seq === aiSeq.current && setAi({ command, block, status: 'done', text }))
          .catch((err) => seq === aiSeq.current && setAi({ command, block, status: 'error', text: String(err) }))
      },
    }) satisfies Partial<BlockCallbacks>

  return {
    ai,
    hideAi,
    closeAi,
    errorPanel,
    closeError,
    showError,
    explainError,
    images,
    setImages,
    exporting,
    setExporting,
    blockFilter,
    setBlockFilter,
    dataView,
    setDataView,
    blockCallbacks,
  }
}
