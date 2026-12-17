import { useEffect, useRef, useState } from 'react'
import { ipc } from '../../lib/ipc'
import { useDocumentVisible } from '../../lib/useDocumentVisible'
import { accountTone, type ClaudeAccounts, indexOfDir, shortName } from './account'

/** A conta muda no `/login` e ao abrir outro `claude`: o mesmo ritmo da barra de título. */
const POLL_MS = 5_000

export interface TabAccount {
  tone: string
  name: string
}

/**
 * Conta do Claude de cada aba com Claude (`keys`), para a borda do cartão na lateral. Vazio com uma conta só:
 * aí a cor não diz nada.
 */
export function useTabAccounts(
  keys: readonly number[],
  ptyOf: (key: number) => number | null | undefined,
): ReadonlyMap<number, TabAccount> {
  const [map, setMap] = useState<ReadonlyMap<number, TabAccount>>(new Map())
  const visible = useDocumentVisible()
  const ptyRef = useRef(ptyOf)
  ptyRef.current = ptyOf
  const last = useRef('')
  const keyList = keys.join(',')

  useEffect(() => {
    const clear = () => {
      if (last.current === '') return
      last.current = ''
      setMap(new Map())
    }
    if (!keyList) return clear()
    if (!visible) return
    const list = keyList.split(',').map(Number)
    let alive = true
    const read = async () => {
      const data: ClaudeAccounts | null = await ipc.claudeAccounts().catch(() => null)
      if (!data || data.accounts.length < 2) return alive && clear()
      const dirs = await Promise.all(
        list.map((k) => {
          const id = ptyRef.current(k)
          return id == null ? null : ipc.claudeTabAccount(id).catch(() => null)
        }),
      )
      const next = new Map<number, TabAccount>()
      dirs.forEach((dir, i) => {
        const at = indexOfDir(data.accounts, dir)
        if (at >= 0) next.set(list[i], { tone: accountTone(at), name: shortName(data.accounts[at]) })
      })
      // Sem mudança, mantém o mesmo Map: a lateral não redesenha a cada consulta.
      const sig = [...next].map(([k, a]) => `${k}:${a.tone}`).join(',')
      if (alive && sig !== last.current) {
        last.current = sig
        setMap(next)
      }
    }
    void read()
    const timer = window.setInterval(read, POLL_MS)
    const off = ipc.onClaudeAccount(() => void read())
    return () => {
      alive = false
      window.clearInterval(timer)
      void off.then((f) => f())
    }
  }, [visible, keyList])

  return map
}
