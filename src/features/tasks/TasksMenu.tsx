import { Menu, MenuContent, MenuGroup, MenuGroupLabel, MenuItem, MenuTrigger } from '@ui-sdk/react/menu'
import { ChevronDown, ListChecks, Play, TriangleAlert } from 'lucide-react'
import { useState } from 'react'
import { Scroller } from '../../lib/Scroller'
import { menuContent, menuItem } from '../../lib/ui'
import type { ShellFamily } from '../node-version/scripts'
import { groupLabel, planTask, sortTasks } from './tasks'
import { useTasks } from './useTasks'

const heading = 'px-2.5 pt-1.5 pb-1 text-[11px] font-semibold tracking-[0.04em] text-muted uppercase'

interface Props {
  cwd: string
  family?: ShellFamily
  className?: string
  /** Cor do ícone (do tema do terminal). */
  color: string
  /** Só com o prompt ocioso dá para mandar o comando ao shell. */
  canRun: boolean
  onRun: (command: string) => void
}

/**
 * Tarefas do `.vscode/tasks.json` do projeto, ao lado dos scripts: um clique roda no shell da aba. As de build
 * e teste vêm primeiro; a que não dá para rodar fica desligada, com o motivo. Some sem o arquivo.
 */
export function TasksMenu({ cwd, family = 'pwsh', className = '', color, canRun, onRun }: Props) {
  const [open, setOpen] = useState(false)
  const { file, reload } = useTasks(cwd, canRun)
  if (!file) return null
  const tasks = sortTasks(file.tasks)
  if (tasks.length === 0 && !file.error) return null

  return (
    <Menu
      open={open}
      onOpenChange={(next) => {
        setOpen(next)
        if (next) reload()
      }}
    >
      <MenuTrigger
        className={className}
        title="Rodar uma tarefa do .vscode/tasks.json"
        aria-label="Rodar uma tarefa do tasks.json"
      >
        <ListChecks aria-hidden size={12} className="flex-none" style={{ color }} />
        <span className="truncate">Tarefas</span>
        <ChevronDown aria-hidden size={12} className="flex-none opacity-60" />
      </MenuTrigger>
      <MenuContent
        className={`${menuContent} max-w-[min(460px,90vw)] font-sans`}
        side="top"
        align="start"
        sideOffset={6}
        collisionPadding={8}
        aria-label="Tarefas do tasks.json"
      >
        <Scroller viewportClassName="max-h-[min(420px,70vh)] min-h-0">
          {file.error && (
            <div role="alert" className="flex items-start gap-2 px-2.5 py-[5px] text-(--tone-red)">
              <TriangleAlert aria-hidden size={13} className="mt-0.5 flex-none" />
              <span className="min-w-0">{file.error}</span>
            </div>
          )}
          {!canRun && <div className="px-2.5 py-[5px] text-muted">Espere o comando atual terminar</div>}
          <MenuGroup>
            <MenuGroupLabel className={heading}>Tarefas · tasks.json</MenuGroupLabel>
            {tasks.map((t) => {
              const plan = planTask(t.label, file, family, cwd)
              const group = groupLabel(t)
              return (
                <MenuItem
                  key={t.label}
                  className={menuItem}
                  disabled={!canRun || plan.command == null}
                  title={
                    plan.command == null
                      ? `Não dá para rodar: ${plan.reason}`
                      : [t.detail, plan.command, ...plan.notes].filter(Boolean).join('\n')
                  }
                  onSelect={() => {
                    setOpen(false)
                    if (plan.command) onRun(plan.command)
                  }}
                >
                  {plan.command == null ? (
                    <TriangleAlert aria-hidden size={11} className="flex-none text-(--tone-yellow)" />
                  ) : (
                    <Play aria-hidden size={11} className="flex-none text-muted" />
                  )}
                  <span className={`min-w-0 truncate ${t.isDefault && group ? 'font-semibold' : ''}`}>{t.label}</span>
                  <span className="min-w-0 flex-1 truncate text-right text-[11px] text-muted">
                    {plan.command == null ? plan.reason : (t.detail ?? '')}
                  </span>
                  {group && (
                    <span
                      className={`flex-none rounded-[5px] border px-1 text-[10.5px] ${
                        t.isDefault ? 'border-accent text-accent' : 'border-border text-muted'
                      }`}
                      title={t.isDefault ? `Tarefa padrão de ${group}` : `Grupo ${group}`}
                    >
                      {group}
                    </span>
                  )}
                </MenuItem>
              )
            })}
          </MenuGroup>
        </Scroller>
      </MenuContent>
    </Menu>
  )
}
