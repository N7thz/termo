import { describe, expect, test } from 'bun:test'
import { Terminal as Headless } from '@xterm/headless'
import type { Terminal } from '@xterm/xterm'
import { ShellIntegration } from './shellIntegration'

const osc = (body: string) => `\x1b]${body}\x07`
const promptWith = (text: string) => `${osc('133;A')}${text}${osc('133;B')}`

function setup() {
  const headless = new Headless({ cols: 20, rows: 10, allowProposedApi: true })
  const cwds: string[] = []
  const idle: boolean[] = []
  let prompts = 0
  const shell = new ShellIntegration(
    headless as unknown as Terminal,
    (cwd) => cwds.push(cwd),
    () => prompts++,
    (value) => idle.push(value),
  )
  const write = (data: string) => new Promise<void>((resolve) => headless.write(data, resolve))
  return { shell, cwds, idle, write, prompts: () => prompts }
}

describe('ShellIntegration', () => {
  test('633;P guarda a pasta e o node, e só avisa a pasta quando muda', async () => {
    const t = setup()
    expect(t.shell.cwd).toBeNull()
    expect(t.shell.node).toBeNull()
    await t.write(osc('633;P;Cwd=D:\\a b;c') + osc('633;P;Node=C:\\node\\node.exe'))
    await t.write(osc('633;P;Cwd=D:\\a b;c') + osc('633;P;Cwd=D:\\x') + osc('633;P;Node='))
    expect(t.cwds).toEqual(['D:\\a b;c', 'D:\\x'])
    expect(t.shell.cwd).toBe('D:\\x')
    expect(t.shell.node).toBe('')
  })

  test('sem as marcas não está no prompt', async () => {
    const t = setup()
    await t.write('$ ls\r\n')
    expect(t.shell.atPrompt).toBe(false)
    expect(t.shell.readInput()).toBeNull()
    expect(t.shell.inputColumn).toBe(0)
  })

  test('depois do 133;B lê o que foi digitado, mesmo quebrando a linha', async () => {
    const t = setup()
    await t.write(promptWith('PS D:\\x> '))
    expect(t.shell.atPrompt).toBe(true)
    expect(t.shell.inputColumn).toBe(9)
    expect(t.shell.readInput()).toBe('')
    await t.write('git commit -m "uma mensagem"')
    expect(t.shell.readInput()).toBe('git commit -m "uma mensagem"')
    expect(t.prompts()).toBe(1)
    expect(t.idle).toEqual([false, true])
  })

  test('133;C, 133;A e o Enter tiram do prompt; o 133;D sozinho não', async () => {
    for (const mark of ['133;C', '133;A']) {
      const t = setup()
      await t.write(promptWith('> ') + osc('133;D;0'))
      expect(t.shell.atPrompt).toBe(true)
      await t.write(osc(mark))
      expect(t.shell.atPrompt).toBe(false)
      expect(t.shell.readInput()).toBeNull()
      expect(t.idle.at(-1)).toBe(false)
    }
    const t = setup()
    await t.write(promptWith('> '))
    t.shell.commandSubmitted()
    expect(t.shell.atPrompt).toBe(false)
    await t.write(`\r\n${promptWith('> ')}`)
    expect(t.shell.atPrompt).toBe(true)
  })

  test('depois do dispose as marcas não mexem mais nela', async () => {
    const t = setup()
    await t.write(osc('633;P;Cwd=D:\\a') + promptWith('> '))
    t.shell.dispose()
    expect(t.shell.atPrompt).toBe(false)
    await t.write(osc('633;P;Cwd=D:\\b') + promptWith('> '))
    expect(t.shell.cwd).toBe('D:\\a')
    expect(t.prompts()).toBe(1)
  })
})
