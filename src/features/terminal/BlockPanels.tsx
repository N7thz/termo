import type { ITheme } from '@xterm/xterm'
import type { ReactNode } from 'react'
import { copyText } from '../../lib/clipboard'
import { AiPanel } from '../ai/AiPanel'
import { BlockExportMenu } from '../blocks/BlockExportMenu'
import { BlockFilter } from '../blocks/BlockFilter'
import { errorForClaude } from '../blocks/blockExport'
import { DataViewer } from '../blocks/DataViewer'
import { ImagePreview } from '../blocks/ImagePreview'
import { ErrorPanel } from '../highlights/ErrorPanel'
import type { useBlockPanels } from './useBlockPanels'

interface Props {
  panels: ReturnType<typeof useBlockPanels>
  theme: ITheme
  fontFamily: string
  /** Devolve o foco ao xterm ao fechar um painel. */
  onFocusTerminal: () => void
  onRun: (command: string) => void
  onFixWithClaude?: (text: string) => void
  /** Camada que fica entre o menu de exportar e a prévia de imagens (o card de arquivo). */
  children?: ReactNode
}

export function BlockPanels({ panels, theme, fontFamily, onFocusTerminal, onRun, onFixWithClaude, children }: Props) {
  const { ai, errorPanel, dataView, blockFilter, exporting, images } = panels
  const copy = (text: string) => void copyText(text)
  return (
    <>
      {errorPanel && (
        <ErrorPanel
          state={errorPanel}
          fontFamily={fontFamily}
          onClose={() => {
            panels.closeError()
            onFocusTerminal()
          }}
          onCopy={copy}
          onExplain={panels.explainError}
        />
      )}
      {ai && (
        <AiPanel
          state={ai}
          fontFamily={fontFamily}
          onClose={() => {
            panels.closeAi()
            onFocusTerminal()
          }}
          onCopy={copy}
          onRun={(command) => {
            panels.hideAi()
            onRun(command)
          }}
          onFix={
            ai.block && onFixWithClaude
              ? () => {
                  const block = ai.block
                  panels.closeAi()
                  if (block) onFixWithClaude(errorForClaude(block))
                }
              : undefined
          }
        />
      )}
      {dataView && (
        <DataViewer
          command={dataView.command}
          view={dataView.view}
          docked={dataView.docked}
          onCopy={copy}
          onClose={() => {
            panels.setDataView(null)
            onFocusTerminal()
          }}
        />
      )}
      {blockFilter && (
        <BlockFilter
          command={blockFilter.command}
          output={blockFilter.output}
          onCopy={copy}
          onClose={() => {
            panels.setBlockFilter(null)
            onFocusTerminal()
          }}
        />
      )}
      {exporting && (
        <BlockExportMenu
          blocks={exporting.blocks}
          anchor={exporting.anchor}
          theme={theme}
          fontFamily={fontFamily}
          onClose={() => {
            panels.setExporting(null)
            onFocusTerminal()
          }}
        />
      )}
      {children}
      {images && (
        <ImagePreview
          paths={images.paths}
          anchor={images.anchor}
          onClose={() => {
            panels.setImages(null)
            onFocusTerminal()
          }}
        />
      )}
    </>
  )
}
