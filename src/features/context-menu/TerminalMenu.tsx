import { Menu, MenuContent, MenuContextTrigger, MenuItem, MenuSeparator } from '@ui-sdk/react/menu'
import { type ReactNode, useRef, useState } from 'react'
import { Scroller } from '../../lib/Scroller'
import { menuContent, menuItem, menuSeparator } from '../../lib/ui'
import { keysFor } from '../tabs/shortcuts'
import type { TerminalActions, TerminalMenuAction } from './types'

interface Props {
  children: ReactNode
  /** Lido na hora de abrir: o terminal pode ainda não ter entregado as ações. */
  actions: () => TerminalActions | undefined
  onAction: (action: TerminalMenuAction) => void
}

export function TerminalMenu({ children, actions, onAction }: Props) {
  const [hasSelection, setHasSelection] = useState(false)
  const [ready, setReady] = useState(false)
  const [hasFailure, setHasFailure] = useState(false)
  const [bookmarks, setBookmarks] = useState(0)
  const areaRef = useRef<HTMLDivElement>(null)

  return (
    <Menu
      onOpenChange={(open) => {
        const a = actions()
        a?.menuOpenChange?.(open)
        if (!open) return
        setReady(Boolean(a))
        setHasSelection(a?.hasSelection() ?? false)
        setHasFailure(a?.hasFailure?.() ?? false)
        setBookmarks(a?.bookmarkCount?.() ?? 0)
      }}
      onAction={(value) => onAction(value as TerminalMenuAction)}
    >
      {/*
        Sem cliques na área em si: as abas ficam empilhadas e a área de uma aba escondida, que vem depois no
        DOM, tapava os botões da aba ativa (sessão restaurada com a ativa no meio). O clique direito no terminal
        visível (pointer-events-auto) ainda sobe até aqui e abre o menu.
      */}
      <MenuContextTrigger ref={areaRef} className="pointer-events-none absolute inset-0">
        {children}
      </MenuContextTrigger>
      {/* O foco volta ao xterm, não à área do gatilho, que não é focável. */}
      {/* pointer-events-auto: o menu é montado dentro da área da aba, que é pointer-events-none; sem isso os cliques nele caíam no terminal. */}
      <MenuContent
        className={`${menuContent} pointer-events-auto`}
        aria-label="Ações do terminal"
        finalFocus={() => areaRef.current?.querySelector<HTMLElement>('.xterm-helper-textarea') ?? null}
      >
        <Scroller className="min-h-0" viewportClassName="min-h-0">
          <MenuItem className={menuItem} value="copy" shortcut="mod+shift+c" disabled={!hasSelection}>
            Copiar
          </MenuItem>
          <MenuItem className={menuItem} value="selection-file" disabled={!hasSelection}>
            Abrir seleção como arquivo
          </MenuItem>
          <MenuItem className={menuItem} value="paste" shortcut="mod+v" disabled={!ready}>
            Colar
          </MenuItem>
          <MenuItem className={menuItem} value="select-all" disabled={!ready}>
            Selecionar tudo
          </MenuItem>
          <MenuItem className={menuItem} value="clear" disabled={!ready}>
            Limpar a tela
          </MenuItem>
          <MenuSeparator className={menuSeparator} />
          <MenuItem className={menuItem} value="find" shortcut="mod+shift+f" disabled={!ready}>
            Buscar na saída…
          </MenuItem>
          <MenuItem className={menuItem} value="quick-select" shortcut="mod+shift+space" disabled={!ready}>
            Seleção rápida…
          </MenuItem>
          <MenuItem className={menuItem} value="copy-mode" shortcut="mod+shift+x" disabled={!ready}>
            Modo de cópia…
          </MenuItem>
          <MenuItem className={menuItem} value="bookmark" shortcut="mod+alt+k" disabled={!ready}>
            Marcar ou desmarcar esta linha
          </MenuItem>
          {bookmarks > 0 && (
            <MenuItem className={menuItem} value="bookmarks-clear">
              Limpar {bookmarks === 1 ? 'o marcador' : `os ${bookmarks} marcadores`}
            </MenuItem>
          )}
          {hasFailure && (
            <>
              <MenuSeparator className={menuSeparator} />
              <MenuItem className={menuItem} value="fix-last-error">
                Corrigir o último erro com o Claude Code
              </MenuItem>
            </>
          )}
          <MenuSeparator className={menuSeparator} />
          <MenuItem className={menuItem} value="new-shell" shortcut={keysFor('new-shell')}>
            Nova aba
          </MenuItem>
          <MenuItem className={menuItem} value="new-claude" shortcut={keysFor('new-claude')}>
            Nova aba com Claude Code
          </MenuItem>
          <MenuSeparator className={menuSeparator} />
          <MenuItem className={menuItem} value="themes" shortcut={keysFor('themes')}>
            Temas…
          </MenuItem>
          <MenuItem className={menuItem} value="settings" shortcut={keysFor('settings')}>
            Configurações…
          </MenuItem>
          <MenuSeparator className={menuSeparator} />
          <MenuItem className={menuItem} value="close" shortcut={keysFor('close-tab')}>
            Fechar aba
          </MenuItem>
        </Scroller>
      </MenuContent>
    </Menu>
  )
}
