/** Fontes monoespaçadas comuns no Windows. A JetBrains Mono vem embutida no app; as outras só aparecem se instaladas. */
export const TERMINAL_FONTS = [
  'JetBrains Mono',
  'Cascadia Code',
  'Cascadia Mono',
  'Fira Code',
  'Consolas',
  'Source Code Pro',
  'Hack',
  'Iosevka',
  'IBM Plex Mono',
  'Ubuntu Mono',
  'Courier New',
] as const

export const BUNDLED_FONT = 'JetBrains Mono'

/** Tamanhos prontos do terminal (o campo numérico continua aceitando qualquer valor entre os limites). */
export const FONT_SIZE_PRESETS = [12, 13, 14, 16, 18] as const

/** Pilha de fallback salva nas configurações: a escolhida primeiro, a embutida depois. */
export function fontStack(name: string): string {
  const rest = name === BUNDLED_FONT ? '' : `, '${BUNDLED_FONT}'`
  return `'${name}'${rest}, Consolas, monospace`
}

/** Primeira fonte de uma pilha CSS: `'Fira Code', Consolas` → `Fira Code`. */
export function primaryFont(stack: string): string {
  return (stack.split(',')[0] ?? '').trim().replace(/^['"]|['"]$/g, '')
}

/**
 * Uma fonte está instalada se o texto medido com ela difere do mesmo texto nas fontes genéricas
 * (se ela não existir, o navegador cai na genérica e as larguras batem).
 */
export function isFontAvailable(name: string, measure: (font: string) => number): boolean {
  if (name === BUNDLED_FONT) return true
  return ['monospace', 'serif', 'sans-serif'].some((generic) => measure(`'${name}', ${generic}`) !== measure(generic))
}

const TEXT_SAMPLE = 'mmmmmmmmmmlli10OQ→'
const canvasMeasures = new Map<string, (font: string) => number>()

/** Medição real com canvas (só no navegador). `sample` é o texto medido: letras, ou ícones para as fontes Nerd. */
export function measureWith(sample: string = TEXT_SAMPLE): (font: string) => number {
  let measure = canvasMeasures.get(sample)
  if (!measure) {
    const ctx = document.createElement('canvas').getContext('2d')
    measure = (font) => {
      if (!ctx) return 0
      ctx.font = `32px ${font}`
      return ctx.measureText(sample).width
    }
    canvasMeasures.set(sample, measure)
  }
  return measure
}

/**
 * Fontes Nerd que servem de reserva para os ícones do prompt (Starship, oh-my-posh, eza...). As "Mono" vêm antes:
 * nelas cada ícone ocupa uma célula, como o terminal espera. A "Symbols" só tem os ícones, sem letras.
 */
export const NERD_FONTS = [
  'Symbols Nerd Font Mono',
  'OpenMono Nerd',
  'JetBrainsMono Nerd Font Mono',
  'CaskaydiaMono Nerd Font Mono',
  'CaskaydiaCove Nerd Font Mono',
  'FiraCode Nerd Font Mono',
  'Hack Nerd Font Mono',
  'MesloLGS Nerd Font Mono',
  'Symbols Nerd Font',
  'JetBrainsMono Nerd Font',
  'CaskaydiaCove Nerd Font',
  'FiraCode Nerd Font',
  'Hack Nerd Font',
  'MesloLGS NF',
] as const

/** Ícones da área de uso privado (casa, pasta, git, seta do powerline): fontes sem eles caem na genérica. */
export const NERD_SAMPLE = '\uf015\uf07b\ue725\ue0b0'

const GENERIC_FAMILY = /^(monospace|serif|sans-serif|ui-monospace|system-ui)$/i
const NERD_NAME = /\bnerd\b|\bNF\b/i

/**
 * Pilha com uma fonte Nerd instalada como reserva para os ícones, antes da família genérica. A pilha volta igual se já
 * tiver uma fonte Nerd ou se nenhuma estiver instalada. Só os caracteres que as fontes anteriores não têm caem nela.
 */
export function withIconFallback(stack: string, measure: (font: string) => number): string {
  const families = stack
    .split(',')
    .map((f) => f.trim())
    .filter(Boolean)
  if (families.some((f) => NERD_NAME.test(f.replace(/^['"]|['"]$/g, '')))) return stack
  const nerd = NERD_FONTS.find((name) => isFontAvailable(name, measure))
  if (!nerd) return stack
  const generic = families.findIndex((f) => GENERIC_FAMILY.test(f))
  families.splice(generic === -1 ? families.length : generic, 0, `'${nerd}'`)
  return families.join(', ')
}

const iconStacks = new Map<string, string>()

/** `withIconFallback` medido no navegador, uma vez por pilha (fonte instalada depois só entra ao reabrir o app). */
export function terminalFontFamily(stack: string): string {
  let result = iconStacks.get(stack)
  if (result === undefined) {
    result = withIconFallback(stack, measureWith(NERD_SAMPLE))
    iconStacks.set(stack, result)
  }
  return result
}
