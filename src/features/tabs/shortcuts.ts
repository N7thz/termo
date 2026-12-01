import { comboFromEvent } from '../settings/hotkey'

export type TabNumber = 1 | 2 | 3 | 4 | 5 | 6 | 7 | 8
export type ProfileNumber = 1 | 2 | 3 | 4 | 5 | 6 | 7 | 8 | 9

export type AppAction =
  | 'inbox'
  | 'new-shell'
  | 'new-claude'
  | 'duplicate-tab'
  | 'split-tab'
  | 'split-down'
  | 'focus-left'
  | 'focus-right'
  | 'focus-up'
  | 'focus-down'
  | 'zoom-pane'
  | 'broadcast'
  | 'close-tab'
  | 'next-tab'
  | 'prev-tab'
  | 'move-tab-left'
  | 'move-tab-right'
  | `tab-${TabNumber}`
  | 'last-tab'
  | 'font-up'
  | 'font-down'
  | 'font-reset'
  | 'themes'
  | 'settings'
  | 'sessions'
  | 'code-review'
  | 'problems'
  | 'new-window'
  | 'fullscreen'
  | 'shortcuts'
  | 'palette'
  | 'workflows'
  | 'toggle-sidebar'
  | 'collapse-sidebar'
  | `profile-${ProfileNumber}`
  | 'next-profile'
  | 'prev-profile'

export type ShortcutGroup = 'Abas' | 'Perfis' | 'Terminal' | 'Janela'

export interface Shortcut {
  group: ShortcutGroup
  label: string
  /** Teclas como o UI SDK escreve (`mod+shift+t`), formatadas para a plataforma na hora de mostrar. */
  keys: readonly string[]
  /** Sem `action`: o atalho é do terminal (TerminalView) e só aparece na folha de atalhos. */
  action?: AppAction
  match?: (e: KeyboardEvent) => boolean
}

const key = (e: KeyboardEvent) => e.key.toLowerCase()
// AltGr chega como Ctrl+Alt no Windows: sem exigir !alt, AltGr+2 (²) viraria atalho.
const ctrl = (e: KeyboardEvent) => e.ctrlKey && !e.altKey && !e.metaKey
const ctrlOnly = (e: KeyboardEvent) => ctrl(e) && !e.shiftKey
const ctrlShift = (e: KeyboardEvent) => ctrl(e) && e.shiftKey
const altShift = (e: KeyboardEvent) => e.altKey && e.shiftKey && !e.ctrlKey && !e.metaKey
const altOnly = (e: KeyboardEvent) => e.altKey && !e.shiftKey && !e.ctrlKey && !e.metaKey
const plain = (e: KeyboardEvent) => !e.ctrlKey && !e.altKey && !e.shiftKey && !e.metaKey
// Ctrl+Alt de verdade. O AltGr do ABNT2 também chega como Ctrl+Alt (AltGr+2 = ²), mas com o estado AltGraph ligado.
const altGr = (e: KeyboardEvent) => typeof e.getModifierState === 'function' && e.getModifierState('AltGraph')
const ctrlAlt = (e: KeyboardEvent) => e.ctrlKey && e.altKey && !e.shiftKey && !e.metaKey && !altGr(e)
// Dígitos pela tecla física: com Shift ou em AZERTY o `key` não é o número.
const digit = (e: KeyboardEvent, n: number) => e.code === `Digit${n}` || e.code === `Numpad${n}` || e.key === String(n)

const goToTab = (n: TabNumber): Shortcut => ({
  group: 'Abas',
  label: `Ir para a aba ${n}`,
  keys: [`mod+${n}`],
  action: `tab-${n}`,
  match: (e) => ctrlOnly(e) && digit(e, n),
})

const goToProfile = (n: ProfileNumber): Shortcut => ({
  group: 'Perfis',
  label: `Ir para o perfil ${n}`,
  keys: [`mod+alt+${n}`],
  action: `profile-${n}`,
  match: (e) => ctrlAlt(e) && (e.code === `Digit${n}` || e.code === `Numpad${n}`),
})

export const SHORTCUTS: readonly Shortcut[] = [
  {
    group: 'Abas',
    label: 'Nova aba',
    keys: ['mod+shift+t'],
    action: 'new-shell',
    match: (e) => ctrlShift(e) && key(e) === 't',
  },
  {
    group: 'Abas',
    label: 'Nova aba com Claude Code',
    keys: ['mod+shift+k'],
    action: 'new-claude',
    match: (e) => ctrlShift(e) && key(e) === 'k',
  },
  {
    group: 'Abas',
    label: 'Duplicar aba',
    keys: ['mod+shift+d'],
    action: 'duplicate-tab',
    match: (e) => ctrlShift(e) && key(e) === 'd',
  },
  {
    group: 'Abas',
    label: 'Dividir: painel novo ao lado',
    keys: ['mod+shift+e', 'alt+shift+='],
    action: 'split-tab',
    // Alt+Shift+= / Alt+Shift+- como no Windows Terminal (pela tecla física: no ABNT2 o `key` muda).
    match: (e) => (ctrlShift(e) && key(e) === 'e') || (altShift(e) && (e.code === 'Equal' || e.code === 'NumpadAdd')),
  },
  {
    group: 'Abas',
    label: 'Dividir: painel novo embaixo',
    keys: ['alt+shift+-'],
    action: 'split-down',
    match: (e) => altShift(e) && (e.code === 'Minus' || e.code === 'NumpadSubtract'),
  },
  ...(
    [
      ['left', 'ArrowLeft', 'esquerda'],
      ['right', 'ArrowRight', 'direita'],
      ['up', 'ArrowUp', 'cima'],
      ['down', 'ArrowDown', 'baixo'],
    ] as const
  ).map(
    ([dir, arrow, name]): Shortcut => ({
      group: 'Abas',
      label: `Ir para o painel da ${name === 'cima' || name === 'baixo' ? `parte de ${name}` : name}`,
      keys: [`alt+${arrow.toLowerCase()}`],
      action: `focus-${dir}`,
      match: (e) => altOnly(e) && e.key === arrow,
    }),
  ),
  {
    group: 'Abas',
    label: 'Ampliar o painel atual da tela dividida (ou voltar)',
    keys: ['mod+shift+enter'],
    action: 'zoom-pane',
    match: (e) => ctrlShift(e) && e.key === 'Enter',
  },
  {
    group: 'Abas',
    label: 'Digitar em vários painéis (grupo ou tela dividida)',
    keys: ['mod+alt+i'],
    action: 'broadcast',
    match: (e) => ctrlAlt(e) && e.code === 'KeyI',
  },
  {
    group: 'Abas',
    label: 'Fechar aba',
    keys: ['mod+shift+w'],
    action: 'close-tab',
    match: (e) => ctrlShift(e) && key(e) === 'w',
  },
  {
    group: 'Abas',
    label: 'Próxima aba',
    keys: ['ctrl+tab', 'ctrl+pagedown'],
    action: 'next-tab',
    match: (e) => (ctrlOnly(e) && key(e) === 'tab') || (ctrlOnly(e) && e.key === 'PageDown'),
  },
  {
    group: 'Abas',
    label: 'Aba anterior',
    keys: ['ctrl+shift+tab', 'ctrl+pageup'],
    action: 'prev-tab',
    match: (e) => (ctrlShift(e) && key(e) === 'tab') || (ctrlOnly(e) && e.key === 'PageUp'),
  },
  {
    group: 'Abas',
    label: 'Mover aba para a esquerda',
    keys: ['ctrl+shift+pageup'],
    action: 'move-tab-left',
    match: (e) => ctrlShift(e) && e.key === 'PageUp',
  },
  {
    group: 'Abas',
    label: 'Mover aba para a direita',
    keys: ['ctrl+shift+pagedown'],
    action: 'move-tab-right',
    match: (e) => ctrlShift(e) && e.key === 'PageDown',
  },
  ...([1, 2, 3, 4, 5, 6, 7, 8] as const).map(goToTab),
  {
    group: 'Abas',
    label: 'Ir para a última aba',
    keys: ['mod+9'],
    action: 'last-tab',
    match: (e) => ctrlOnly(e) && digit(e, 9),
  },
  ...([1, 2, 3, 4, 5, 6, 7, 8, 9] as const).map(goToProfile),
  {
    group: 'Perfis',
    label: 'Próximo perfil',
    keys: ['mod+alt+arrowright'],
    action: 'next-profile',
    match: (e) => ctrlAlt(e) && e.key === 'ArrowRight',
  },
  {
    group: 'Perfis',
    label: 'Perfil anterior',
    keys: ['mod+alt+arrowleft'],
    action: 'prev-profile',
    match: (e) => ctrlAlt(e) && e.key === 'ArrowLeft',
  },
  { group: 'Terminal', label: 'Copiar a seleção', keys: ['mod+shift+c', 'mod+c'] },
  { group: 'Terminal', label: 'Colar', keys: ['mod+v'] },
  { group: 'Terminal', label: 'Buscar na saída', keys: ['mod+shift+f'] },
  {
    group: 'Terminal',
    label: 'Seleção rápida: copiar URL, caminho, hash ou número da tela',
    keys: ['mod+shift+space'],
  },
  { group: 'Terminal', label: 'Modo de cópia: selecionar pelo teclado (hjkl, w/b, v, y)', keys: ['mod+shift+x'] },
  {
    group: 'Terminal',
    label: 'Marcar ou desmarcar a linha (sob o mouse, a seleção ou a última da saída)',
    keys: ['mod+alt+k'],
  },
  { group: 'Terminal', label: 'Ir ao marcador anterior / próximo', keys: ['mod+alt+j', 'mod+alt+l'] },
  { group: 'Terminal', label: 'Buscar no histórico de comandos', keys: ['ctrl+r'] },
  { group: 'Terminal', label: 'Executar a sugestão de pasta 1 a 9', keys: ['alt+1'] },
  { group: 'Terminal', label: 'Ir para a lista de sugestões', keys: ['alt+arrowdown'] },
  {
    group: 'Janela',
    label: 'Aumentar a fonte',
    keys: ['mod+='],
    action: 'font-up',
    match: (e) => ctrl(e) && (e.key === '=' || e.key === '+' || e.code === 'NumpadAdd'),
  },
  {
    group: 'Janela',
    label: 'Diminuir a fonte',
    keys: ['mod+-'],
    action: 'font-down',
    match: (e) => ctrl(e) && (e.key === '-' || e.code === 'NumpadSubtract'),
  },
  {
    group: 'Janela',
    label: 'Tamanho padrão da fonte',
    keys: ['mod+0'],
    action: 'font-reset',
    match: (e) => ctrlOnly(e) && digit(e, 0),
  },
  {
    group: 'Janela',
    label: 'Temas',
    keys: ['mod+shift+,'],
    action: 'themes',
    // Pela tecla física: com Shift o `key` vira "<" em vários layouts.
    match: (e) => ctrlShift(e) && e.code === 'Comma',
  },
  {
    group: 'Janela',
    label: 'Configurações',
    keys: ['mod+,'],
    action: 'settings',
    match: (e) => ctrlOnly(e) && e.code === 'Comma',
  },
  {
    group: 'Janela',
    label: 'Sessões do Claude Code',
    keys: ['mod+shift+a'],
    action: 'sessions',
    match: (e) => ctrlShift(e) && key(e) === 'a',
  },
  {
    group: 'Janela',
    label: 'Central de avisos',
    keys: ['mod+shift+o'],
    action: 'inbox',
    match: (e) => ctrlShift(e) && key(e) === 'o',
  },
  {
    group: 'Janela',
    label: 'Revisão de código',
    keys: ['mod+shift+g'],
    action: 'code-review',
    match: (e) => ctrlShift(e) && key(e) === 'g',
  },
  {
    group: 'Janela',
    label: 'Problemas (erros e avisos da saída)',
    keys: ['mod+shift+m'],
    action: 'problems',
    match: (e) => ctrlShift(e) && key(e) === 'm',
  },
  {
    group: 'Janela',
    label: 'Nova janela',
    keys: ['mod+shift+n'],
    action: 'new-window',
    match: (e) => ctrlShift(e) && key(e) === 'n',
  },
  {
    group: 'Janela',
    label: 'Busca geral (abas, pastas, arquivos)',
    keys: ['mod+shift+p'],
    action: 'palette',
    match: (e) => ctrlShift(e) && key(e) === 'p',
  },
  {
    group: 'Janela',
    label: 'Workflows (comandos salvos com parâmetros)',
    keys: ['mod+shift+r'],
    action: 'workflows',
    match: (e) => ctrlShift(e) && key(e) === 'r',
  },
  {
    group: 'Janela',
    label: 'Mostrar/ocultar abas na lateral',
    keys: ['mod+shift+b'],
    action: 'toggle-sidebar',
    match: (e) => ctrlShift(e) && key(e) === 'b',
  },
  {
    group: 'Janela',
    label: 'Minimizar/expandir a lateral',
    keys: ['mod+alt+b'],
    action: 'collapse-sidebar',
    match: (e) => ctrlAlt(e) && e.code === 'KeyB',
  },
  {
    group: 'Janela',
    label: 'Tela cheia',
    keys: ['f11'],
    action: 'fullscreen',
    match: (e) => plain(e) && e.key === 'F11',
  },
  {
    group: 'Janela',
    label: 'Mostrar os atalhos',
    keys: ['mod+shift+/', 'f1'],
    action: 'shortcuts',
    // No ABNT2 a barra fica na tecla IntlRo; nos outros, em Slash.
    match: (e) =>
      (ctrlShift(e) && (e.code === 'Slash' || e.code === 'IntlRo' || e.key === '?')) || (plain(e) && e.key === 'F1'),
  },
]

export const SHORTCUT_GROUPS: readonly ShortcutGroup[] = ['Abas', 'Perfis', 'Terminal', 'Janela']

// ---- Atalhos trocados pela pessoa (Configurações → Atalhos de teclado) ----

/** Ação → combinação no formato do atalho global (`Ctrl+Alt+T`); `''` desliga. Vem de `settings.keybindings`. */
let bindings: Readonly<Record<string, string>> = {}
/** A folha de atalhos está gravando uma combinação: nenhuma ação dispara. */
let recording = false

export function setKeybindings(map: Readonly<Record<string, string>> | undefined) {
  bindings = map ?? {}
}

export function setRecordingShortcut(on: boolean) {
  recording = on
}

const isOverridden = (action: string) => Object.hasOwn(bindings, action)
const ACTIONS = new Set<string>(SHORTCUTS.flatMap((s) => (s.action ? [s.action] : [])))

/** Atalhos do app, no estilo do Warp / Windows Terminal; os trocados valem antes dos padrões. */
export function actionFor(e: KeyboardEvent): AppAction | null {
  if (recording) return null
  const combo = comboFromEvent(e)
  if (combo) {
    const n = normalizeKeys(uiKeys(combo))
    for (const [action, c] of Object.entries(bindings)) {
      if (c && ACTIONS.has(action) && normalizeKeys(uiKeys(c)) === n) return action as AppAction
    }
  }
  for (const s of SHORTCUTS) if (s.action && !isOverridden(s.action) && s.match?.(e)) return s.action
  return null
}

export const isAppShortcut = (e: KeyboardEvent) => actionFor(e) !== null

/** Tecla física (`code`) → tecla no formato do UI SDK. */
const CODE_KEYS: Record<string, string> = {
  Comma: ',',
  Period: '.',
  Slash: '/',
  IntlRo: '/',
  Backslash: '\\',
  Minus: '-',
  Equal: '=',
  Semicolon: ';',
  Quote: "'",
  BracketLeft: '[',
  BracketRight: ']',
  Backquote: '`',
}
const MOD_KEYS: Record<string, string> = { Ctrl: 'mod', Alt: 'alt', Shift: 'shift', Super: 'meta' }

/** `Ctrl+Shift+Comma` → `mod+shift+,` (o formato das dicas de atalho do UI SDK). */
export function uiKeys(combo: string): string {
  const parts = combo.split('+')
  const last = parts.pop() ?? ''
  const mods = parts.map((m) => MOD_KEYS[m] ?? m.toLowerCase())
  return [...mods, CODE_KEYS[last] ?? last.toLowerCase()].join('+')
}

/** Mesma combinação com os modificadores em qualquer ordem (`shift+mod+t` = `mod+shift+t`). */
export function normalizeKeys(keys: string): string {
  const parts = keys.toLowerCase().split('+')
  const last = parts.pop() ?? ''
  return [...parts.sort(), last].join('+')
}

/** Teclas que valem agora para o atalho: as trocadas (vazio se desligado) ou as padrão. */
export function effectiveKeys(s: Shortcut): readonly string[] {
  if (!s.action || !isOverridden(s.action)) return s.keys
  const c = bindings[s.action]
  return c ? [uiKeys(c)] : []
}

/** O primeiro atalho de uma ação, no formato do UI SDK, para dicas em menus e tooltips. */
export function keysFor(action: AppAction): string | undefined {
  const s = SHORTCUTS.find((x) => x.action === action)
  return s ? effectiveKeys(s)[0] : undefined
}

/**
 * Quem já usa a combinação: outra ação do app (que pode ceder) ou um atalho do terminal (Copiar, Colar,
 * Buscar..., que não muda). `null` se está livre.
 */
export function conflictOf(action: AppAction, combo: string): { action?: AppAction; label: string } | null {
  const n = normalizeKeys(uiKeys(combo))
  for (const s of SHORTCUTS) {
    if (s.action === action) continue
    if (effectiveKeys(s).some((k) => normalizeKeys(k) === n)) return { action: s.action, label: s.label }
  }
  return null
}
