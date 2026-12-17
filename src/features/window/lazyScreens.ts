import { lazy } from 'react'

// Telas abertas de vez em quando: cada uma vira um arquivo próprio, carregado na primeira vez que abre,
// e fica fora do JS que toda janela nova precisa ler ao abrir.
export const SettingsPage = lazy(() => import('../settings/SettingsPage').then((m) => ({ default: m.SettingsPage })))
export const SetupWizard = lazy(() => import('../onboarding/SetupWizard').then((m) => ({ default: m.SetupWizard })))
export const SessionsPage = lazy(() => import('../sessions/SessionsPage').then((m) => ({ default: m.SessionsPage })))
export const ThemesPage = lazy(() => import('../theme/ThemesPage').then((m) => ({ default: m.ThemesPage })))
export const CodeReviewPanel = lazy(() =>
  import('../code-review/CodeReviewPanel').then((m) => ({ default: m.CodeReviewPanel })),
)
