import { FitAddon } from '@xterm/addon-fit'
import { ImageAddon } from '@xterm/addon-image'
import { LigaturesAddon } from '@xterm/addon-ligatures'
import { SearchAddon } from '@xterm/addon-search'
import { Unicode11Addon } from '@xterm/addon-unicode11'
import { WebLinksAddon } from '@xterm/addon-web-links'
import { type ITheme, Terminal } from '@xterm/xterm'
import type { Settings } from '../../shared/types'
import { isTranslucent } from '../background/background'
import { openLink } from '../browser/links'
import { terminalFontFamily } from '../settings/fonts'
import { terminalFontSize } from '../settings/interfaceSize'
import { isPrimaryClick, registerWrappedUrlLinks } from './lineLinks'
import { LINE_HEIGHT, withRuler } from './theme'

/** Cria o xterm com os addons e o abre em `host`. As ligaduras vêm depois (`loadLigatures`). */
export function createTerminal(host: HTMLElement, settings: Settings, theme: ITheme) {
  const term = new Terminal({
    fontFamily: terminalFontFamily(settings.fontFamily),
    fontSize: terminalFontSize(settings.fontSize, settings.interfaceSize),
    lineHeight: LINE_HEIGHT.shell,
    // Caracteres que se sobrepõem à célula seguinte (alguns ícones e setas) encolhem para caber nela.
    rescaleOverlappingGlyphs: true,
    // Modo batata: sem piscar (acorda a renderização) e com histórico curto (cada linha guardada custa memória).
    cursorBlink: !settings.potatoMode,
    cursorStyle: 'bar',
    allowProposedApi: true,
    scrollback: settings.potatoMode ? 1000 : 10000,
    theme: withRuler(theme),
    // Fundo transparente quando há imagem de fundo atrás do terminal (features/background).
    allowTransparency: isTranslucent(theme.background),
    // Régua da direita: marcas de erro/aviso e resultados da busca.
    overviewRuler: { width: 8 },
    minimumContrastRatio: settings.minimumContrast,
    // Hiperlinks OSC 8 mandados pelos programas: sem isto o xterm abriria um popup do próprio webview
    // (com `window.open`), fora do painel e do `open_url` validado no Rust. Só http/https.
    linkHandler: {
      activate: (e, uri) => {
        if (isPrimaryClick(e) && /^https?:\/\//i.test(uri)) openLink(uri, e.ctrlKey || e.metaKey)
      },
      allowNonHttpProtocols: false,
    },
  })

  const fit = new FitAddon()
  term.loadAddon(fit)
  term.loadAddon(new Unicode11Addon())
  term.unicode.activeVersion = '11'
  // Clique abre no painel ao lado ou no navegador, conforme a configuração; Ctrl+clique faz o contrário.
  // Antes do WebLinksAddon: a URL que o programa quebrou em várias linhas ganha dos pedaços dela.
  const wrappedUrls = registerWrappedUrlLinks(term, (url, e) => openLink(url, e.ctrlKey || e.metaKey))
  term.loadAddon(new WebLinksAddon((e, uri) => isPrimaryClick(e) && openLink(uri, e.ctrlKey || e.metaKey)))
  // Imagens: Sixel (chafa, img2sixel) e protocolo inline do iTerm2 (imgcat).
  // Fora do modo batata: o cache de imagens chega a 128 MB por aba.
  if (!settings.potatoMode)
    term.loadAddon(new ImageAddon({ sixelSupport: true, iipSupport: true, enableSizeReports: true }))

  const searchAddon = new SearchAddon()
  term.loadAddon(searchAddon)

  term.open(host)
  return { term, fit, searchAddon, wrappedUrls }
}

/** Ligaduras antes do WebGL (o WebGL precisa vir depois para aplicar o font-feature-settings). */
export function loadLigatures(term: Terminal) {
  // Com a fonte embutida (webfont), o addon usa o conjunto padrão de ligaduras comuns.
  try {
    term.loadAddon(new LigaturesAddon())
  } catch (err) {
    console.warn('[termo] ligaduras indisponíveis', err)
  }
}
