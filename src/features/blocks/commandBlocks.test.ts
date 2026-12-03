import { describe, expect, test } from 'bun:test'
import { Terminal as Headless } from '@xterm/headless'
import type { Terminal } from '@xterm/xterm'
import { ShellIntegration } from '../autocomplete/shellIntegration'
import { type BlockCallbacks, CommandBlocks, type FinishedBlock } from './commandBlocks'

const BEL = '\x07'
const osc = (body: string) => `\x1b]${body}${BEL}`

/** O que o `PWSH_INTEGRATION` (shell.rs) escreve entre um comando e a linha digitada. */
const prompt = (code: number, cwd: string) =>
  `${osc(`133;D;${code}`)}${osc(`633;P;Cwd=${cwd}`)}${osc('133;A')}PS> ${osc('133;B')}`
/** O que o `PWSH_COMMAND_MARKS` escreve quando a linha é aceita (`escaped` já como o shell manda). */
const accept = (typed: string, escaped = typed) => `${typed}\r\n${osc(`633;E;${escaped}`)}${osc('133;C')}`

/** Um terminal sem tela com a integração e os blocos, ligados na ordem do TerminalView. */
function setup(extra: Partial<BlockCallbacks> = {}) {
  const headless = new Headless({ cols: 40, rows: 10, allowProposedApi: true })
  // O headless não desenha: as decorações não existem nele.
  const term = Object.assign(headless, { registerDecoration: () => undefined }) as unknown as Terminal
  const shell = new ShellIntegration(term)
  const finished: FinishedBlock[] = []
  let started = 0
  const blocks = new CommandBlocks(term, {
    copy: () => undefined,
    failColor: () => 'red',
    cwd: () => shell.cwd,
    commandStarted: () => started++,
    finished: (b) => finished.push(b),
    ...extra,
  })
  const write = (data: string) => new Promise<void>((resolve) => headless.write(data, resolve))
  return { shell, blocks, finished, write, started: () => started }
}

describe('CommandBlocks com as marcas OSC 133/633', () => {
  test('bloco com comando, saída, código de saída e pasta', async () => {
    const t = setup()
    await t.write(prompt(0, 'D:\\api'))
    await t.write(accept('bun test'))
    await t.write('um\r\ndois\r\n')
    // A pasta muda no prompt seguinte; o bloco guarda a de quando o comando começou.
    await t.write(prompt(2, 'D:\\outra'))
    expect(t.finished).toEqual([
      {
        command: 'bun test',
        exitCode: 2,
        cwd: 'D:\\api',
        lines: [
          { text: 'um', line: 1 },
          { text: 'dois', line: 2 },
        ],
      },
    ])
    expect(t.blocks.lastFailed()).toMatchObject({
      command: 'bun test',
      output: 'um\ndois',
      exitCode: 2,
      cwd: 'D:\\api',
    })
  })

  test('comando que deu certo não conta como falha, e linha quebrada volta inteira', async () => {
    const t = setup()
    const long = 'x'.repeat(100)
    await t.write(`${prompt(0, 'D:\\api') + accept('cat longo')}${long}\r\n${prompt(0, 'D:\\api')}`)
    expect(t.finished[0].exitCode).toBe(0)
    expect(t.finished[0].lines).toEqual([{ text: long, line: 1 }])
    expect(t.blocks.lastFailed()).toBeNull()
  })

  test('comando escapado no 633;E chega como foi digitado', async () => {
    const t = setup()
    const command = 'echo a;b \\\\srv\\x "c"\necho d'
    // Mesmas trocas do PWSH_COMMAND_MARKS: `\` → `\\`, `;` → `\x3b`, quebra → `\x0a`.
    const escaped = command.replaceAll('\\', '\\\\').replaceAll(';', '\\x3b').replaceAll('\n', '\\x0a')
    await t.write(prompt(0, 'D:\\api') + accept('echo', escaped) + prompt(0, 'D:\\api'))
    expect(t.finished.map((b) => b.command)).toEqual([command])
  })

  test('C sem D: o comando segue rodando e não vira bloco terminado', async () => {
    const t = setup()
    await t.write(`${prompt(0, 'D:\\api')}${accept('bun dev')}`)
    await t.write('no ar\r\n'.repeat(20))
    expect(t.started()).toBe(1)
    expect(t.finished).toEqual([])
    expect(t.blocks.lastFailed()).toBeNull()
    expect(t.blocks.stickyAt(5)).toMatchObject({ command: 'bun dev', running: true, exitCode: null, promptLine: 0 })
  })

  test('D sem C não cria bloco (primeiro prompt, ou Ctrl+C na linha)', async () => {
    const t = setup()
    await t.write(prompt(1, 'D:\\api'))
    await t.write(`\r\n${prompt(1, 'D:\\api')}`)
    expect(t.started()).toBe(0)
    expect(t.finished).toEqual([])
    expect(t.blocks.lastFailed()).toBeNull()
  })

  test('Enter numa linha vazia não vira bloco', async () => {
    const t = setup()
    await t.write(prompt(0, 'D:\\api') + accept('') + prompt(0, 'D:\\api'))
    expect(t.started()).toBe(1)
    expect(t.finished).toEqual([])
  })

  test('o comando de um bloco não passa para o seguinte', async () => {
    const t = setup()
    await t.write(prompt(0, 'D:\\api') + accept('primeiro') + prompt(0, 'D:\\api'))
    // Um `C` sem `633;E` (outro shell): sem comando, sem bloco.
    await t.write(`\r\n${osc('133;C')}saida\r\n${prompt(0, 'D:\\api')}`)
    expect(t.finished.map((b) => b.command)).toEqual(['primeiro'])
  })

  test('D sem código, ou com código que não é número, fica sem código de saída', async () => {
    const t = setup()
    for (const end of ['133;D', '133;D;abc']) {
      await t.write(`${osc('133;A')}PS> ${osc('133;B')}${accept('x')}${osc(end)}`)
    }
    expect(t.finished.map((b) => b.exitCode)).toEqual([null, null])
  })

  test('marcas partidas entre dois pacotes da saída', async () => {
    const t = setup()
    const all = `${prompt(0, 'D:\\api') + accept('git status')}limpo\r\n${prompt(0, 'D:\\api')}`
    for (const char of all) await t.write(char)
    expect(t.finished).toEqual([
      { command: 'git status', exitCode: 0, cwd: 'D:\\api', lines: [{ text: 'limpo', line: 1 }] },
    ])
  })
})
