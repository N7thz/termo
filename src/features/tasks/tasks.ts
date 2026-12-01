/**
 * Monta o comando de uma tarefa do `.vscode/tasks.json` para o shell da aba: variáveis (`${workspaceFolder}`,
 * `${env:X}`...), citação dos argumentos, `options.cwd` e `dependsOn` em sequência. Só lógica pura.
 */
import type { ShellFamily } from '../node-version/scripts'

export interface TaskArg {
  value: string
  /** `escape`, `strong` ou `weak`. */
  quoting: string | null
}

/** Como o backend manda (src-tauri/src/tasks.rs). */
export interface VsTask {
  label: string
  kind: string
  command: TaskArg | null
  args: TaskArg[]
  cwd: string | null
  dependsOn: string[]
  group: string | null
  isDefault: boolean
  detail: string | null
  hide: boolean
  background: boolean
  hasEnv: boolean
}

export interface TasksFile {
  /** Pasta que contém o `.vscode`. */
  root: string
  tasks: VsTask[]
  env: Record<string, string>
  home: string
  error: string | null
}

export type TaskPlan = { command: string; notes: string[] } | { command: null; reason: string }

class Unsupported extends Error {}

const trimSlash = (p: string) => p.replace(/(?<=[^:\\/])[\\/]+$/, '')
const samePath = (a: string, b: string) =>
  trimSlash(a).replace(/\//g, '\\').toLowerCase() === trimSlash(b).replace(/\//g, '\\').toLowerCase()

/** Troca as variáveis do VS Code; as que dependem do editor (`${file}`, `${input:...}`) não têm como resolver. */
export function substitute(text: string, file: Pick<TasksFile, 'root' | 'env' | 'home'>): string {
  return text.replace(/\$\{([^}]*)\}/g, (whole, name: string) => {
    if (name === 'workspaceFolder' || name === 'workspaceRoot' || name === 'cwd') return file.root
    if (name === 'workspaceFolderBasename') return trimSlash(file.root).split(/[\\/]/).pop() ?? ''
    if (name === 'userHome') return file.home
    if (name === 'pathSeparator' || name === '/') return '\\'
    if (name.startsWith('env:')) return file.env[name.slice(4)] ?? ''
    throw new Unsupported(`usa ${whole}, que o Termo não tem como resolver`)
  })
}

/** O que cada shell aceita sem aspas. */
const PLAIN: Record<Exclude<ShellFamily, 'wsl'>, RegExp> = {
  pwsh: /^(?!@)[\w.\-/\\:=+@]+$/,
  powershell: /^(?!@)[\w.\-/\\:=+@]+$/,
  bash: /^[\w.\-/:=+@]+$/,
  cmd: /^[\w.\-/\\:=+@]+$/,
}

export function quote(value: string, family: ShellFamily, always = false): string {
  if (family === 'wsl') throw new Unsupported('as tarefas não rodam no WSL')
  if (!always && PLAIN[family].test(value)) return value
  if (family === 'bash') return `'${value.replace(/'/g, `'\\''`)}'`
  if (family === 'cmd') {
    if (/["%]/.test(value)) throw new Unsupported('tem aspas ou % que o cmd não deixa citar com segurança')
    return `"${value}"`
  }
  return `'${value.replace(/'/g, "''")}'`
}

const powershell = (family: ShellFamily) => family === 'pwsh' || family === 'powershell'

/** A linha de uma tarefa (sem `cd`), ou `null` quando ela só agrupa outras (`dependsOn`). */
function commandLine(task: VsTask, file: TasksFile, family: ShellFamily): string | null {
  if (!task.command) {
    if (task.dependsOn.length > 0) return null
    throw new Unsupported('não tem comando')
  }
  if (task.kind !== 'shell' && task.kind !== 'process') {
    throw new Unsupported(`tarefas do tipo "${task.kind}" não são suportadas`)
  }
  const sub = (s: string) => substitute(s, file)
  const command = sub(task.command.value)
  const args = task.args.map((a) => quote(sub(a.value), family, a.quoting === 'strong'))
  let head = command
  const isPath = /[\\/]/.test(command) && /\s/.test(command) && !/^["']/.test(command)
  // `process`: o comando é um executável. `shell`: é uma linha do shell, citada só se for um caminho com espaços.
  if (task.kind === 'process' || task.command.quoting === 'strong' || (args.length > 0 && isPath)) {
    head = quote(command, family, task.command.quoting === 'strong')
    if (head !== command && powershell(family)) head = `& ${head}`
  }
  const line = [head, ...args].join(' ').trim()
  if (/[\r\n\0]/.test(line)) throw new Unsupported('o comando tem mais de uma linha')
  return line
}

/** A pasta da tarefa: `options.cwd` (relativa à do projeto) ou a do projeto. */
function taskDir(task: VsTask, file: TasksFile): string {
  if (!task.cwd) return file.root
  const dir = substitute(task.cwd, file)
  const absolute = /^([a-z]:[\\/]|[\\/])/i.test(dir)
  return absolute ? dir : `${trimSlash(file.root)}\\${dir.replace(/^\.[\\/]?/, '')}`.replace(/\\$/, '')
}

/** A tarefa e as dependências dela, na ordem de rodar, cada uma uma vez. */
function runOrder(label: string, file: TasksFile): VsTask[] {
  const out: VsTask[] = []
  const done = new Set<string>()
  const stack = new Set<string>()
  const visit = (name: string, root: boolean) => {
    if (done.has(name)) return
    if (stack.has(name)) throw new Unsupported(`dependsOn em círculo em "${name}"`)
    const task = file.tasks.find((t) => t.label === name)
    if (!task) throw new Unsupported(`depende de "${name}", que não existe no tasks.json`)
    if (!root && task.background) {
      throw new Unsupported(`depende de "${name}", que fica rodando em segundo plano`)
    }
    stack.add(name)
    for (const dep of task.dependsOn) visit(dep, false)
    stack.delete(name)
    done.add(name)
    out.push(task)
  }
  visit(label, true)
  return out
}

/** Roda os passos em ordem, o seguinte só se o anterior deu certo. */
function chain(lines: string[], family: ShellFamily): string {
  if (powershell(family)) return lines.reduceRight((rest, line) => (rest ? `${line}; if ($?) { ${rest} }` : line), '')
  return lines.join(' && ')
}

/** Os passos numa pasta só: entra nela, roda e volta, sem mexer na pasta da aba. */
function inDir(dir: string, body: string, family: ShellFamily): string {
  if (family === 'bash') return `(cd ${quote(dir, family, true)} && ${body})`
  if (family === 'cmd') return `pushd ${quote(dir, family, true)} && (${body}) & popd`
  return `Push-Location ${quote(dir, family, true)}; try { ${body} } finally { Pop-Location }`
}

/** Passos em pastas diferentes, cada um entrando na sua. */
function chainDirs(steps: { dir: string; line: string }[], family: ShellFamily): string {
  if (family === 'bash') return steps.map((s) => inDir(s.dir, s.line, family)).join(' && ')
  if (family === 'cmd') return steps.map((s) => `pushd ${quote(s.dir, family, true)} && ${s.line} && popd`).join(' && ')
  return steps.reduceRight((rest, s) => {
    const body = rest ? `${s.line}; $ok = $?` : s.line
    const step = inDir(s.dir, body, family)
    return rest ? `${step}; if ($ok) { ${rest} }` : step
  }, '')
}

/** O comando que roda a tarefa no shell da aba, que está em `cwd`; ou por que não dá. */
export function planTask(label: string, file: TasksFile, family: ShellFamily, cwd: string | null): TaskPlan {
  try {
    if (family === 'wsl') throw new Unsupported('as tarefas não rodam no WSL')
    const tasks = runOrder(label, file)
    const steps = tasks.flatMap((t) => {
      const line = commandLine(t, file, family)
      return line == null ? [] : [{ dir: taskDir(t, file), line }]
    })
    if (steps.length === 0) throw new Unsupported('não tem comando')
    const notes: string[] = []
    if (tasks.some((t) => t.hasEnv)) notes.push('options.env não é aplicado')
    if (tasks.some((t) => t.dependsOn.length > 1)) notes.push('as dependências rodam uma depois da outra')
    const [{ dir }] = steps
    const command = steps.every((s) => samePath(s.dir, dir))
      ? cwd && samePath(dir, cwd)
        ? chain(
            steps.map((s) => s.line),
            family,
          )
        : inDir(
            dir,
            chain(
              steps.map((s) => s.line),
              family,
            ),
            family,
          )
      : chainDirs(steps, family)
    return { command, notes }
  } catch (err) {
    if (err instanceof Unsupported) return { command: null, reason: err.message }
    throw err
  }
}

/** Visíveis, com as de build e teste na frente (a padrão de cada grupo primeiro); o resto na ordem do arquivo. */
export function sortTasks(tasks: readonly VsTask[]): VsTask[] {
  const rank = (t: VsTask) => {
    const group = t.group === 'build' ? 0 : t.group === 'test' ? 1 : null
    if (group == null) return 4
    return t.isDefault ? group : group + 2
  }
  return tasks
    .filter((t) => !t.hide)
    .map((t, i) => ({ t, i }))
    .sort((a, b) => rank(a.t) - rank(b.t) || a.i - b.i)
    .map(({ t }) => t)
}

export function groupLabel(t: Pick<VsTask, 'group'>): string | null {
  return t.group === 'build' ? 'build' : t.group === 'test' ? 'teste' : null
}

/** Família do shell pelo perfil da aba (`pwsh`, `cmd`, `wsl:Ubuntu`...); `null` em aba SSH. */
export function familyOfShell(shell: string): ShellFamily | null {
  if (shell.startsWith('ssh:')) return null
  if (shell.startsWith('wsl')) return 'wsl'
  return shell === 'cmd' || shell === 'bash' || shell === 'powershell' ? shell : 'pwsh'
}
