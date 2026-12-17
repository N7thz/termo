import { ipc } from '../../lib/ipc'

/** Respostas mais novas que isto são reaproveitadas. */
const FRESH_MS = 5_000

let last: { at: number; value: Promise<unknown> } | null = null

/**
 * `ipc.coordAgents()` compartilhado: o indicador de Sessões e a central de avisos consultam no mesmo ritmo (e os dois
 * ao voltar a janela); quem chega logo depois da outra leva a mesma resposta, e o painel do coord recebe um pedido só.
 */
export function coordAgentsShared(now = Date.now()): Promise<unknown> {
  if (last && now - last.at < FRESH_MS) return last.value
  const value = ipc.coordAgents()
  last = { at: now, value }
  // Falha não fica guardada: a próxima consulta tenta de novo.
  value.catch(() => {
    if (last?.value === value) last = null
  })
  return value
}
