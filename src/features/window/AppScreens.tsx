import { type ComponentProps, Suspense } from 'react'
import type { Settings } from '../../shared/types'
import { ViewerHost } from '../viewer/ViewerHost'
import { SessionsPage, SettingsPage, SetupWizard, ThemesPage } from './lazyScreens'
import { focusActiveTerminal, type Panels } from './usePanels'

interface Props {
  panels: Panels
  settings: Settings
  saveSettings: (patch: Partial<Settings>) => Promise<void>
  updateSettings: (patch: Partial<Settings>) => void
  terminal: ComponentProps<typeof SetupWizard>['terminal']
  onManageWorkflows: () => void
  onFinishSetup: () => void
  sessions: Omit<ComponentProps<typeof SessionsPage>, 'active' | 'onClose' | 'view' | 'onView'>
  viewer: ComponentProps<typeof ViewerHost>
}

/** As telas por cima do terminal: configurações, assistente, sessões, visualizador e temas. */
export function AppScreens({ panels: p, settings, saveSettings, updateSettings, ...props }: Props) {
  return (
    <>
      <Suspense fallback={null}>
        {p.showSettings && !p.showSetup && (
          <SettingsPage
            settings={settings}
            onChange={saveSettings}
            onClose={() => {
              p.setShowSettings(false)
              focusActiveTerminal()
            }}
            // Temas abre por cima e, ao fechar, volta para cá.
            onOpenThemes={() => p.setShowThemes(true)}
            onOpenShortcuts={() => p.setShowShortcuts(true)}
            onOpenWorkflows={props.onManageWorkflows}
            onRestartSetup={() => p.setShowSetup(true)}
          />
        )}
        {p.showSetup && (
          <SetupWizard
            settings={settings}
            onChange={saveSettings}
            terminal={props.terminal}
            onOpenThemes={() => p.setShowThemes(true)}
            onFinish={props.onFinishSetup}
          />
        )}
        {p.showSessions && (
          <SessionsPage
            active
            {...props.sessions}
            onClose={() => p.setShowSessions(false)}
            view={p.sessionsView}
            onView={p.setSessionsView}
          />
        )}
      </Suspense>
      {/* Visualizador, editor e termo diff, sobre o terminal da aba que abriu. */}
      <ViewerHost {...props.viewer} />
      <Suspense fallback={null}>
        {p.showThemes && (
          <ThemesPage
            value={settings.theme}
            onChange={(id) => updateSettings({ theme: id })}
            onPreview={p.setPreviewTheme}
            onClose={p.showSetup ? () => p.setShowThemes(false) : p.closeThemes}
            customThemes={settings.customThemes ?? []}
            onCustomThemesChange={(customThemes) => updateSettings({ customThemes })}
          />
        )}
      </Suspense>
    </>
  )
}
