import { useCallback, useState } from 'react'
import type { SessionsView } from '../sessions/SessionsPage'

/** Devolve o foco ao terminal da aba ativa (ao fechar uma tela que estava por cima). */
export const focusActiveTerminal = () =>
  void requestAnimationFrame(() =>
    document.querySelector<HTMLElement>('[data-terminal-active] .xterm-helper-textarea')?.focus(),
  )

/** O que está aberto por cima ou ao lado do terminal. */
export function usePanels() {
  const [showSettings, setShowSettings] = useState(false)
  const [showThemes, setShowThemes] = useState(false)
  /** Prévia ao passar pela lista de temas; null = tema salvo. */
  const [previewTheme, setPreviewTheme] = useState<string | null>(null)
  /** Assistente de primeiro acesso (settings.setupDone falso, ou "Refazer" em Configurações). */
  const [showSetup, setShowSetup] = useState(false)
  const [showSessions, setShowSessions] = useState(false)
  const [sessionsView, setSessionsView] = useState<SessionsView>('abas')
  const [showShortcuts, setShowShortcuts] = useState(false)
  const [showPalette, setShowPalette] = useState(false)
  /** Central de avisos aberta (sino da barra de título ou Ctrl+Shift+O). */
  const [showInbox, setShowInbox] = useState(false)
  const [showWorktrees, setShowWorktrees] = useState(false)
  const [showReview, setShowReview] = useState(false)
  /** Aba cuja nota está aberta para editar (menu da aba → "Nota da aba…"). */
  const [noteKey, setNoteKey] = useState<number | null>(null)

  const openThemes = useCallback(() => {
    setShowSettings(false)
    setShowThemes(true)
  }, [])
  const closeThemes = useCallback(() => {
    setShowThemes(false)
    focusActiveTerminal()
  }, [])
  const openWorktrees = useCallback(() => setShowWorktrees(true), [])

  return {
    showSettings,
    setShowSettings,
    showThemes,
    setShowThemes,
    previewTheme,
    setPreviewTheme,
    showSetup,
    setShowSetup,
    showSessions,
    setShowSessions,
    sessionsView,
    setSessionsView,
    showShortcuts,
    setShowShortcuts,
    showPalette,
    setShowPalette,
    showInbox,
    setShowInbox,
    showWorktrees,
    setShowWorktrees,
    showReview,
    setShowReview,
    noteKey,
    setNoteKey,
    openThemes,
    closeThemes,
    openWorktrees,
  }
}

export type Panels = ReturnType<typeof usePanels>
