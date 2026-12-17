import type { FitAddon } from '@xterm/addon-fit'
import type { ITheme, Terminal } from '@xterm/xterm'
import { type MutableRefObject, useEffect } from 'react'
import type { Settings } from '../../shared/types'
import { isTranslucent } from '../background/background'
import type { TerminalHighlights } from '../highlights/terminalHighlights'
import { terminalFontFamily } from '../settings/fonts'
import { terminalFontSize } from '../settings/interfaceSize'
import { highlightColors, withRuler } from './theme'

interface Options {
  termRef: MutableRefObject<Terminal | null>
  fitRef: MutableRefObject<FitAddon | null>
  highlightsRef: MutableRefObject<TerminalHighlights | null>
  updateStickyRef: MutableRefObject<() => void>
  refreshDimRef: MutableRefObject<() => void>
  settings: Settings
  terminalTheme: ITheme
}

/** Configurações e tema aplicados ao vivo num terminal já aberto. Chame depois do efeito que o cria. */
export function useTerminalAppearance(o: Options) {
  const { termRef, fitRef, highlightsRef, updateStickyRef, refreshDimRef, settings, terminalTheme } = o

  // Configurações e cores dos destaques valem para a saída daqui em diante.
  useEffect(() => {
    highlightsRef.current?.update({ settings: settings.highlights, colors: highlightColors(terminalTheme) })
  }, [highlightsRef, settings.highlights, terminalTheme])

  useEffect(() => {
    const term = termRef.current
    if (!term) return
    term.options.fontFamily = terminalFontFamily(settings.fontFamily)
    term.options.fontSize = terminalFontSize(settings.fontSize, settings.interfaceSize)
    fitRef.current?.fit()
  }, [termRef, fitRef, settings.fontFamily, settings.fontSize, settings.interfaceSize])

  useEffect(() => {
    const term = termRef.current
    if (!term) return
    term.options.allowTransparency = isTranslucent(terminalTheme.background)
    term.options.theme = withRuler(terminalTheme)
  }, [termRef, terminalTheme])

  useEffect(() => {
    if (termRef.current) termRef.current.options.minimumContrastRatio = settings.minimumContrast
  }, [termRef, settings.minimumContrast])

  // Ligar ou desligar o cabeçalho fixo vale na hora.
  // biome-ignore lint/correctness/useExhaustiveDependencies: refaz só quando a opção muda
  useEffect(() => updateStickyRef.current(), [settings.stickyCommand])

  // Ligar ou desligar o esmaecimento dos comandos anteriores vale na hora.
  // biome-ignore lint/correctness/useExhaustiveDependencies: refaz só quando a opção muda
  useEffect(() => refreshDimRef.current(), [settings.dimOldBlocks])
}
