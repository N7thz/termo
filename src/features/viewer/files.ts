/** Regras puras do visualizador: o tipo do arquivo pelo nome e o tamanho por extenso. */

/** Extensão (ou nome) → gramática do Shiki. As carregadas ficam em highlight.ts. */
const BY_EXTENSION: Record<string, string> = {
  ts: 'typescript',
  mts: 'typescript',
  cts: 'typescript',
  tsx: 'tsx',
  js: 'javascript',
  mjs: 'javascript',
  cjs: 'javascript',
  jsx: 'jsx',
  json: 'jsonc',
  jsonc: 'jsonc',
  json5: 'json5',
  rs: 'rust',
  py: 'python',
  go: 'go',
  java: 'java',
  kt: 'kotlin',
  c: 'c',
  h: 'c',
  cpp: 'cpp',
  cc: 'cpp',
  hpp: 'cpp',
  cs: 'csharp',
  swift: 'swift',
  php: 'php',
  rb: 'ruby',
  lua: 'lua',
  sh: 'shellscript',
  bash: 'shellscript',
  zsh: 'shellscript',
  ps1: 'powershell',
  psm1: 'powershell',
  psd1: 'powershell',
  bat: 'bat',
  cmd: 'bat',
  html: 'html',
  htm: 'html',
  vue: 'vue',
  svelte: 'svelte',
  astro: 'astro',
  xml: 'xml',
  svg: 'xml',
  css: 'css',
  scss: 'scss',
  less: 'less',
  md: 'markdown',
  markdown: 'markdown',
  mdx: 'mdx',
  yaml: 'yaml',
  yml: 'yaml',
  toml: 'toml',
  ini: 'ini',
  cfg: 'ini',
  conf: 'ini',
  sql: 'sql',
  graphql: 'graphql',
  gql: 'graphql',
  proto: 'proto',
  diff: 'diff',
  patch: 'diff',
  dockerfile: 'docker',
}

const BY_NAME: Record<string, string> = {
  dockerfile: 'docker',
  makefile: 'make',
  '.env': 'dotenv',
  '.gitignore': 'ini',
  '.editorconfig': 'ini',
  'cargo.lock': 'toml',
  commit_editmsg: 'git-commit',
  'git-rebase-todo': 'git-rebase',
}

export function fileName(path: string): string {
  return path.split(/[\\/]/).pop() ?? path
}

export function folderOf(path: string): string {
  const cut = Math.max(path.lastIndexOf('/'), path.lastIndexOf('\\'))
  return cut < 0 ? '' : path.slice(0, cut)
}

const extension = (name: string) => (name.includes('.') ? name.slice(name.lastIndexOf('.') + 1).toLowerCase() : '')

/** Gramática do arquivo; `null` mostra o texto sem cores. */
export function languageOf(path: string): string | null {
  const name = fileName(path).toLowerCase()
  return BY_NAME[name] ?? (name.startsWith('.env.') ? 'dotenv' : (BY_EXTENSION[extension(name)] ?? null))
}

export const isMarkdown = (path: string) => ['md', 'markdown', 'mdx'].includes(extension(fileName(path)))

/** Imagens que o visualizador mostra (sem `.svg`, que fica como código). */
export const isImage = (path: string) =>
  ['png', 'jpg', 'jpeg', 'gif', 'webp', 'bmp', 'ico', 'avif'].includes(extension(fileName(path)))

export function formatSize(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`
  const [value, unit] = bytes < 1024 * 1024 ? [bytes / 1024, 'KB'] : [bytes / (1024 * 1024), 'MB']
  return `${value.toLocaleString('pt-BR', { maximumFractionDigits: 1 })} ${unit}`
}

/** Trecho de linhas desenhado de um arquivo enorme: `max` linhas em volta da pedida. */
export function windowOf(total: number, line: number | undefined, max: number): { start: number; end: number } {
  if (total <= max) return { start: 0, end: total }
  const start = Math.max(0, Math.min((line ?? 1) - 1 - Math.floor(max / 2), total - max))
  return { start, end: start + max }
}
