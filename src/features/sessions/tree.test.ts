import { describe, expect, test } from 'bun:test'
import type { TabSummary } from './board'
import { buildTabTree, descendantCount, memoryText, procsByPty, type TabProcess, visibleProcs } from './tree'

const tab = (key: number, more: Partial<TabSummary> = {}): TabSummary => ({
  key,
  num: key,
  title: `aba ${key}`,
  kind: 'shell',
  cwd: null,
  agent: null,
  sessionId: null,
  server: null,
  ...more,
})
const keys = (nodes: { key: number }[]) => nodes.map((n) => n.key)

describe('buildTabTree', () => {
  test('filhas sob a mãe, Gerente primeiro e soltas à parte', () => {
    const t = buildTabTree([
      tab(1),
      tab(2, { kind: 'claude' }),
      tab(3, { parent: 2 }),
      tab(4, { kind: 'claude', manager: true }),
      tab(5, { parent: 3 }),
    ])
    expect(keys(t.linked)).toEqual([4, 2])
    expect(keys(t.loose)).toEqual([1])
    expect(keys(t.linked[1].children)).toEqual([3])
    expect(keys(t.linked[1].children[0].children)).toEqual([5])
    expect(descendantCount(t.linked[1])).toBe(2)
    expect(t.hasLinks && t.hasManager).toBe(true)
  })

  test('mãe fechada vira nó sem aba, com as filhas', () => {
    const t = buildTabTree([tab(1), tab(7, { parent: 3 }), tab(8, { parent: 3 })])
    expect(keys(t.linked)).toEqual([3])
    expect(t.linked[0].tab).toBeNull()
    expect(keys(t.linked[0].children)).toEqual([7, 8])
  })

  test('ciclo e mãe dela mesma não travam', () => {
    const t = buildTabTree([tab(1, { parent: 2 }), tab(2, { parent: 1 }), tab(3, { parent: 3 })])
    expect(t.hasLinks).toBe(false)
    expect(keys(t.loose)).toEqual([1, 2, 3])
  })

  test('sem vínculos: tudo solto', () => {
    const t = buildTabTree([tab(1), tab(2)])
    expect(t.linked).toEqual([])
    expect(t.hasLinks || t.hasManager).toBe(false)
  })
})

describe('processos', () => {
  const p = (pid: number, depth = 1, memory = 0): TabProcess => ({
    ptyId: 7,
    pid,
    parent: 1,
    name: 'node.exe',
    depth,
    memory,
  })

  test('agrupa por terminal e junta as portas', () => {
    const m = procsByPty(
      [p(10), p(11, 2), { ...p(20), ptyId: 8 }],
      [
        { pid: 11, port: 5173 },
        { pid: 11, port: 24678 },
        { pid: 11, port: 5173 },
      ],
    )
    expect(m.get(7)?.map((r) => r.pid)).toEqual([10, 11])
    expect(m.get(7)?.[1].ports).toEqual([5173, 24678])
    expect(m.get(8)?.length).toBe(1)
  })

  test('mais de 8: mostra 5 e conta o resto', () => {
    const rows = procsByPty(Array.from({ length: 9 }, (_, i) => p(i + 1))).get(7) ?? []
    expect(visibleProcs(rows, false).rows.length).toBe(5)
    expect(visibleProcs(rows, false).hidden).toBe(4)
    expect(visibleProcs(rows, true).hidden).toBe(0)
    expect(visibleProcs(rows.slice(0, 8), false).hidden).toBe(0)
  })

  test('memória', () => {
    expect(memoryText(0)).toBe('')
    expect(memoryText(312 * 1024 * 1024)).toBe('312 MB')
    expect(memoryText(1.4 * 1024 ** 3)).toBe('1,4 GB')
  })
})
