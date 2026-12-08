/**
 * Continuar a sessão do Claude de uma aba em outra conta: troca a conta, abre uma aba nova do Claude (que já sai na
 * conta nova) na mesma pasta, com uma primeira mensagem que leva ao histórico da sessão antiga. A mensagem também
 * vai para a área de transferência, por garantia.
 *
 * Dois jeitos de resumir:
 * - `new`: o Claude da conta nova lê a conversa antiga (`.jsonl`) e resume. Funciona mesmo com a conta antiga
 *   sem limite, que é o motivo mais comum da troca;
 * - `here`: antes, o Claude da aba (conta antiga) escreve o resumo; ele vai inteiro na mensagem. Se ele não
 *   responder a tempo (limite, erro), cai no `new`.
 */
import { ipc } from '../../lib/ipc'
import { errorText, toast } from '../../lib/toast'
import type { CliContext, TabPlace } from '../cli/useCliActions'

export type HandoffMode = 'new' | 'here'

export interface Handoff {
  transcript: string
  accountDir: string
  cwd: string | null
  state: string | null
  lastReply: string | null
  lastReplyAt: string | null
}

/** Pedido ao Claude da aba antiga (uma mensagem só, colada de uma vez). */
export const SUMMARY_PROMPT = [
  'Vou continuar esta sessão em outra conta do Claude, numa conversa nova que não verá este histórico.',
  'Escreva agora um resumo para passar o trabalho adiante, em até 3000 caracteres, em texto corrido e listas',
  'curtas: objetivo, o que já foi feito (arquivos e decisões), estado atual, o que falta e cuidados.',
  'Não use ferramentas nem mude nada; só responda com o resumo.',
].join(' ')

/** Primeira mensagem da aba nova. */
export function continuePrompt(h: Pick<Handoff, 'transcript'>, summary: string | null): string {
  const history = `O histórico completo da sessão anterior está em ${h.transcript} (JSONL do Claude Code; pode ser grande: leia só o necessário, de preferência o fim).`
  if (summary?.trim()) {
    return [
      'Continue o trabalho de uma sessão anterior do Claude, feita em outra conta. Resumo dela:',
      '',
      summary.trim(),
      '',
      history,
      'Confira o estado atual dos arquivos antes de seguir e me diga em uma linha onde vai continuar.',
    ].join('\n')
  }
  return [
    'Continue o trabalho de uma sessão anterior do Claude, feita em outra conta.',
    history,
    'Leia esse histórico, resuma para mim em poucas linhas o objetivo, o que já foi feito e o que falta, confira o',
    'estado atual dos arquivos e siga de onde parou.',
  ].join(' ')
}

/** A resposta nova chegou e o turno acabou? `before` é o `lastReplyAt` de antes do pedido. */
export function replyReady(h: Handoff | null, before: string | null, sentAt: number): string | null {
  if (!h?.lastReply || !h.lastReplyAt || h.lastReplyAt === before) return null
  if (h.state !== 'done' && h.state !== 'idle' && h.state !== 'notification') return null
  const at = Date.parse(h.lastReplyAt)
  // Relógios do hook e do app podem diferir um pouco: aceita uma folga de 5 s.
  if (Number.isFinite(at) && at < sentAt - 5000) return null
  return h.lastReply
}

const POLL_MS = 1500
const SUMMARY_TIMEOUT_MS = 3 * 60_000

const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms))

/** Espera o resumo pedido à conta antiga; `null` se não veio a tempo. */
async function askSummary(ctx: Pick<CliContext, 'actions'>, key: number, pty: number, h: Handoff) {
  const send = ctx.actions(key)?.sendText
  if (!send) return null
  if (h.state === 'thinking' || h.state === 'working' || h.state === 'blocked') return null
  const sentAt = Date.now()
  send(SUMMARY_PROMPT)
  const until = sentAt + SUMMARY_TIMEOUT_MS
  while (Date.now() < until) {
    await sleep(POLL_MS)
    const now = await ipc.claudeHandoff(pty).catch(() => null)
    const reply = replyReady(now, h.lastReplyAt, sentAt)
    if (reply) return reply
  }
  return null
}

export type HandoffContext = Pick<CliContext, 'state' | 'actions' | 'openClaude' | 'tabCwd'>

/**
 * Faz a troca e abre a aba nova. Devolve o texto para a resposta do `termo conta --continuar`; lança com a
 * mensagem de erro.
 */
export async function continueInAccount(
  ctx: HandoffContext,
  key: number,
  dir: string,
  mode: HandoffMode,
): Promise<string> {
  const tab = ctx.state().tabs.find((t) => t.key === key)
  const pty = ctx.actions(key)?.ptyId?.()
  if (!tab || pty == null) throw new Error('aba não encontrada')
  const h = await ipc.claudeHandoff(pty)
  if (!h) throw new Error('esta aba não tem uma sessão do Claude')

  let summary: string | null = null
  if (mode === 'here') {
    const wait = toast.info('Pedindo o resumo à conta atual…', { duration: SUMMARY_TIMEOUT_MS })
    summary = await askSummary(ctx, key, pty, h)
    toast.dismiss(wait)
    if (!summary) toast.warning('O resumo não veio; a conta nova vai ler o histórico')
  }

  const accounts = await ipc.setClaudeAccount(dir)
  const prompt = continuePrompt(h, summary)
  await ipc.writeClipboard(prompt).catch(() => {})
  const cwd = h.cwd ?? ctx.tabCwd(key) ?? tab.cwd ?? ''
  const place: TabPlace = { profile: tab.profile, after: key, parent: key }
  if (tab.group) place.group = tab.group
  ctx.openClaude(cwd, prompt, place)
  const acc = accounts.accounts.find((a) => a.dir === accounts.active)
  const name = acc ? acc.email || acc.name : dir
  return `sessão continuando em ${name}${summary ? ' (com o resumo da conta anterior)' : ''}; a mensagem também foi copiada`
}

/** Versão para a interface: avisa o resultado com um toast. */
export function continueWithToast(ctx: HandoffContext, key: number, dir: string, mode: HandoffMode) {
  continueInAccount(ctx, key, dir, mode).then(
    (msg) => toast.success('Sessão continuando na outra conta', { description: msg }),
    (e) => toast.error('Não foi possível continuar a sessão', { description: errorText(e) }),
  )
}
