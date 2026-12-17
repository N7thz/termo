import { useEffect, useMemo } from 'react'
import type { Settings } from '../../shared/types'
import { transparentTheme, wantsTransparentTerminal } from '../background/background'
import { PROFILE_COLORS } from '../profiles/profiles'
import { setKeybindings } from '../tabs/shortcuts'
import { setCustomThemes } from '../theme/themes'
import { useTheme } from '../theme/useTheme'
import { useInterfaceZoom } from './interfaceSize'

/** Aplica as configurações que valem para o app todo: tema, fonte, tamanho e atalhos. */
export function useAppearance(settings: Settings, previewTheme: string | null) {
  // Temas importados de outros terminais entram no registro antes de resolver o tema.
  setCustomThemes(settings.customThemes)
  // Aplica as cores do tema no :root e devolve o tema ativo (com as cores do terminal).
  const theme = useTheme(previewTheme ?? settings.theme)
  // Com imagem atrás do terminal, o fundo do xterm fica transparente para ela aparecer.
  const transparentTerminal = wantsTransparentTerminal(settings.background)
  const terminalTheme = useMemo(
    () => (transparentTerminal ? transparentTheme(theme.terminal) : theme.terminal),
    [theme.terminal, transparentTerminal],
  )

  // Os tons dos perfis vêm do tema ativo (--tone-green... a partir das ANSI do terminal).
  useEffect(() => {
    const root = document.documentElement.style
    const ansi = theme.terminal as Record<string, string | undefined>
    for (const tone of PROFILE_COLORS) {
      const value = ansi[tone]
      if (value) root.setProperty(`--tone-${tone}`, value)
    }
  }, [theme])

  // A fonte escolhida pela pessoa vale para o app todo, não só para o terminal:
  // font-sans (interface) e font-mono (código) passam a ser a mesma pilha do terminal.
  useEffect(() => {
    const root = document.documentElement.style
    root.setProperty('--font-sans', settings.fontFamily)
    root.setProperty('--font-mono', settings.fontFamily)
  }, [settings.fontFamily])

  // Tamanho da interface (zoom do webview): vale com a tela de configurações aberta ou não.
  useInterfaceZoom(settings.interfaceSize)
  // Atalhos trocados pela pessoa valem para o teclado, as dicas e a folha de atalhos.
  setKeybindings(settings.keybindings)

  const diffColors = { added: theme.terminal.green as string, removed: theme.terminal.red as string }
  return { theme, terminalTheme, diffColors }
}
