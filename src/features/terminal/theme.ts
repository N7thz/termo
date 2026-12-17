import type { ITheme } from '@xterm/xterm'

/** Espaço entre as linhas: folga para ler saída no shell, nenhuma em programas de tela cheia (caixas contínuas). */
export const LINE_HEIGHT = { shell: 1.2, fullscreen: 1 } as const

export const highlightColors = (t: ITheme) => ({
  error: (t.red as string) ?? '#f7768e',
  warning: (t.yellow as string) ?? '#e0af68',
})

export const dim = (s: string) => `\x1b[2m${s}\x1b[0m`

export const warn = (s: string) => `\x1b[33m⚠ ${s}\x1b[0m\r\n`

// A régua da direita (marcas e busca) vem com uma borda branca de 1px por padrão; sem ela, some a linha vertical.
export const withRuler = (theme: ITheme): ITheme => {
  // Barra de rolagem discreta, na cor do texto do tema (o padrão do xterm é um branco forte).
  const fg = typeof theme.foreground === 'string' && /^#[0-9a-f]{6}$/i.test(theme.foreground) ? theme.foreground : null
  return {
    ...theme,
    overviewRulerBorder: 'transparent',
    ...(fg && {
      scrollbarSliderBackground: `${fg}26`,
      scrollbarSliderHoverBackground: `${fg}40`,
      scrollbarSliderActiveBackground: `${fg}59`,
    }),
  }
}
