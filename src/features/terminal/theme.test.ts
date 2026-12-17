import { expect, test } from 'bun:test'
import { highlightColors, withRuler } from './theme'

test('a barra de rolagem usa a cor do texto, quando ela é um hex de 6 dígitos', () => {
  expect(withRuler({ foreground: '#c0caf5' })).toMatchObject({
    overviewRulerBorder: 'transparent',
    scrollbarSliderBackground: '#c0caf526',
  })
  expect(withRuler({ foreground: 'white' }).scrollbarSliderBackground).toBeUndefined()
})

test('cores dos destaques vêm do tema, com padrão', () => {
  expect(highlightColors({ red: '#111111' })).toEqual({ error: '#111111', warning: '#e0af68' })
})
