/** Desenha as telas de arquivo abertas (store.ts) sobre o terminal; só a do topo da aba ativa aparece. */
import { useEffect, useSyncExternalStore } from 'react'
import { DiffScreen } from './DiffScreen'
import { EditorScreen } from './EditorScreen'
import { FileViewer } from './FileViewer'
import { topOf, viewerStore } from './store'
import './viewer.css'

interface Props {
  /** Abas abertas e a ativa: cada tela pertence a uma aba. */
  tabs: readonly { key: number }[]
  active: number | null
  fontFamily: string
  /** Verde e vermelho do tema do terminal. */
  colors: { added?: string; removed?: string }
}

const focusTerminal = () =>
  requestAnimationFrame(() =>
    document.querySelector<HTMLElement>('[data-terminal-active] .xterm-helper-textarea')?.focus(),
  )

export function ViewerHost({ tabs, active, fontFamily, colors }: Props) {
  const entries = useSyncExternalStore(viewerStore.subscribe, viewerStore.get)

  useEffect(() => {
    viewerStore.sync(
      tabs.map((t) => t.key),
      active,
    )
  }, [tabs, active])

  const shown = topOf(entries, active)?.id

  return entries.map((entry) => {
    const { screen } = entry
    const visible = entry.id === shown
    const close = () => {
      viewerStore.close(entry.id)
      if (!topOf(viewerStore.get(), active)) focusTerminal()
    }
    // A chave é o pedido: abrir outro arquivo monta uma tela nova.
    if (screen.kind === 'edit')
      return <EditorScreen key={entry.id} screen={screen} visible={visible} fontFamily={fontFamily} onClose={close} />
    if (screen.kind === 'diff')
      return (
        <DiffScreen
          key={entry.id}
          screen={screen}
          visible={visible}
          fontFamily={fontFamily}
          colors={colors}
          onClose={close}
        />
      )
    return <FileViewer key={entry.id} screen={screen} visible={visible} fontFamily={fontFamily} onClose={close} />
  })
}
