/**
 * Tipo de um arquivo pelo nome, para o card do terminal: ícone, rótulo curto, tom do tema e se o visualizador
 * do Termo sabe mostrá-lo. Funções puras (o ícone é só um nome; o componente escolhe o do lucide).
 */

export type FileIcon =
  | 'text'
  | 'sheet'
  | 'slides'
  | 'image'
  | 'video'
  | 'audio'
  | 'archive'
  | 'json'
  | 'code'
  | 'config'
  | 'run'
  | 'file'

/** Tons do tema (--tone-* vêm da paleta ANSI; `accent` e `muted` são os tokens da interface). */
export type FileTone = 'red' | 'blue' | 'green' | 'yellow' | 'magenta' | 'cyan' | 'accent' | 'muted'

/** O que o backend devolve sobre o arquivo (`file_info`, editor.rs). */
export interface FileInfo {
  /** Caminho completo. */
  path: string
  size: number
  /** Última modificação em ms desde 1970, ou `null`. */
  modified: number | null
  /** Abre no app padrão sem rodar nada. */
  openable: boolean
}

export interface FileType {
  icon: FileIcon
  /** "PDF", "Planilha", "Imagem PNG", "Código TS"... */
  label: string
  tone: FileTone
  /** O visualizador do Termo mostra (texto, código, Markdown, imagem). */
  viewable: boolean
}

interface Group {
  exts: string[]
  icon: FileIcon
  tone: FileTone
  viewable: boolean
  /** Rótulo fixo, ou função da extensão em maiúsculas. */
  label: string | ((ext: string) => string)
}

const GROUPS: Group[] = [
  { exts: ['pdf'], icon: 'text', tone: 'red', viewable: false, label: 'PDF' },
  { exts: ['doc', 'docx', 'odt', 'rtf'], icon: 'text', tone: 'blue', viewable: false, label: 'Documento' },
  { exts: ['xls', 'xlsx', 'xlsm', 'ods'], icon: 'sheet', tone: 'green', viewable: false, label: 'Planilha' },
  { exts: ['csv', 'tsv'], icon: 'sheet', tone: 'green', viewable: true, label: (e) => e },
  { exts: ['ppt', 'pptx', 'odp', 'key'], icon: 'slides', tone: 'yellow', viewable: false, label: 'Apresentação' },
  {
    exts: ['png', 'jpg', 'jpeg', 'gif', 'webp', 'bmp', 'ico', 'svg', 'tif', 'tiff', 'avif'],
    icon: 'image',
    tone: 'magenta',
    viewable: true,
    label: (e) => `Imagem ${e}`,
  },
  {
    exts: ['mp4', 'webm', 'mkv', 'mov', 'avi'],
    icon: 'video',
    tone: 'blue',
    viewable: false,
    label: (e) => `Vídeo ${e}`,
  },
  {
    exts: ['mp3', 'wav', 'ogg', 'flac', 'aac', 'opus', 'm4a'],
    icon: 'audio',
    tone: 'magenta',
    viewable: false,
    label: (e) => `Áudio ${e}`,
  },
  {
    exts: ['zip', 'rar', '7z', 'gz', 'tgz', 'tar', 'bz2', 'xz'],
    icon: 'archive',
    tone: 'yellow',
    viewable: false,
    label: (e) => `Compactado ${e}`,
  },
  { exts: ['json', 'jsonc', 'json5'], icon: 'json', tone: 'yellow', viewable: true, label: 'JSON' },
  { exts: ['md', 'mdx', 'markdown'], icon: 'text', tone: 'accent', viewable: true, label: 'Markdown' },
  { exts: ['txt'], icon: 'text', tone: 'muted', viewable: true, label: 'Texto' },
  { exts: ['log'], icon: 'text', tone: 'muted', viewable: true, label: 'Log' },
  {
    exts: ['yaml', 'yml', 'toml', 'ini', 'cfg', 'conf', 'env', 'lock', 'xml'],
    icon: 'config',
    tone: 'cyan',
    viewable: true,
    label: (e) => `Configuração ${e}`,
  },
  {
    exts: ['exe', 'msi', 'bat', 'cmd', 'ps1', 'psm1', 'sh', 'com', 'lnk', 'appx', 'msix'],
    icon: 'run',
    tone: 'red',
    viewable: false,
    label: (e) => (['exe', 'msi', 'com', 'appx', 'msix'].includes(e.toLowerCase()) ? 'Programa' : `Script ${e}`),
  },
  {
    exts: [
      'ts',
      'tsx',
      'mts',
      'cts',
      'js',
      'jsx',
      'mjs',
      'cjs',
      'rs',
      'py',
      'go',
      'java',
      'kt',
      'c',
      'h',
      'cc',
      'cpp',
      'hpp',
      'cs',
      'swift',
      'php',
      'rb',
      'lua',
      'html',
      'htm',
      'vue',
      'svelte',
      'astro',
      'css',
      'scss',
      'less',
      'sql',
      'graphql',
      'gql',
      'proto',
      'dart',
      'zig',
      'ex',
      'exs',
      'scala',
      'r',
      'prisma',
    ],
    icon: 'code',
    tone: 'accent',
    viewable: true,
    label: (e) => `Código ${e}`,
  },
]

const BY_EXT = new Map<string, Group>(GROUPS.flatMap((g) => g.exts.map((e) => [e, g] as const)))

/** Nomes sem extensão que são texto conhecido. */
const PLAIN_NAMES = new Set(['dockerfile', 'makefile', 'license', 'readme', '.gitignore', '.editorconfig', '.env'])

export function fileType(path: string): FileType {
  const name = (path.split(/[\\/]/).pop() ?? path).toLowerCase()
  const dot = name.lastIndexOf('.')
  const ext = dot > 0 ? name.slice(dot + 1) : ''
  const group = BY_EXT.get(ext)
  if (group) {
    const upper = ext.toUpperCase()
    return {
      icon: group.icon,
      label: typeof group.label === 'string' ? group.label : group.label(upper),
      tone: group.tone,
      viewable: group.viewable,
    }
  }
  if (PLAIN_NAMES.has(name) || name.startsWith('.env.'))
    return { icon: 'config', label: 'Texto', tone: 'cyan', viewable: true }
  return { icon: 'file', label: ext ? `Arquivo ${ext.toUpperCase()}` : 'Arquivo', tone: 'muted', viewable: false }
}

const TIME = new Intl.DateTimeFormat('pt-BR', { hour: '2-digit', minute: '2-digit' })
const DAY = new Intl.DateTimeFormat('pt-BR', { day: 'numeric', month: 'short' })
const DAY_YEAR = new Intl.DateTimeFormat('pt-BR', { day: 'numeric', month: 'short', year: 'numeric' })

const startOfDay = (d: Date) => new Date(d.getFullYear(), d.getMonth(), d.getDate()).getTime()

/** "hoje às 14:03", "ontem às 09:12", "12 de nov.", "3 de mar. de 2025" (ano só quando é outro). */
export function formatModified(ms: number, now: Date = new Date()): string {
  const date = new Date(ms)
  const days = Math.round((startOfDay(now) - startOfDay(date)) / 86_400_000)
  if (days === 0) return `hoje às ${TIME.format(date)}`
  if (days === 1) return `ontem às ${TIME.format(date)}`
  return (date.getFullYear() === now.getFullYear() ? DAY : DAY_YEAR).format(date)
}
