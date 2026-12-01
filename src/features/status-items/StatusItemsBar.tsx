import { Button } from '@ui-sdk/react/button'
import { useCallback, useEffect, useRef, useState } from 'react'
import { ipc } from '../../lib/ipc'
import { ICONS } from './icons'
import { type StatusItem, visibleItems } from './statusItems'

interface Props {
  items: readonly StatusItem[]
  /** Pasta da aba ativa: filtra os itens e é onde o comando roda. */
  cwd: string | null
  /** Classe do botão (o mesmo item da barra inferior). */
  className: string
  /** Roda o comando do clique na aba ativa; ausente quando ela não é um shell. */
  onRun?: (command: string) => void
}

type Result = { kind: 'loading' } | { kind: 'ok'; text: string } | { kind: 'error'; message: string }

/** Itens próprios da barra inferior, cada um relido no seu intervalo enquanto a janela está à vista. */
export function StatusItems({ items, cwd, className, onRun }: Props) {
  return visibleItems(items, cwd).map((item) => (
    <Item
      // Comando ou pasta novos: o resultado antigo não vale.
      key={`${item.id}\n${item.command}\n${cwd ?? ''}`}
      item={item}
      cwd={cwd}
      className={className}
      onRun={onRun}
    />
  ))
}

function Item({ item, cwd, className, onRun }: Omit<Props, 'items'> & { item: StatusItem }) {
  const [result, setResult] = useState<Result>({ kind: 'loading' })
  const running = useRef(false)
  const alive = useRef(true)

  const refresh = useCallback(() => {
    // Escondida ou minimizada não roda nada (modo leve); nem por cima de uma execução em andamento.
    if (document.hidden || running.current) return
    running.current = true
    ipc
      .statusItemRun(item.id, cwd)
      .then(
        (text) => text != null && alive.current && setResult({ kind: 'ok', text }),
        (err) => alive.current && setResult({ kind: 'error', message: String(err) }),
      )
      .finally(() => {
        running.current = false
      })
  }, [item.id, cwd])

  useEffect(() => {
    alive.current = true
    refresh()
    let timer = window.setInterval(refresh, item.intervalSecs * 1000)
    const onVisible = () => {
      window.clearInterval(timer)
      if (document.hidden) return
      refresh()
      timer = window.setInterval(refresh, item.intervalSecs * 1000)
    }
    document.addEventListener('visibilitychange', onVisible)
    return () => {
      alive.current = false
      window.clearInterval(timer)
      document.removeEventListener('visibilitychange', onVisible)
    }
  }, [refresh, item.intervalSecs])

  const Icon = ICONS[item.icon]?.icon
  const value = result.kind === 'ok' ? result.text || '(vazio)' : result.kind === 'error' ? 'erro' : '…'
  const click = item.clickCommand && onRun
  return (
    <Button
      className={`${className} max-w-[22em] flex-none`}
      title={[
        result.kind === 'error' ? `Erro: ${result.message}` : value,
        item.command,
        click ? `Clique roda: ${item.clickCommand}` : 'Clique para atualizar',
      ].join('\n')}
      aria-label={`${item.label || item.command}: ${value}`}
      onClick={() => {
        if (click) onRun(item.clickCommand)
        else refresh()
      }}
    >
      {Icon && <Icon aria-hidden size={13} className="flex-none" />}
      {item.label && <span className="flex-none">{item.label}</span>}
      <span className={`min-w-0 truncate ${result.kind === 'error' ? 'text-(--tone-red)' : 'text-text'}`}>{value}</span>
    </Button>
  )
}
