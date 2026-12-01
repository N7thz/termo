// biome-ignore-all lint/suspicious/noTemplateCurlyInString: são as variáveis do tasks.json
import { expect, test } from 'bun:test'
import { familyOfShell, planTask, quote, sortTasks, substitute, type TasksFile, type VsTask } from './tasks'

const task = (label: string, extra: Partial<VsTask> & { cmd?: string; argv?: string[] } = {}): VsTask => {
  const { cmd, argv, ...rest } = extra
  return {
    label,
    kind: 'shell',
    command: cmd ? { value: cmd, quoting: null } : null,
    args: (argv ?? []).map((value) => ({ value, quoting: null })),
    cwd: null,
    dependsOn: [],
    group: null,
    isDefault: false,
    detail: null,
    hide: false,
    background: false,
    hasEnv: false,
    ...rest,
  }
}

const file = (...tasks: VsTask[]): TasksFile => ({
  root: 'D:\\proj',
  tasks,
  env: { ALVO: 'x y' },
  home: 'C:\\Users\\eu',
  error: null,
})

const plan = (f: TasksFile, label: string, family: Parameters<typeof planTask>[2] = 'pwsh', cwd = 'D:\\proj') =>
  planTask(label, f, family, cwd)

test('variáveis comuns e as que não dá para resolver', () => {
  const f = file()
  expect(substitute('${workspaceFolder}${/}${workspaceFolderBasename} ${userHome} ${env:ALVO}|${env:NADA}', f)).toBe(
    'D:\\proj\\proj C:\\Users\\eu x y|',
  )
  expect(plan(file(task('a', { cmd: 'node ${file}' })), 'a')).toEqual({
    command: null,
    reason: 'usa ${file}, que o Termo não tem como resolver',
  })
})

test('citação por shell', () => {
  expect(quote('--fix', 'pwsh')).toBe('--fix')
  expect(quote('a b', 'pwsh')).toBe("'a b'")
  expect(quote('@x', 'pwsh')).toBe("'@x'")
  expect(quote("it's", 'bash')).toBe("'it'\\''s'")
  expect(quote('a\\b', 'bash')).toBe("'a\\b'")
  expect(quote('a b', 'cmd')).toBe('"a b"')
  expect(() => quote('%PATH% x', 'cmd')).toThrow()
})

test('shell é a linha como está; process e caminho com espaço são citados', () => {
  const f = file(
    task('linha', { cmd: 'echo oi && echo tchau' }),
    task('args', { cmd: 'eslint', argv: ['src dir', '--fix'] }),
    task('proc', { kind: 'process', cmd: 'C:\\Program Files\\x\\x.exe', argv: ['-v'] }),
  )
  expect(plan(f, 'linha')).toEqual({ command: 'echo oi && echo tchau', notes: [] })
  expect(plan(f, 'args')).toEqual({ command: "eslint 'src dir' --fix", notes: [] })
  expect(plan(f, 'proc')).toEqual({ command: "& 'C:\\Program Files\\x\\x.exe' -v", notes: [] })
  expect(plan(f, 'proc', 'cmd')).toMatchObject({ command: '"C:\\Program Files\\x\\x.exe" -v' })
})

test('roda na pasta do projeto ou na de options.cwd, sem mexer na da aba', () => {
  const f = file(task('a', { cmd: 'make' }), task('b', { cmd: 'make', cwd: './web' }))
  expect(plan(f, 'a', 'pwsh', 'd:/proj/')).toMatchObject({ command: 'make' })
  expect(plan(f, 'a', 'pwsh', 'D:\\proj\\src')).toMatchObject({
    command: "Push-Location 'D:\\proj'; try { make } finally { Pop-Location }",
  })
  expect(plan(f, 'b', 'bash')).toMatchObject({ command: "(cd 'D:\\proj\\web' && make)" })
  expect(plan(f, 'b', 'cmd')).toMatchObject({ command: 'pushd "D:\\proj\\web" && (make) & popd' })
})

test('dependsOn em ordem, parando na primeira falha', () => {
  const f = file(
    task('um', { cmd: 'one' }),
    task('dois', { cmd: 'two', dependsOn: ['um'] }),
    task('tudo', { dependsOn: ['um', 'dois'] }),
  )
  expect(plan(f, 'tudo')).toEqual({
    command: 'one; if ($?) { two }',
    notes: ['as dependências rodam uma depois da outra'],
  })
  expect(plan(f, 'dois', 'cmd')).toMatchObject({ command: 'one && two' })
  const dirs = file(task('um', { cmd: 'one', cwd: 'a' }), task('dois', { cmd: 'two', dependsOn: ['um'] }))
  expect(plan(dirs, 'dois')).toMatchObject({
    command:
      "Push-Location 'D:\\proj\\a'; try { one; $ok = $? } finally { Pop-Location }; if ($ok) { Push-Location 'D:\\proj'; try { two } finally { Pop-Location } }",
  })
})

test('o que não dá para rodar diz por quê', () => {
  const reason = (f: TasksFile, label: string) => {
    const p = plan(f, label)
    return p.command == null ? p.reason : p.command
  }
  expect(reason(file(task('a', { dependsOn: ['b'] }), task('b', { dependsOn: ['a'] })), 'a')).toContain('círculo')
  expect(reason(file(task('a', { dependsOn: ['x'] })), 'a')).toContain('não existe')
  expect(reason(file(task('a', { kind: 'gulp', cmd: 'x' })), 'a')).toContain('"gulp"')
  expect(reason(file(task('a')), 'a')).toBe('não tem comando')
  expect(
    reason(file(task('w', { cmd: 'w', background: true }), task('a', { cmd: 'a', dependsOn: ['w'] })), 'a'),
  ).toContain('segundo plano')
  expect(plan(file(task('a', { cmd: 'a' })), 'a', 'wsl').command).toBeNull()
  expect(plan(file(task('a', { cmd: 'a', hasEnv: true })), 'a')).toMatchObject({
    notes: ['options.env não é aplicado'],
  })
})

test('build e teste na frente, ocultas fora; família do shell', () => {
  const list = [
    task('lint'),
    task('t', { group: 'test' }),
    task('b2', { group: 'build' }),
    task('x', { hide: true }),
    task('b1', { group: 'build', isDefault: true }),
  ]
  expect(sortTasks(list).map((t) => t.label)).toEqual(['b1', 'b2', 't', 'lint'])
  expect(['pwsh', 'cmd', 'wsl:Ubuntu', 'ssh:h', 'auto'].map(familyOfShell)).toEqual([
    'pwsh',
    'cmd',
    'wsl',
    null,
    'pwsh',
  ])
})
