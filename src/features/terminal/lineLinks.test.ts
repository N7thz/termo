import { expect, test } from 'bun:test'
import { readFileSync } from 'node:fs'
import { Terminal as Headless } from '@xterm/headless'
import type { IBuffer } from '@xterm/xterm'
import { hardWrappedUrls, linkRange, logicalLine, touchesRow } from './lineLinks'

async function buffer(data: string, cols = 10) {
  const t = new Headless({ cols, rows: 6, allowProposedApi: true })
  await new Promise<void>((resolve) => t.write(data, resolve))
  return t.buffer.active as unknown as IBuffer
}

test('junta a linha quebrada e acha o trecho em qualquer linha física', async () => {
  const buf = await buffer('ab src/app.ts:12 fim')
  for (const y of [1, 2]) {
    const line = logicalLine(buf, y)
    expect(line.text).toBe('ab src/app.ts:12 fim')
    const start = line.text.indexOf('src/')
    const r = linkRange(line, start, start + 'src/app.ts:12'.length)
    expect(r).toEqual({ start: { x: 4, y: 1 }, end: { x: 6, y: 2 } })
    expect(touchesRow(r, 2)).toBe(true)
    expect(touchesRow(r, 3)).toBe(false)
  }
})

test('caractere largo antes do link não desloca o range', async () => {
  const buf = await buffer('界 a.ts', 20)
  const line = logicalLine(buf, 1)
  expect(line.text).toBe('界 a.ts')
  // 界 ocupa as colunas 1 e 2; o espaço é a 3 e o "a" a 4.
  expect(linkRange(line, 2, 6)).toEqual({ start: { x: 4, y: 1 }, end: { x: 7, y: 1 } })
  expect(linkRange(line, 0, 1)).toEqual({ start: { x: 1, y: 1 }, end: { x: 2, y: 1 } })
})

test('linhas sem quebra ficam separadas', async () => {
  const buf = await buffer('um\r\ndois')
  expect(logicalLine(buf, 1).text).toBe('um')
  expect(logicalLine(buf, 2).text).toBe('dois')
})

test('URL quebrada pelo programa em duas linhas vira um link só', async () => {
  // Como o Claude Code: a linha de cima vai até a borda (20 colunas), a de baixo continua depois do recuo.
  const buf = await buffer('  see https://exampl\r\n  e.com/a/b/c/d/e/f\r\n  fim', 20)
  for (const y of [1, 2]) {
    const [w] = hardWrappedUrls(buf, y, 20)
    expect(w.url).toBe('https://example.com/a/b/c/d/e/f')
    expect(w.ranges).toEqual([
      { start: { x: 7, y: 1 }, end: { x: 20, y: 1 } },
      { start: { x: 3, y: 2 }, end: { x: 19, y: 2 } },
    ])
  }
  expect(hardWrappedUrls(buf, 3, 20)).toEqual([])
})

test('URL que cabe e palavra comum na linha de baixo não se juntam', async () => {
  expect(hardWrappedUrls(await buffer('  ok https://x.com/a\r\n  Entao foi', 20), 1, 20)).toEqual([])
  // Linha de cima longe da borda: não houve quebra.
  expect(hardWrappedUrls(await buffer('https://x.com/a\r\n  b/c', 20), 1, 20)).toEqual([])
})

test('os campos internos do xterm que o refreshLinksOnChange usa continuam lá', () => {
  // Se este teste quebrar depois de atualizar o @xterm/xterm, ajuste o refreshLinksOnChange (lineLinks.ts).
  const root = 'node_modules/@xterm/xterm'
  const src = readFileSync(`${root}/src/browser/Linkifier.ts`, 'utf8')
  const lib = readFileSync(`${root}/lib/xterm.mjs`, 'utf8')
  for (const name of ['_activeLine', '_lastMouseEvent', '_lastBufferCell', '_isMouseOut', '_handleMouseMove']) {
    expect(src).toContain(name)
    expect(lib).toContain(name)
  }
  expect(readFileSync(`${root}/src/browser/CoreBrowserTerminal.ts`, 'utf8')).toContain('public get linkifier()')
  expect(readFileSync(`${root}/src/browser/public/Terminal.ts`, 'utf8')).toContain('_core')
})
