import { CommandGroup, CommandGroupLabel, CommandItem, CommandSeparator } from '@ui-sdk/react/command'
import { ListChecks } from 'lucide-react'
import type { ShellFamily } from '../node-version/scripts'
import { groupLabel, planTask, sortTasks } from './tasks'
import { useTasks } from './useTasks'

export interface PaletteTask {
  label: string
  command: string
  detail: string
}

/** Tarefas que dá para rodar no shell da aba ativa, para a paleta (só lidas com ela aberta). */
export function usePaletteTasks(open: boolean, cwd: string | null, family: ShellFamily | null): PaletteTask[] {
  const { file } = useTasks(open && family ? cwd : null)
  if (!file || !family) return []
  return sortTasks(file.tasks).flatMap((t) => {
    const plan = planTask(t.label, file, family, cwd)
    if (plan.command == null) return []
    return [{ label: t.label, command: plan.command, detail: t.detail ?? groupLabel(t) ?? plan.command }]
  })
}

/** O grupo "Tarefas" da paleta: cada item com o prefixo "tarefa", como os workflows. */
export function PaletteTasks({
  tasks,
  itemClass,
  labelClass,
  iconClass,
}: {
  tasks: readonly PaletteTask[]
  itemClass: string
  labelClass: string
  iconClass: string
}) {
  if (tasks.length === 0) return null
  return (
    <>
      <CommandSeparator className="mx-1 my-1 h-px bg-hairline" />
      <CommandGroup>
        <CommandGroupLabel className={labelClass}>Tarefas do projeto</CommandGroupLabel>
        {tasks.map((t, i) => (
          <CommandItem
            key={t.label}
            value={`task:${i}`}
            label={`tarefa ${t.label}`}
            keywords={[t.detail, t.command, 'task']}
            className={itemClass}
          >
            <span className={iconClass}>
              <ListChecks size={13} />
            </span>
            <span className="truncate">tarefa {t.label}</span>
            <span className="truncate text-[12px] text-muted">{t.detail}</span>
          </CommandItem>
        ))}
      </CommandGroup>
    </>
  )
}
