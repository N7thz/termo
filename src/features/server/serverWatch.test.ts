import { expect, test } from 'bun:test'
import type { Terminal } from '@xterm/xterm'
import type { ServerInfo } from './server'
import { ServerWatch } from './serverWatch'

/** Terminal de mentira: só o que o ServerWatch usa (marcas OSC, linhas do buffer, marcadores). */
function fakeTerm() {
  const lines: string[] = []
  const osc = new Map<number, (data: string) => boolean>()
  let parsed: () => void = () => {}
  let scrolled = -1
  const term = {
    parser: {
      registerOscHandler: (id: number, fn: (data: string) => boolean) => {
        osc.set(id, fn)
        return { dispose() {} }
      },
    },
    onWriteParsed: (fn: () => void) => {
      parsed = fn
      return { dispose() {} }
    },
    buffer: {
      active: {
        type: 'normal',
        baseY: 0,
        get cursorY() {
          return lines.length
        },
        getLine: (row: number) =>
          row < lines.length ? { isWrapped: false, translateToString: () => lines[row] } : undefined,
      },
    },
    registerMarker: (offset: number) => ({ line: lines.length + offset, isDisposed: false, dispose() {} }),
    scrollToBottom: () => {
      scrolled = Number.MAX_SAFE_INTEGER
    },
    scrollToLine: (row: number) => {
      scrolled = row
    },
  }
  return {
    term: term as unknown as Terminal,
    run(command: string) {
      osc.get(633)?.(`E;${command}`)
      osc.get(133)?.('C')
    },
    print(...more: string[]) {
      lines.push(...more)
      parsed()
    },
    end(code: number) {
      osc.get(133)?.(`D;${code}`)
    },
    scrolled: () => scrolled,
  }
}

function setup() {
  const t = fakeTerm()
  const seen: (ServerInfo | null)[] = []
  const restarted: string[] = []
  const watch = new ServerWatch(t.term, {
    onChange: (i) => seen.push(i),
    onRestart: (c) => restarted.push(c),
    now: () => 1000,
  })
  return { t, watch, seen, restarted, last: () => seen[seen.length - 1] }
}

test('comando comum não vira servidor', () => {
  const { t, seen } = setup()
  t.run('git status')
  t.print('On branch main')
  t.end(0)
  expect(seen).toEqual([])
})

test('sobe, mostra o endereço, erro leva ao marcador e cai', () => {
  const { t, watch, last } = setup()
  t.run('bun dev')
  expect(last()?.status).toBe('starting')
  t.print('$ next dev', '- Local: http://localhost:3000', ' ✓ Ready in 1.2s')
  expect(last()?.status).toBe('up')
  expect(last()?.urls).toEqual(['http://localhost:3000'])
  t.print('Failed to compile.', ' ⨯ ./src/page.tsx')
  expect(last()?.status).toBe('error')
  expect(last()?.errors).toBe(2)
  watch.jumpTo('error')
  expect(t.scrolled()).toBe(1)
  t.end(1)
  expect(last()?.status).toBe('crashed')
  // O próximo comando tira a barra.
  t.run('ls')
  expect(last()).toBeNull()
})

test('Ctrl+C para sem contar como queda', () => {
  const { t, watch, last } = setup()
  t.run('npm run dev')
  t.print('Local: http://localhost:5173/')
  watch.noteInterrupt()
  expect(last()?.status).toBe('stopping')
  t.end(-1073741510)
  expect(last()?.status).toBe('stopped')
})

test('reiniciar roda o mesmo comando no próximo prompt', () => {
  const { t, watch, last, restarted } = setup()
  t.run('bun dev')
  t.print('- Local: http://localhost:3000')
  watch.restart()
  expect(last()?.status).toBe('restarting')
  watch.promptReady()
  expect(restarted).toEqual([])
  t.end(130)
  expect(last()?.status).toBe('restarting')
  watch.promptReady()
  expect(restarted).toEqual(['bun dev'])
  t.run('bun dev')
  expect(last()?.status).toBe('starting')
})

test('reiniciar depois de cair roda na hora', () => {
  const { t, watch, restarted } = setup()
  t.run('node server.js')
  t.end(1)
  watch.restart()
  expect(restarted).toEqual(['node server.js'])
})

test('Ctrl+C no prompt depois de a porta ocupada encerrar o processo não prende a barra em "Parando"', () => {
  const { t, watch, last } = setup()
  t.run('bun dev')
  t.print('error: listen EADDRINUSE: address already in use :::3000')
  t.end(1)
  expect(last()?.status).toBe('port-busy')
  expect(watch.isRunning).toBe(false)
  watch.noteInterrupt()
  expect(last()?.status).toBe('port-busy')
})

test('Ctrl+C no prompt depois de cair não muda nada', () => {
  const { t, watch, last } = setup()
  t.run('node server.js')
  t.end(1)
  watch.noteInterrupt()
  expect(last()?.status).toBe('crashed')
})

test('"Ver erro" sem linha de erro reconhecida vai para o fim da saída', () => {
  const { t, watch } = setup()
  t.run('node server.js')
  t.print('algo deu muito errado', 'saindo')
  t.end(3)
  watch.jumpTo('error')
  expect(t.scrolled()).toBe(Number.MAX_SAFE_INTEGER)
})
