import { expect, mock, test } from 'bun:test'
import { handleTerminalKey, type KeyContext, paneShortcut } from './terminalKeys'

const key = (k: Partial<KeyboardEvent> & { key: string }) =>
  ({
    type: 'keydown',
    code: '',
    ctrlKey: false,
    shiftKey: false,
    altKey: false,
    metaKey: false,
    preventDefault: () => {},
    getModifierState: () => false,
    ...k,
  }) as KeyboardEvent

const context = (over: Partial<KeyContext> = {}) =>
  ({
    term: { hasSelection: () => false, buffer: { active: { type: 'normal' } } },
    pty: { exited: false, send: mock() },
    blocks: { hasSelection: () => false, perform: mock(), clearSelection: mock() },
    kindRef: { current: 'shell' },
    claudeRef: { current: false },
    pastingRef: { current: 0 },
    historyReadyRef: { current: false },
    suggestionsRef: { current: [] },
    openHistory: mock(),
    openSearch: mock(),
    pick: mock(),
    dismiss: mock(),
    focusSuggestions: mock(),
    copy: mock(),
    paste: mock(),
    ...over,
  }) as KeyContext

test('Ctrl+C sem seleção vai para o shell; com Shift, copia; Ctrl+V cola', () => {
  const c = context()
  expect(handleTerminalKey(key({ key: 'c', ctrlKey: true }), c)).toBe(true)
  expect(handleTerminalKey(key({ key: 'C', ctrlKey: true, shiftKey: true }), c)).toBe(false)
  expect(handleTerminalKey(key({ key: 'v', ctrlKey: true }), c)).toBe(false)
  expect(c.copy).toHaveBeenCalledTimes(1)
  expect(c.paste).toHaveBeenCalledTimes(1)
})

test('Ctrl+R só abre o histórico no prompt', () => {
  expect(handleTerminalKey(key({ key: 'r', ctrlKey: true }), context())).toBe(true)
  const c = context({ historyReadyRef: { current: true } })
  expect(handleTerminalKey(key({ key: 'r', ctrlKey: true }), c)).toBe(false)
  expect(c.openHistory).toHaveBeenCalled()
})

test('Shift+Enter quebra a linha só com o Claude rodando', () => {
  expect(handleTerminalKey(key({ key: 'Enter', shiftKey: true }), context())).toBe(true)
  const c = context({ claudeRef: { current: true } })
  expect(handleTerminalKey(key({ key: 'Enter', shiftKey: true }), c)).toBe(false)
  expect(c.pty.send).toHaveBeenCalledWith('\x1b\r')
})

test('Enter no Claude espera a imagem colada ser salva', () => {
  const c = context({ claudeRef: { current: true }, pastingRef: { current: 1 } })
  expect(handleTerminalKey(key({ key: 'Enter' }), c)).toBe(false)
  c.pastingRef.current = 0
  expect(handleTerminalKey(key({ key: 'Enter' }), c)).toBe(true)
  expect(handleTerminalKey(key({ key: 'Enter' }), context({ pastingRef: { current: 1 } }))).toBe(true)
})

test('atalhos do painel', () => {
  expect(paneShortcut(key({ key: 'k', code: 'KeyK', ctrlKey: true, altKey: true }))).toBe('toggle')
  expect(paneShortcut(key({ key: ' ', code: 'Space', ctrlKey: true, shiftKey: true }))).toBe('quick')
  expect(paneShortcut(key({ key: 'x', code: 'KeyX', ctrlKey: true, shiftKey: true }))).toBe('copy-mode')
  const altGr = key({ key: 'k', code: 'KeyK', ctrlKey: true, altKey: true, getModifierState: () => true })
  expect(paneShortcut(altGr)).toBeNull()
})
