import type { ReactNode } from 'react'
import type { Settings } from '../../shared/types'
import { BackgroundLayer } from '../background/BackgroundLayer'
import { ModeChoices } from '../shell-profiles/ModeChoices'
import { PaneNotice } from '../tabs/PaneNotice'
import { SplitDivider } from '../tabs/SplitDivider'
import type { Tab } from '../tabs/tabs'
import { type PaneContext, TerminalPane } from './TerminalPane'

interface Props {
  context: PaneContext
  settings: Settings
  /** Todas as abas (cada uma tem o painel montado) e quantas o perfil atual tem. */
  allTabs: Tab[]
  profileTabs: number
  profileName: string
  broadcast: { on: boolean; targets: number[]; receiving: ReadonlySet<number>; stop: () => void }
  /** Pasta para a aba nova da tela vazia. */
  newTabCwd: string | undefined
  onNewTab: (kind: Tab['kind'], shellId?: string, cwd?: string) => void
  /** Telas por cima do terminal. */
  children: ReactNode
}

/** O cartão: o terminal recuado da borda, com cantos arredondados e sombra suave. */
export function TerminalStage({ context, settings, allTabs, profileTabs, profileName, broadcast, ...p }: Props) {
  const { panes, active, dispatch } = context
  return (
    // Aba arrastada da lateral e solta aqui: abre ao lado da ativa (ver useTabDrag).
    <main
      data-drop-split
      className="relative min-h-0 min-w-0 flex-1 overflow-hidden rounded-[10px] bg-bg shadow-card outline-accent [transition:outline-color_140ms_ease-out] data-drop-active:outline-2 data-drop-active:-outline-offset-2"
    >
      {/* Imagem de fundo atrás das abas (o xterm fica transparente; ver features/background). */}
      <BackgroundLayer settings={settings.background} target="terminal" />
      {allTabs.map((tab) => (
        <TerminalPane key={tab.key} tab={tab} context={context} />
      ))}
      {/* Quem recebe o que é digitado ganha uma borda no tom de destaque. */}
      {allTabs.map(
        (tab) =>
          (broadcast.receiving.has(tab.key) || (broadcast.targets.length > 0 && tab.key === active)) &&
          !panes.hiddenByZoom(tab.key) && (
            <span
              key={`bc-${tab.key}`}
              aria-hidden
              className={`pointer-events-none absolute z-10 rounded-[10px] border-2 border-accent/60 ${panes.styleOf(tab.key) ? '' : 'inset-0'}`}
              style={panes.styleOf(tab.key)}
            />
          ),
      )}
      <PaneNotice
        hiddenPanes={panes.zoomed && panes.rects ? panes.rects.panes.size - 1 : 0}
        broadcast={broadcast.on ? broadcast.targets.length + (broadcast.targets.length > 0 ? 1 : 0) || 1 : null}
        onUnzoom={panes.zoomPane}
        onStopBroadcast={broadcast.stop}
      />
      {panes.split &&
        !panes.zoomed &&
        active != null &&
        panes.rects?.dividers.map((d) => (
          <SplitDivider
            key={d.path}
            dir={d.dir}
            rect={d.rect}
            ratio={d.ratio}
            onRatio={(ratio) => dispatch({ type: 'split-ratio', key: active, path: d.path, ratio })}
          />
        ))}
      {profileTabs === 0 && (
        <div className="absolute inset-0 grid animate-fade-in place-items-center motion-reduce:animate-none">
          <div className="flex flex-col items-center gap-3 text-[13px] text-muted">
            <span>Nenhuma aba no perfil {profileName}.</span>
            <ModeChoices defaultShell={settings.defaultShell} onPick={p.onNewTab} cwd={p.newTabCwd} />
          </div>
        </div>
      )}
      {p.children}
    </main>
  )
}
