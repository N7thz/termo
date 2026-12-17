import { type Dispatch, useCallback, useState } from 'react'
import type { SessionKind } from '../../shared/types'
import type { SplitDir } from './splitTree'
import type { TabsAction } from './tabs'

/** Título de uma aba SSH (`ssh:<host>` → `<host>`). */
const sshTitle = (shellId?: string) => (shellId?.startsWith('ssh:') ? shellId.slice(4) : undefined)

export interface OpenTabOptions {
  shell?: string
  shellId?: string
  cwd?: string
  profile?: string
  after?: number
  /** Aba que pediu esta (`termo run/open/claude` de dentro dela). */
  parent?: number
  group?: string
  /** Grupo pelo nome (criado se não existir): o `termo open --grupo`. */
  groupName?: string
  splitWith?: number
  /** Com `splitWith`: `col` abre embaixo; o padrão é ao lado. */
  splitDir?: SplitDir
  title?: string
}

/** Abre abas e as fecha com a saída curta. */
export function useOpenTab(dispatch: Dispatch<TabsAction>, shellName: string) {
  const [closing, setClosing] = useState<ReadonlySet<number>>(new Set())

  // Sem `profile`, abre no perfil atual; `cwd` é a pasta (fixada ou da aba duplicada).
  const openTab = useCallback(
    (kind: SessionKind, opts: OpenTabOptions = {}) =>
      dispatch({
        type: 'open',
        kind,
        title: opts.title ?? (kind === 'claude' ? 'Claude Code' : (opts.shell ?? sshTitle(opts.shellId) ?? shellName)),
        cwd: opts.cwd,
        shell: opts.shellId,
        profile: opts.profile,
        after: opts.after,
        parent: opts.parent,
        group: opts.group,
        groupName: opts.groupName,
        splitWith: opts.splitWith,
        splitDir: opts.splitDir,
      }),
    [dispatch, shellName],
  )

  // Fecha com uma saída curta (a aba encolhe); sem movimento reduzido, fecha direto.
  const closeTab = useCallback(
    (key: number) => {
      const reduce = window.matchMedia('(prefers-reduced-motion: reduce)').matches
      if (reduce) return dispatch({ type: 'close', key })
      setClosing((prev) => (prev.has(key) ? prev : new Set(prev).add(key)))
      window.setTimeout(() => {
        dispatch({ type: 'close', key })
        setClosing((prev) => {
          const next = new Set(prev)
          next.delete(key)
          return next
        })
      }, 180)
    },
    [dispatch],
  )

  return { openTab, closeTab, closing }
}

export type OpenTab = ReturnType<typeof useOpenTab>['openTab']
