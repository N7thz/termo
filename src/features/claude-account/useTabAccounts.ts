import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { ipc } from '../../lib/ipc'
import { useDocumentVisible } from '../../lib/useDocumentVisible'
import { accountTone, type ClaudeAccounts, indexOfDir, shortName } from './account'

/** A conta muda no `/login` e ao abrir outro `claude`: relida neste ritmo com a janela à vista. */
const POLL_MS = 5_000

export interface TabAccount {
  tone: string
  name: string
}

export interface TabAccounts {
  /** Contas e a escolhida; `null` antes da primeira leitura. */
  data: ClaudeAccounts | null
  /** Pasta da conta do Claude de cada aba (só as abas com Claude rodando). */
  dirs: ReadonlyMap<number, string>
  /** Cor e nome da conta de cada aba, para a borda na lateral; vazio com uma conta só (a cor não diz nada). */
  marks: ReadonlyMap<number, TabAccount>
  /** Relê agora (menu aberto, conta trocada). */
  reload: () => void
  /** Resultado de uma troca já feita, sem esperar a próxima leitura. */
  setData: (data: ClaudeAccounts) => void
}

/**
 * Uma leitura só das contas do Claude e da conta de cada aba com Claude (`keys`), para a barra de título e a
 * lateral.
 */
export function useTabAccounts(
  keys: readonly number[],
  ptyOf: (key: number) => number | null | undefined,
): TabAccounts {
  const [data, setData] = useState<ClaudeAccounts | null>(null)
  const [dirs, setDirs] = useState<ReadonlyMap<number, string>>(new Map())
  const visible = useDocumentVisible()
  const ptyRef = useRef(ptyOf)
  ptyRef.current = ptyOf
  const lastDirs = useRef('')
  const lastData = useRef('')
  const keyList = keys.join(',')
  const keysRef = useRef(keyList)
  keysRef.current = keyList

  const read = useCallback(async () => {
    const list = keysRef.current ? keysRef.current.split(',').map(Number) : []
    const [next, found] = await Promise.all([
      ipc.claudeAccounts().catch(() => null),
      Promise.all(
        list.map((k) => {
          const id = ptyRef.current(k)
          return id == null ? null : ipc.claudeTabAccount(id).catch(() => null)
        }),
      ),
    ])
    // Sem mudança, mantém os mesmos objetos: a lateral e a barra não redesenham a cada consulta.
    if (next) {
      const sig = JSON.stringify(next)
      if (sig !== lastData.current) {
        lastData.current = sig
        setData(next)
      }
    }
    const map = new Map<number, string>()
    found.forEach((dir, i) => {
      if (dir) map.set(list[i], dir)
    })
    const sig = [...map].join(',')
    if (sig !== lastDirs.current) {
      lastDirs.current = sig
      setDirs(map)
    }
  }, [])

  // biome-ignore lint/correctness/useExhaustiveDependencies: keyList só dispara a releitura com as abas novas
  useEffect(() => {
    if (!visible) return
    let alive = true
    const tick = () => alive && void read()
    tick()
    const timer = window.setInterval(tick, POLL_MS)
    const off = ipc.onClaudeAccount(tick)
    return () => {
      alive = false
      window.clearInterval(timer)
      void off.then((f) => f())
    }
  }, [visible, keyList, read])

  const marks = useMemo(() => {
    const out = new Map<number, TabAccount>()
    if (!data || data.accounts.length < 2) return out
    for (const [key, dir] of dirs) {
      const at = indexOfDir(data.accounts, dir)
      if (at >= 0) out.set(key, { tone: accountTone(at), name: shortName(data.accounts[at]) })
    }
    return out
  }, [data, dirs])

  const reload = useCallback(() => void read(), [read])
  const set = useCallback((next: ClaudeAccounts) => {
    lastData.current = JSON.stringify(next)
    setData(next)
  }, [])

  return { data, dirs, marks, reload, setData: set }
}
