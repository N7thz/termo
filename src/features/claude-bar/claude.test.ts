import { expect, test } from 'bun:test'
import {
  attachmentText,
  belowDefault,
  contextInfo,
  defaultEffort,
  formatCost,
  imagePasteKey,
  isBusy,
  isEffort,
  mentionPath,
  modelAlias,
  modelLabel,
  pushRecent,
  REMOTE_CONTROL,
  SHIFT_TAB,
  VOICE_MODES,
} from './claude'

test('modelo atual pelo id ou pelo nome', () => {
  expect(modelAlias({ modelId: 'claude-opus-5-5', modelName: 'Opus 5.5' })).toBe('opus')
  expect(modelAlias({ modelId: null, modelName: 'Sonnet 5.5' })).toBe('sonnet')
  expect(modelAlias({ modelId: 'outro', modelName: null })).toBeNull()
  expect(modelAlias(null)).toBeNull()
  expect(modelLabel(null)).toBe('Modelo')
})

test('esforço padrão do modelo (documentação do Claude Code)', () => {
  expect(defaultEffort('claude-opus-5-5')).toBe('medium')
  expect(defaultEffort('claude-fable-5-2')).toBe('medium')
  expect(defaultEffort('claude-haiku-5-5')).toBe('medium')
  expect(defaultEffort('claude-opus-4-7')).toBe('xhigh')
  expect(defaultEffort('claude-opus-5')).toBe('high')
  expect(defaultEffort('claude-sonnet-4-6')).toBe('high')
  expect(defaultEffort('claude-opus-5-5[1m]')).toBe('medium')
  expect(defaultEffort('claude-haiku-4-5')).toBeNull()
  expect(defaultEffort('claude-fable-5-1')).toBeNull()
  expect(defaultEffort(null)).toBeNull()
  expect(belowDefault('low', 'medium')).toBe(true)
  expect(belowDefault('medium', 'medium')).toBe(false)
  expect(belowDefault('high', 'xhigh')).toBe(true)
  expect(belowDefault('low', null)).toBe(false)
})

test('esforço válido', () => {
  expect(isEffort('high')).toBe(true)
  expect(isEffort('turbo')).toBe(false)
  expect(isEffort(null)).toBe(false)
})

test('custo e contexto', () => {
  expect(formatCost(0.4213)).toBe('US$ 0,42')
  expect(formatCost(12.345)).toBe('US$ 12,3')
  expect(formatCost(null)).toBeNull()
  expect(contextInfo(42.4)).toEqual({ label: '42% do contexto', tone: 'ok' })
  expect(contextInfo(70)?.tone).toBe('warn')
  expect(contextInfo(90)?.tone).toBe('full')
  expect(contextInfo(null)).toBeNull()
})

test('ocupado e Shift+Tab', () => {
  expect(isBusy('working')).toBe(true)
  expect(isBusy('waiting')).toBe(false)
  expect(isBusy(undefined)).toBe(false)
  expect(SHIFT_TAB).toBe('\u001b[Z')
})

test('menções dos anexos', () => {
  expect(mentionPath('D:\\proj\\src\\a.ts', 'D:\\proj')).toBe('src/a.ts')
  expect(mentionPath('d:\\PROJ\\b.png', 'D:\\proj\\')).toBe('b.png')
  expect(mentionPath('C:\\fora\\c.pdf', 'D:\\proj')).toBe('C:/fora/c.pdf')
  expect(mentionPath('D:\\projeto2\\x.ts', 'D:\\proj')).toBe('D:/projeto2/x.ts')
  expect(attachmentText(['D:\\proj\\a.ts', 'D:\\proj\\minha foto.png', 'C:\\x\\doc.pdf'], 'D:\\proj')).toBe(
    '@a.ts @"minha foto.png" @C:/x/doc.pdf ',
  )
  expect(attachmentText([], 'D:\\proj')).toBe('')
})

test('voz e Remote Control viram os comandos do Claude Code', () => {
  expect(VOICE_MODES.map((v) => `/voice ${v.arg}`)).toEqual(['/voice hold', '/voice tap', '/voice off'])
  expect(REMOTE_CONTROL).toBe('/remote-control')
})

test('colar imagem: Alt+V no Windows (o Claude ignora o Ctrl+V lá), Ctrl+V nos outros', () => {
  expect(imagePasteKey('Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 Edg/131')).toBe('\x1bv')
  expect(imagePasteKey('Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7)')).toBe('\x16')
  expect(imagePasteKey('Mozilla/5.0 (X11; Linux x86_64)')).toBe('\x16')
})

test('recentes: o usado vai para a frente, sem repetir, até 5', () => {
  expect(pushRecent([], '/commit')).toEqual(['/commit'])
  expect(pushRecent(['/clear', '/commit'], '/commit')).toEqual(['/commit', '/clear'])
  expect(pushRecent(['/a', '/b', '/c', '/d', '/e'], '/f')).toEqual(['/f', '/a', '/b', '/c', '/d'])
})
