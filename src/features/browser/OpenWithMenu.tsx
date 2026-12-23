import {
  createMenuController,
  Menu,
  MenuCheckboxItem,
  MenuContent,
  MenuGroup,
  MenuGroupLabel,
  MenuItem,
  MenuItemIndicator,
  MenuSeparator,
} from '@ui-sdk/react/menu'
import { Check, Globe, PanelRight } from 'lucide-react'
import { useEffect, useRef, useState } from 'react'
import { ipc } from '../../lib/ipc'
import { Scroller } from '../../lib/Scroller'
import { menuContent, menuItem, menuSeparator } from '../../lib/ui'
import type { LinkApp } from '../../shared/types'
import { connectMenu, openLinkIn, setLinkApp } from './links'
import type { InstalledBrowser } from './types'
import { splitUrl } from './url'

interface Props {
  linkApp: LinkApp
  onChange: (linkApp: LinkApp) => void
}

const icon = { size: 14, strokeWidth: 1.75, className: 'flex-none text-muted', 'aria-hidden': true } as const

/** Menu "Abrir com", junto ao ponteiro: o painel do Termo ou um dos navegadores instalados. */
export function OpenWithMenu({ linkApp, onChange }: Props) {
  const [menu] = useState(() => createMenuController())
  const [url, setUrl] = useState('')
  const [always, setAlways] = useState(false)
  const [browsers, setBrowsers] = useState<InstalledBrowser[]>([])
  const pointer = useRef({ x: 0, y: 0 })
  const previousFocus = useRef<HTMLElement | null>(null)

  useEffect(() => setLinkApp(linkApp), [linkApp])

  useEffect(() => {
    // Sem a lista, o menu fica com o painel e o navegador padrão.
    const load = () => void ipc.browsers().then(setBrowsers, () => {})
    load()
    // O link do xterm não diz onde foi o clique. Com o teclado (detail 0), vale o canto do botão focado.
    const track = (e: MouseEvent) => {
      if (e.type === 'click' && e.detail === 0 && e.target instanceof Element) {
        const r = e.target.getBoundingClientRect()
        pointer.current = { x: r.left, y: r.bottom }
      } else if (e.type === 'mouseup') pointer.current = { x: e.clientX, y: e.clientY }
    }
    window.addEventListener('mouseup', track, true)
    window.addEventListener('click', track, true)
    const disconnect = connectMenu((link) => {
      load()
      previousFocus.current = document.activeElement instanceof HTMLElement ? document.activeElement : null
      setUrl(link)
      setAlways(false)
      void menu.open({ anchor: pointer.current, focus: 'first' })
    })
    return () => {
      window.removeEventListener('mouseup', track, true)
      window.removeEventListener('click', track, true)
      disconnect()
    }
  }, [menu])

  const choose = (app: LinkApp) => {
    if (always) onChange(app)
    openLinkIn(url, app)
  }

  const { host, rest } = splitUrl(url)

  return (
    <Menu controller={menu}>
      <MenuContent
        className={`${menuContent} w-72`}
        aria-label="Abrir link com"
        side="bottom"
        align="start"
        finalFocus={() =>
          previousFocus.current?.isConnected
            ? previousFocus.current
            : document.querySelector<HTMLElement>('[data-terminal-active] .xterm-helper-textarea')
        }
      >
        <Scroller className="min-h-0" viewportClassName="min-h-0">
          <MenuGroup>
            <MenuGroupLabel className="flex min-w-0 px-2.5 pt-1.5 pb-1 text-[12px]" title={url}>
              <span className="max-w-full flex-none truncate text-text">{host}</span>
              <span className="min-w-0 truncate text-muted">{rest}</span>
            </MenuGroupLabel>
            <MenuSeparator className={menuSeparator} />
            <MenuItem className={menuItem} value="panel" onSelect={() => choose('panel')}>
              <PanelRight {...icon} />
              Painel do Termo
            </MenuItem>
            {!browsers.some((b) => b.default) && (
              <MenuItem className={menuItem} value="browser" onSelect={() => choose('browser')}>
                <Globe {...icon} />
                Navegador padrão
              </MenuItem>
            )}
            {browsers.map((b) => (
              <MenuItem key={b.id} className={menuItem} value={`app:${b.id}`} onSelect={() => choose(`app:${b.id}`)}>
                <Globe {...icon} />
                <span className="min-w-0 flex-1 truncate">{b.name}</span>
                {b.default && <span className="flex-none text-[11px] text-muted">padrão</span>}
              </MenuItem>
            ))}
          </MenuGroup>
          <MenuSeparator className={menuSeparator} />
          <MenuCheckboxItem className={menuItem} value="always" checked={always} onCheckedChange={setAlways}>
            <span className="grid size-3.5 flex-none place-items-center rounded-[4px] border border-border bg-field">
              <MenuItemIndicator>
                <Check aria-hidden size={11} strokeWidth={2.5} className="text-accent" />
              </MenuItemIndicator>
            </span>
            Usar sempre o que eu escolher
          </MenuCheckboxItem>
        </Scroller>
      </MenuContent>
    </Menu>
  )
}
