import { expect, test } from 'bun:test'
import { resolveApp } from './links'
import { splitUrl } from './url'

test('clique normal segue a configuração', () => {
  for (const app of ['ask', 'panel', 'browser', 'app:Google Chrome'] as const)
    expect(resolveApp(app, false, true, true)).toBe(app)
})

test('Ctrl+clique sempre pergunta', () => {
  expect(resolveApp('panel', true, true, true)).toBe('ask')
  expect(resolveApp('app:Google Chrome', true, true, true)).toBe('ask')
})

test('sem painel ou menu na tela, vai para o navegador padrão', () => {
  expect(resolveApp('panel', false, false, true)).toBe('browser')
  expect(resolveApp('ask', false, true, false)).toBe('browser')
  expect(resolveApp('app:Google Chrome', true, true, false)).toBe('browser')
})

test('endereço separado em host e resto', () => {
  expect(splitUrl('https://example.com/')).toEqual({ host: 'example.com', rest: '' })
  expect(splitUrl('http://localhost:5173/docs?a=1#x')).toEqual({ host: 'localhost:5173', rest: '/docs?a=1#x' })
  expect(splitUrl('lixo')).toEqual({ host: 'lixo', rest: '' })
})
