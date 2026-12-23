/**
 * Decide onde um link abre: no painel do Termo, num navegador ou perguntando (menu "Abrir com").
 * Quem tem um link chama `openLink`; o `BrowserPanel` e o `OpenWithMenu` assinam os pedidos.
 */
import { ipc } from '../../lib/ipc'
import { errorText, toast } from '../../lib/toast'
import type { LinkApp } from '../../shared/types'

export interface LinkRequest {
  url: string
  /** Muda a cada pedido, para reabrir o mesmo endereço. */
  id: number
}

let preferred: LinkApp = 'ask'
let nextId = 1
let openPanel: ((req: LinkRequest) => void) | null = null
let askWhere: ((url: string) => void) | null = null

/** O destino do clique: `choose` (Ctrl+clique) sempre pergunta; sem painel ou menu na tela, o navegador padrão. */
export function resolveApp(app: LinkApp, choose: boolean, hasPanel: boolean, hasMenu: boolean): LinkApp {
  const chosen = choose ? 'ask' : app
  if ((chosen === 'ask' && !hasMenu) || (chosen === 'panel' && !hasPanel)) return 'browser'
  return chosen
}

export function openLink(url: string, choose = false) {
  openLinkIn(url, resolveApp(preferred, choose, openPanel !== null, askWhere !== null))
}

export function openLinkIn(url: string, app: LinkApp) {
  if (app === 'ask') askWhere?.(url)
  else if (app === 'panel') openPanel?.({ url, id: nextId++ })
  else void openOutside(url, app)
}

async function openOutside(url: string, app: LinkApp) {
  if (app.startsWith('app:')) {
    try {
      return await ipc.openUrl(url, app.slice(4))
    } catch (err) {
      toast.warning('Não deu para abrir no navegador escolhido', {
        description: `${errorText(err)}. Abrindo no navegador padrão.`,
      })
    }
  }
  await ipc.openUrl(url).catch((err) => toast.error('Não deu para abrir o link', { description: errorText(err) }))
}

/** Usado pelo painel: recebe os links que abrem nele. */
export function connectPanel(onRequest: (req: LinkRequest) => void) {
  openPanel = onRequest
  return () => {
    openPanel = null
  }
}

/** Usado pelo menu "Abrir com": recebe os links em que é preciso perguntar. */
export function connectMenu(onAsk: (url: string) => void) {
  askWhere = onAsk
  return () => {
    askWhere = null
  }
}

export function setLinkApp(value: LinkApp) {
  preferred = value
}
