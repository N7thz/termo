import type { ComponentProps } from 'react'
import { copyText } from '../../lib/clipboard'
import { cdCommand } from '../../lib/shell'
import type { Settings, Workflow } from '../../shared/types'
import { BackgroundLayer } from '../background/BackgroundLayer'
import { LayoutManager } from '../layouts/LayoutManager'
import type { useLayouts } from '../layouts/useLayouts'
import { NoteDialog } from '../notes/NoteDialog'
import { CommandPalette } from '../palette/CommandPalette'
import { ShortcutsDialog } from '../shortcuts/ShortcutsDialog'
import type { Tab } from '../tabs/tabs'
import { familyOfShell } from '../tasks/tasks'
import { paramsSupported } from '../workflows/params'
import type { useWorkflows } from '../workflows/useWorkflows'
import { WorkflowDialog } from '../workflows/WorkflowDialog'
import { WorkflowManager } from '../workflows/WorkflowManager'
import { WorktreeDialog } from '../worktree/WorktreeDialog'
import type { Panels } from './usePanels'

interface Props {
  panels: Panels
  settings: Settings
  updateSettings: (patch: Partial<Settings>) => void
  /** A aba ativa do perfil atual, e as abas dele (para a nota). */
  activeTab: Tab | undefined
  tabs: Tab[]
  onSaveNote: ComponentProps<typeof NoteDialog>['onSave']
  worktree: Omit<ComponentProps<typeof WorktreeDialog>, 'open' | 'onOpenChange'>
  workflows: ReturnType<typeof useWorkflows>
  layouts: ReturnType<typeof useLayouts>
  palette: Pick<ComponentProps<typeof CommandPalette>, 'tabs' | 'active' | 'info' | 'actions' | 'onActivateTab'>
}

/** Diálogos, paleta e a imagem sobre a janela. */
export function AppDialogs({ panels: p, settings, activeTab, workflows, layouts, ...props }: Props) {
  const noteTab = p.noteKey == null ? undefined : props.tabs.find((x) => x.key === p.noteKey)
  /** Família do shell da aba ativa, se ela é de shell (tarefas e parâmetros dos workflows). */
  const family = activeTab?.kind === 'shell' ? familyOfShell(activeTab.shell ?? settings.defaultShell) : null
  return (
    <>
      <ShortcutsDialog
        open={p.showShortcuts}
        onOpenChange={p.setShowShortcuts}
        bindings={settings.keybindings ?? {}}
        onChange={(keybindings) => props.updateSettings({ keybindings })}
      />
      <NoteDialog
        tab={noteTab ? { key: noteTab.key, label: noteTab.label ?? noteTab.title, note: noteTab.note } : null}
        onClose={() => p.setNoteKey(null)}
        onSave={props.onSaveNote}
      />
      <WorktreeDialog open={p.showWorktrees} onOpenChange={p.setShowWorktrees} {...props.worktree} />
      <WorkflowDialog
        open={workflows.dialog.open}
        onOpenChange={(open) => workflows.setDialog((d) => ({ ...d, open }))}
        workflows={settings.workflows}
        initial={workflows.dialog.initial}
        canRun={activeTab?.kind === 'shell'}
        paramsAllowed={family != null && paramsSupported(family)}
        onSubmit={workflows.send}
        onAdd={(w: Workflow) => workflows.save([...settings.workflows, w])}
        onManage={() => {
          workflows.setDialog((d) => ({ ...d, open: false }))
          workflows.setManager({ open: true, draft: null })
        }}
      />
      <WorkflowManager
        open={workflows.manager.open}
        onOpenChange={(open) => workflows.setManager((m) => ({ ...m, open }))}
        workflows={settings.workflows}
        draft={workflows.manager.draft}
        onChange={workflows.save}
      />
      <CommandPalette
        open={p.showPalette}
        onOpenChange={p.setShowPalette}
        {...props.palette}
        taskShell={family}
        onRunTask={(command) => workflows.send(command, true)}
        workflows={settings.workflows}
        onWorkflow={workflows.open}
        onGoToFolder={(dir) => void copyText(cdCommand(dir) ?? dir)}
      />
      {/* Imagem sobre a janela inteira, translúcida e sem pegar cliques. */}
      <BackgroundLayer settings={settings.background} target="window" />
      <LayoutManager
        open={layouts.manager.open}
        onOpenChange={(open) => layouts.setManager((m) => ({ ...m, open }))}
        layouts={layouts.layouts}
        current={layouts.manager.open ? layouts.current() : null}
        startSaving={layouts.manager.saving}
        onChange={layouts.save}
        onOpenLayout={layouts.open}
      />
    </>
  )
}
