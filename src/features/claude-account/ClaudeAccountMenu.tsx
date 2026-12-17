import { Menu, MenuContent, MenuGroup, MenuGroupLabel, MenuItem, MenuTrigger } from '@ui-sdk/react/menu'
import { ArrowRightLeft, Check, ChevronDown, ScrollText } from 'lucide-react'
import { ipc } from '../../lib/ipc'
import { errorText, toast } from '../../lib/toast'
import { menuContent, menuItem, menuSeparator, titleLabel } from '../../lib/ui'
import { accountTone, accountView, shortName } from './account'
import type { HandoffMode } from './handoff'
import type { TabAccounts } from './useTabAccounts'

interface Props {
  /** Contas e a conta de cada aba, lidas uma vez no App (useTabAccounts). */
  accounts: TabAccounts
  /** Aba ativa: a conta do Claude que roda nela aparece na barra. */
  activeKey: number | null
  /** Continua a sessão do Claude da aba ativa numa aba nova na conta `dir` (handoff.ts). */
  onContinue: (dir: string, mode: HandoffMode) => void
}

const groupLabel = 'px-2.5 pt-1.5 pb-1 text-[11px] font-semibold tracking-[0.04em] text-muted uppercase'

/**
 * Conta do Claude Code na barra de título: um ponto com a cor da conta e o primeiro nome. Mostra a conta do
 * Claude da aba ativa, se houver; senão, a escolhida para os próximos. O clique troca a conta (o mesmo que o
 * `termo conta`), que vale para o próximo `claude` aberto em qualquer aba.
 */
export function ClaudeAccountMenu({ accounts, activeKey, onContinue }: Props) {
  const { data, reload: load, setData } = accounts
  const tabDir = activeKey == null ? null : (accounts.dirs.get(activeKey) ?? null)

  const view = accountView(data, tabDir)
  if (!data || !view.shown) return null
  const many = data.accounts.length > 1
  const shown = view.shown
  const chosen = view.chosen
  const others = data.accounts.map((a, i) => ({ a, i })).filter(({ i }) => i !== view.shownIndex)

  const choose = (dir: string) => {
    ipc.setClaudeAccount(dir).then(
      (next) => {
        setData(next)
        const acc = next.accounts.find((a) => a.dir === next.active)
        if (acc)
          toast.success(`Conta do Claude: ${shortName(acc)}`, { description: 'Vale para o próximo claude aberto.' })
      },
      (e) => toast.error('Não foi possível trocar a conta', { description: errorText(e) }),
    )
  }

  const who = (a: { email: string; name: string }) => a.email || a.name
  const title = view.differs
    ? `Claude desta aba: ${who(shown)}. Os próximos abrem em ${chosen ? who(chosen) : 'outra conta'}.`
    : tabDir
      ? `Claude desta aba: ${who(shown)}`
      : `Conta do Claude: ${who(shown)}`

  return (
    <Menu onOpenChange={(open) => open && load()}>
      <MenuTrigger
        className="inline-flex h-7 max-w-40 cursor-pointer items-center gap-1.5 rounded-lg px-2 text-[11.5px] text-muted hover:bg-surface-hover hover:text-text focus-visible:outline-2 focus-visible:outline-offset-1 focus-visible:outline-accent data-open:bg-border data-open:text-text"
        aria-label={`${title}. Trocar a conta`}
        title={title}
      >
        <span
          aria-hidden
          className="size-2 flex-none rounded-full"
          style={{ background: accountTone(view.shownIndex) }}
        />
        <span className={`truncate ${titleLabel}`}>{shortName(shown)}</span>
        {/* A aba roda em outra conta: o anel com a cor da escolhida avisa que os próximos não serão nesta. */}
        {view.differs && chosen && (
          <span
            aria-hidden
            className="size-2 flex-none rounded-full border"
            style={{ borderColor: accountTone(data.accounts.indexOf(chosen)) }}
          />
        )}
        {many && <ChevronDown aria-hidden size={12} className="flex-none opacity-60" />}
      </MenuTrigger>
      <MenuContent
        className={`${menuContent} max-w-[min(360px,calc(100vw-24px))]`}
        side="bottom"
        align="end"
        sideOffset={6}
        collisionPadding={8}
        aria-label="Contas do Claude"
      >
        <MenuGroup>
          <MenuGroupLabel className={groupLabel}>Conta do Claude</MenuGroupLabel>
          {data.accounts.map((a, i) => (
            <MenuItem key={a.dir} className={menuItem} onSelect={() => a.dir !== data.active && choose(a.dir)}>
              <span className="grid size-3.5 flex-none place-items-center">
                {a.dir === data.active && <Check aria-hidden size={13} className="text-accent" />}
              </span>
              <span aria-hidden className="size-2 flex-none rounded-full" style={{ background: accountTone(i) }} />
              <span className="flex min-w-0 flex-1 flex-col">
                <span className="truncate">{a.name}</span>
                <span className="truncate text-[11px] text-muted">{a.email || 'sem login'}</span>
              </span>
            </MenuItem>
          ))}
        </MenuGroup>
        {/* Com o Claude na aba: levar a sessão para outra conta numa aba nova, com o resumo. */}
        {tabDir && others.length > 0 && (
          <>
            <div className={menuSeparator} />
            <MenuGroup>
              <MenuGroupLabel className={groupLabel}>Continuar esta sessão em</MenuGroupLabel>
              {others.map(({ a, i }) => (
                <div key={a.dir}>
                  <MenuItem className={menuItem} onSelect={() => onContinue(a.dir, 'new')}>
                    <ArrowRightLeft aria-hidden size={13} className="flex-none" style={{ color: accountTone(i) }} />
                    <span className="flex min-w-0 flex-1 flex-col">
                      <span className="truncate">{shortName(a)}</span>
                      <span className="truncate text-[11px] text-muted">a conta nova lê o histórico e resume</span>
                    </span>
                  </MenuItem>
                  <MenuItem className={menuItem} onSelect={() => onContinue(a.dir, 'here')}>
                    <ScrollText aria-hidden size={13} className="flex-none" style={{ color: accountTone(i) }} />
                    <span className="flex min-w-0 flex-1 flex-col">
                      <span className="truncate">{shortName(a)}, com resumo desta conta</span>
                      <span className="truncate text-[11px] text-muted">só se esta conta ainda tem limite</span>
                    </span>
                  </MenuItem>
                </div>
              ))}
            </MenuGroup>
          </>
        )}
        <div className={menuSeparator} />
        <p className="m-0 px-2.5 py-1.5 text-[11.5px] text-muted">
          Vale para o próximo <code className="font-mono">claude</code> aberto. Também pelo terminal:{' '}
          <code className="font-mono">termo conta</code>
        </p>
      </MenuContent>
    </Menu>
  )
}
