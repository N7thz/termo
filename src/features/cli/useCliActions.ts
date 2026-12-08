import { useEffect, useRef } from 'react'
import { ipc } from '../../lib/ipc'
import { errorText, toast } from '../../lib/toast'
import type { Settings } from '../../shared/types'
import { continueInAccount } from '../claude-account/handoff'
import { planCliImport } from '../config-io/configFile'
import type { TerminalActions } from '../context-menu/types'
import type { TabsState } from '../tabs/tabs'
import { viewerStore } from '../viewer/store'
import {
  type CliAction,
  type CliReply,
  type CliRequest,
  type CliTab,
  type Deferred,
  fail,
  formatTabs,
  ok,
  resolveTab,
} from './cli'

/** Onde entra a aba nova: perfil e posição de quem chamou, e o grupo (o id ou, vindo do `--grupo`, o nome). */
export interface TabPlace {
  profile?: string
  after?: number
  group?: string
  groupName?: string
  /** Aba que pediu a nova (veja `Tab.parent`). */
  parent?: number
}

export interface CliContext {
  /** Estado atual das abas (lido na hora, não o do último render). */
  state: () => TabsState
  /** Pasta atual da aba (a do prompt), se já se sabe. */
  tabCwd: (key: number) => string | null
  /** Aba de shell nova; `command` roda no primeiro prompt; `splitWith` abre dividida com ela. */
  openShell: (opts: { cwd: string; shellId?: string; command?: string; splitWith?: number; place: TabPlace }) => void
  /** Aba do Claude Code nova; `prompt` vai quando ele ficar pronto. */
  openClaude: (cwd: string, prompt: string | null, place: TabPlace) => void
  activate: (key: number) => void
  close: (key: number) => void
  actions: (key: number) => TerminalActions | undefined
  /** Nome mostrado da aba (o dado ou o automático). */
  tabName: (key: number) => string
  rename: (key: number, label: string | null) => void
  /** Troca a nota da aba (`null` apaga); `append` junta uma linha no fim. */
  setNote: (key: number, note: string | null, append: boolean) => void
  /** Sessão do Claude da aba (id e nome de recado), para achar a aba por eles. */
  sessionOf?: (key: number) => { id: string; name: string | null } | null
  /** Configurações atuais (lidas na hora). */
  settings: () => Settings
  /** Grava pelo `settings_set` e atualiza a interface; falha se o Rust recusar. */
  applySettings: (patch: Partial<Settings>) => Promise<unknown>
}

const nextFrame = () => new Promise<void>((resolve) => requestAnimationFrame(() => resolve()))

/** Espera a aba nova entrar no estado, para o próximo pedido não reaproveitar o mesmo número. */
async function waitForTab(ctx: CliContext, key: number) {
  const until = Date.now() + 2000
  while (ctx.state().nextKey <= key && Date.now() < until) await nextFrame()
}

function listTabs(ctx: CliContext): CliTab[] {
  return ctx.state().tabs.map((t) => ({
    key: t.key,
    kind: t.kind,
    title: ctx.tabName(t.key),
    label: t.label ?? null,
    profile: t.profile,
    cwd: ctx.tabCwd(t.key) ?? t.cwd ?? null,
    session: ctx.sessionOf?.(t.key)?.id ?? null,
    sessionName: ctx.sessionOf?.(t.key)?.name ?? null,
  }))
}

/** Aba do pedido: a referência (`--tab`), senão a do terminal `pty`, senão a ativa. */
function target(ctx: CliContext, ref: string | null, pty: number | null = null): { key: number } | { error: string } {
  if (ref != null) return resolveTab(listTabs(ctx), ref)
  if (pty != null) {
    const own = ctx.state().tabs.find((t) => ctx.actions(t.key)?.ptyId?.() === pty)
    if (own) return { key: own.key }
  }
  const active = ctx.state().active
  return active != null ? { key: active } : { error: 'nenhuma aba ativa' }
}

/**
 * Aba nova pedida de dentro de um terminal do Termo (`pty`): entra logo depois da aba que pediu, no perfil e no
 * grupo dela. Com `--grupo`, o grupo é o do nome (criado se faltar).
 */
export function placeFor(
  ctx: Pick<CliContext, 'state' | 'actions'>,
  pty: number | null,
  groupName: string | null,
): TabPlace {
  const from = pty == null ? undefined : ctx.state().tabs.find((t) => ctx.actions(t.key)?.ptyId?.() === pty)
  const place: TabPlace = {}
  if (from) {
    place.profile = from.profile
    place.after = from.key
    place.parent = from.key
    if (from.group) place.group = from.group
  }
  if (groupName?.trim()) {
    place.groupName = groupName.trim()
    delete place.group
  }
  return place
}

async function perform(ctx: CliContext, a: CliAction): Promise<CliReply | Deferred> {
  const s = ctx.state()
  switch (a.type) {
    case 'open':
    case 'run':
    case 'claude': {
      const key = s.nextKey
      const splitWith = a.type !== 'claude' && a.split && s.active != null ? s.active : undefined
      const place = placeFor(ctx, a.pty ?? null, a.group ?? null)
      if (a.type === 'open') ctx.openShell({ cwd: a.cwd, shellId: a.shell ?? undefined, splitWith, place })
      else if (a.type === 'run') ctx.openShell({ cwd: a.cwd, command: a.command, splitWith, place })
      else ctx.openClaude(a.cwd, a.prompt, place)
      await waitForTab(ctx, key)
      return ctx.state().tabs.some((t) => t.key === key) ? ok(`aba ${key}`) : fail('a aba não abriu')
    }
    case 'tabs':
      return ok(formatTabs(listTabs(ctx), s.active, a.json))
    case 'send': {
      const t = target(ctx, a.tab)
      if ('error' in t) return fail(t.error)
      const actions = ctx.actions(t.key)
      const write = a.enter ? actions?.sendText : actions?.pasteText
      if (!write) return fail(`a aba ${t.key} não aceita texto`)
      write(a.text)
      return ok()
    }
    case 'focus': {
      if (a.tab == null) return ok()
      const t = target(ctx, a.tab)
      if ('error' in t) return fail(t.error)
      ctx.activate(t.key)
      return ok()
    }
    case 'close': {
      const t = target(ctx, a.tab)
      if ('error' in t) return fail(t.error)
      ctx.close(t.key)
      return ok()
    }
    case 'title': {
      const t = target(ctx, a.tab, a.pty)
      if ('error' in t) return fail(t.error)
      ctx.rename(t.key, a.label)
      return ok()
    }
    case 'note': {
      const t = target(ctx, a.tab, a.pty)
      if ('error' in t) return fail(t.error)
      if (a.text == null && !a.clear) return ok(s.tabs.find((x) => x.key === t.key)?.note ?? '')
      ctx.setNote(t.key, a.clear ? null : a.text, a.append)
      return ok()
    }
    case 'accountContinue': {
      const t = target(ctx, a.tab, a.pty)
      if ('error' in t) return fail(t.error)
      // Com o resumo da conta atual a resposta demoraria minutos: o resultado aparece no aviso da janela.
      if (a.here) {
        continueInAccount(ctx, t.key, a.dir, 'here').then(
          (msg) => toast.success('Sessão continuando na outra conta', { description: msg }),
          (e) => toast.error('Não foi possível continuar a sessão', { description: errorText(e) }),
        )
        return ok('pedindo o resumo ao Claude da aba; a aba nova abre quando ele chegar (ou em até 3 min)')
      }
      try {
        return ok(await continueInAccount(ctx, t.key, a.dir, 'new'))
      } catch (e) {
        return fail(errorText(e))
      }
    }
    case 'diff':
    case 'edit': {
      // Na aba de quem chamou (ou na ativa), trazida para a frente.
      const t = target(ctx, null, a.pty ?? null)
      const tab = 'error' in t ? null : t.key
      if (tab != null) ctx.activate(tab)
      if (a.type === 'diff') {
        viewerStore.open({ kind: 'diff', left: a.left, right: a.right }, tab)
        return ok()
      }
      if (!a.wait) {
        viewerStore.open({ kind: 'edit', path: a.path }, tab)
        return ok()
      }
      return {
        later: new Promise<CliReply>((resolve) => {
          viewerStore.open({ kind: 'edit', path: a.path, done: (error) => resolve(error ? fail(error) : ok()) }, tab)
        }),
      }
    }
    case 'configImport': {
      if (!a.file) return fail('o arquivo não foi lido')
      const plan = planCliImport(a.file, ctx.settings(), { sections: a.sections, keepMissing: a.keepMissing })
      if (Object.keys(plan.patch).length === 0) return ok(`${plan.report}\nnada para importar: já está assim`)
      if (a.dryRun) return ok(`${plan.report}\nnada foi aplicado (--dry-run)`)
      await ctx.applySettings(plan.patch)
      return ok(`${plan.report}\nimportado`)
    }
  }
}

/**
 * Fila dos pedidos: um de cada vez, na ordem em que chegam. A resposta que fica para depois (`later`)
 * avisa o Rust com `hold` e não prende a fila.
 */
export function cliQueue(
  ctx: () => CliContext,
  reply: (id: number, r: CliReply & { hold?: boolean }) => Promise<unknown>,
) {
  let queue = Promise.resolve()
  return ({ id, ...action }: CliRequest) => {
    queue = queue.then(async () => {
      try {
        const result = await perform(ctx(), action as CliAction)
        if ('later' in result) {
          await reply(id, { ...ok(), hold: true })
          void result.later.then((r) => reply(id, r))
        } else await reply(id, result)
      } catch (err) {
        await reply(id, fail(String(err)))
      }
    })
    return queue
  }
}

/**
 * Executa os pedidos do `termo` (evento `cli-action`, só na janela principal) um de cada vez e
 * devolve a resposta ao Rust pelo `cli_reply`.
 */
export function useCliActions(ctx: CliContext, enabled: boolean) {
  const ctxRef = useRef(ctx)
  ctxRef.current = ctx
  useEffect(() => {
    if (!enabled) return
    let unlisten: (() => void) | undefined
    let gone = false
    const run = cliQueue(
      () => ctxRef.current,
      // Sem resposta, o próprio `termo` desiste por tempo e diz isso no terminal de quem chamou.
      (id, r) => ipc.cliReply(id, r).catch(() => undefined),
    )
    void ipc
      .onCliAction(run)
      .then((fn) => {
        if (gone) fn()
        else unlisten = fn
      })
      .catch(() => undefined)
    return () => {
      gone = true
      unlisten?.()
    }
  }, [enabled])
}

/** "Instalar o comando termo no PATH" (paleta): o resultado aparece como aviso na janela. */
export async function installCliOnPath() {
  try {
    const added = await ipc.cliInstallPath()
    if (added)
      toast.success('Comando termo instalado', {
        description: 'Abra um terminal novo e use termo . / termo run / termo tabs (termo help mostra tudo).',
      })
    else toast.info('O termo já está no PATH', { description: 'Rode termo help num terminal.' })
  } catch (err) {
    toast.error('Não deu para instalar o comando termo', { description: errorText(err) })
  }
}
