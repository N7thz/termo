import { Button } from '@ui-sdk/react/button'
import { FilePen, Folder, Search, TriangleAlert } from 'lucide-react'
import { ipc } from '../../lib/ipc'
import type { SessionKind } from '../../shared/types'
import { BranchPicker } from '../git-branch/BranchPicker'
import { ProblemsPanel } from '../problems/ProblemsPanel'
import { ServersPanel } from '../server/ServersPanel'
import type { ServerAction, TabServer } from '../server/server'
import { StatusItems } from '../status-items/StatusItemsBar'
import type { StatusItem } from '../status-items/statusItems'
import { TabKindIcon } from '../tabs/TabKindIcon'
import { modeName } from './format'
import { type DiffColors, GitDiff } from './GitDiff'
import type { TabInfo } from './useWorkspace'

interface Props {
  info: TabInfo
  kind: SessionKind | undefined
  /** Id do shell da aba ativa (`pwsh`, `cmd`, `wsl:Ubuntu`...). */
  shell?: string
  shellName: string
  colors: DiffColors
  /** Abre a busca geral. */
  onSearch: () => void
  searchKeys?: string
  /** Somando os repositórios das abas: arquivos mexidos por 2+ abas e arquivos sem commit. */
  sessions?: { conflicts: number; pending: number }
  /** Abre a página Sessões no mapa de arquivos. */
  onOpenSessions?: () => void
  /** Servidores rodando nas abas: botão com o resumo e o painel com todos. */
  servers?: readonly TabServer[]
  onServerTab?: (key: number) => void
  onServerAction?: (key: number, action: ServerAction) => void
  /** Itens próprios (Configurações → Barra de status) e o clique deles, que roda na aba de shell ativa. */
  statusItems?: readonly StatusItem[]
  onStatusCommand?: (command: string) => void
  /** Painel de Problemas: leva à aba de um problema e manda os problemas ao Claude Code da pasta. */
  onProblemTab?: (key: number) => void
  onFixProblems?: (text: string, cwd: string | null) => void
  /** Clique no +/−: abre (ou fecha) o painel de revisão de código. */
  onOpenReview?: () => void
}

/** Cada item é um botão de verdade: borda fina, fundo da superfície e pressão no clique. */
const chip =
  'inline-flex h-7 min-w-0 items-center gap-1.5 rounded-[7px] border border-border bg-surface px-2 text-muted shadow-[inset_0_1px_0_var(--highlight)]'
const item = `${chip} [transition:background-color_140ms_ease-out,color_140ms_ease-out,scale_300ms_var(--spring)] hover:bg-surface-hover hover:text-text active:scale-[0.96] active:duration-50 data-open:bg-surface-hover data-open:text-text focus-visible:outline-2 focus-visible:outline-offset-1 focus-visible:outline-accent motion-reduce:active:scale-100`

/**
 * Rodapé com as alterações (+/-), a busca e o modo da aba ativa. A pasta e a branch só aparecem no Claude
 * Code: nas abas de shell elas já estão na linha de contexto dentro do terminal (ContextBar).
 */
export function StatusBar({
  info,
  kind,
  shell,
  shellName,
  colors,
  onSearch,
  searchKeys,
  sessions,
  onOpenSessions,
  servers,
  onServerTab,
  onServerAction,
  statusItems,
  onStatusCommand,
  onProblemTab,
  onFixProblems,
  onOpenReview,
}: Props) {
  const { git } = info
  const cwd = kind === 'claude' ? info.cwd : null
  return (
    // Janela estreita: em vez de espremer os itens, a barra quebra em mais linhas. Só a pasta pode ser
    // cortada, e só quando sozinha passa da largura da barra: aí o corte é no começo, para o nome da
    // pasta continuar visível
    <footer className="flex min-h-10 flex-none flex-wrap items-center gap-1.5 px-2.5 py-1.5 text-[12.5px] tracking-[0.005em] select-none">
      {cwd && (
        <Button
          className={`${item} max-w-full`}
          title={`${cwd}\nClique para abrir no Explorador`}
          onClick={() => void ipc.openFolder(cwd)}
        >
          <Folder aria-hidden size={13} className="flex-none" />
          <span dir="rtl" className="truncate text-left">
            <span dir="ltr">{cwd}</span>
          </span>
        </Button>
      )}
      {git && cwd && <BranchPicker cwd={cwd} git={git} className={`${item} max-w-full flex-none`} />}
      {git &&
        (onOpenReview && (git.added > 0 || git.removed > 0 || git.untracked > 0) ? (
          <Button
            className={`${item} flex-none`}
            aria-label="Abrir a revisão de código"
            title="Revisão de código (Ctrl+Shift+G)"
            onClick={onOpenReview}
          >
            <GitDiff git={git} colors={colors} />
          </Button>
        ) : (
          <GitDiff git={git} colors={colors} className="flex-none px-1" />
        ))}
      {statusItems && <StatusItems items={statusItems} cwd={info.cwd} className={item} onRun={onStatusCommand} />}
      <div className="ml-auto flex min-w-0 flex-none items-center gap-1.5">
        {onProblemTab && onFixProblems && (
          <ProblemsPanel className={`${item} flex-none`} onOpenTab={onProblemTab} onFix={onFixProblems} />
        )}
        {servers && onServerTab && onServerAction && (
          <ServersPanel
            servers={servers}
            className={`${item} flex-none`}
            onOpenTab={onServerTab}
            onAction={onServerAction}
          />
        )}
        {sessions && (sessions.conflicts > 0 || sessions.pending > 0) && (
          <Button
            className={`${item} flex-none tabular-nums`}
            onClick={onOpenSessions}
            title={`${
              sessions.conflicts > 0
                ? `${sessions.conflicts} ${sessions.conflicts === 1 ? 'arquivo sem commit alterado' : 'arquivos sem commit alterados'} por mais de uma aba
`
                : ''
            }${sessions.pending} ${sessions.pending === 1 ? 'arquivo' : 'arquivos'} sem commit nos repositórios das abas
Clique para ver o mapa de arquivos`}
          >
            {sessions.conflicts > 0 ? (
              <>
                <TriangleAlert
                  aria-hidden
                  size={13}
                  className="flex-none"
                  style={{ color: 'var(--tone-yellow, var(--accent))' }}
                />
                <span className="text-text">
                  {sessions.conflicts} {sessions.conflicts === 1 ? 'conflito' : 'conflitos'}
                </span>
                <span aria-hidden className="opacity-50">
                  ·
                </span>
              </>
            ) : (
              <FilePen aria-hidden size={13} className="flex-none" />
            )}
            {sessions.pending} sem commit
          </Button>
        )}
        <Button className={`${item} flex-none`} onClick={onSearch} title="Buscar abas, pastas e arquivos">
          <Search aria-hidden size={13} className="flex-none" /> Buscar
          {searchKeys && <kbd className="font-mono text-[10.5px] opacity-70">{searchKeys}</kbd>}
        </Button>
        <span className={`${chip} flex-none whitespace-nowrap`}>
          <TabKindIcon kind={kind ?? 'shell'} shell={shell} size={14} />
          {modeName(kind ?? 'shell', shell, shellName)}
        </span>
      </div>
    </footer>
  )
}
