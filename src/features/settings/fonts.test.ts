import { expect, test } from 'bun:test'
import { BUNDLED_FONT, fontStack, isFontAvailable, primaryFont, withIconFallback } from './fonts'

test('pilha começa pela escolhida e cai na embutida', () => {
  expect(fontStack('Fira Code')).toBe("'Fira Code', 'JetBrains Mono', Consolas, monospace")
  expect(fontStack(BUNDLED_FONT)).toBe("'JetBrains Mono', Consolas, monospace")
})

test('primeira fonte da pilha, com ou sem aspas', () => {
  expect(primaryFont("'JetBrains Mono', 'Cascadia Code', monospace")).toBe('JetBrains Mono')
  expect(primaryFont('Consolas, monospace')).toBe('Consolas')
  expect(primaryFont('"Fira Code"')).toBe('Fira Code')
})

test('fonte instalada muda a largura medida; ausente não', () => {
  const installed = new Set(['Fira Code'])
  const measure = (font: string) => {
    const first = font.split(',')[0].trim().replace(/'/g, '')
    return installed.has(first) ? 100 : font.length > 0 ? 80 : 0
  }
  // Medida da genérica sozinha = 80; com a fonte ausente, cai na genérica = 80.
  expect(isFontAvailable('Fira Code', measure)).toBe(true)
  expect(isFontAvailable('Hack', measure)).toBe(false)
  expect(isFontAvailable(BUNDLED_FONT, () => 0)).toBe(true)
})

test('fonte do terminal compensa o zoom da interface', async () => {
  const { terminalFontSize, zoomFor } = await import('./interfaceSize')
  expect(zoomFor('medium')).toBe(1)
  expect(terminalFontSize(14, 'medium')).toBe(14)
  expect(terminalFontSize(14, 'large') * zoomFor('large')).toBeCloseTo(14, 1)
  expect(terminalFontSize(14, 'small') * zoomFor('small')).toBeCloseTo(14, 1)
})

/** Medida falsa: as fontes de `installed` mudam a largura; o resto cai na genérica. */
function measureOf(...installed: string[]) {
  return (font: string) => (installed.includes(font.split(',')[0].trim().replace(/'/g, '')) ? 100 : 80)
}

test('ícones caem numa fonte Nerd instalada, antes da genérica', () => {
  const stack = "'Fira Code', 'JetBrains Mono', Consolas, monospace"
  expect(withIconFallback(stack, measureOf('OpenMono Nerd'))).toBe(
    "'Fira Code', 'JetBrains Mono', Consolas, 'OpenMono Nerd', monospace",
  )
  // A só de ícones e a Mono têm preferência.
  expect(withIconFallback(stack, measureOf('Hack Nerd Font', 'Symbols Nerd Font Mono'))).toBe(
    "'Fira Code', 'JetBrains Mono', Consolas, 'Symbols Nerd Font Mono', monospace",
  )
  // Sem genérica, vai para o fim.
  expect(withIconFallback("'Fira Code'", measureOf('MesloLGS NF'))).toBe("'Fira Code', 'MesloLGS NF'")
})

test('pilha fica igual sem fonte Nerd instalada ou quando já tem uma', () => {
  const stack = "'Fira Code', Consolas, monospace"
  expect(withIconFallback(stack, measureOf())).toBe(stack)
  const withNerd = "'OpenMono', 'OpenMono Nerd', monospace"
  expect(withIconFallback(withNerd, measureOf('Symbols Nerd Font Mono'))).toBe(withNerd)
  const withNF = "'MesloLGS NF', monospace"
  expect(withIconFallback(withNF, measureOf('Symbols Nerd Font Mono'))).toBe(withNF)
})
