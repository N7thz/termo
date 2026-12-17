/** Agente gerente das sessões (arquivo em ~/.claude/agents/sessoes.md), aberto pelo botão "Gerente" das Sessões. */
export const SESSIONS_AGENT = 'sessoes'
/** Nome padrão da aba do Gerente. */
export const MANAGER_TITLE = 'skynet'

/** A aba abriu o Claude com o agente gerente (`--agent sessoes`). */
export const isManagerLaunch = (l: { args: readonly string[] } | undefined) =>
  !!l && l.args.some((a, i) => a === '--agent' && l.args[i + 1] === SESSIONS_AGENT)

/** A aba aberta que já é o Gerente, se houver. */
export function openManagerKey(
  launches: ReadonlyMap<number, { args: readonly string[] }>,
  tabs: readonly { key: number }[],
): number | null {
  const open = new Set(tabs.map((t) => t.key))
  const found = [...launches].find(
    ([key, l]) => open.has(key) && l.args[0] === '--agent' && l.args[1] === SESSIONS_AGENT,
  )
  return found ? found[0] : null
}

/** O pedido ao Gerente para mandar um recado a outra sessão. */
export const recadoPrompt = (name: string, text: string) =>
  `Mande este recado para a sessão ${name}, com SendMessage, e me mostre a resposta quando ela vier. Recado: ${text.replace(/\s*\n\s*/g, ' ')}`
