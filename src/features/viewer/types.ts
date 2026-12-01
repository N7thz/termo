/** Formatos de src-tauri/src/viewer.rs. */
export interface FileContent {
  /** Caminho completo. */
  path: string
  size: number
  /** Fins de linha `\n`; vazio para binário e grande demais. */
  text: string
  binary: boolean
  tooBig: boolean
  /** Havia bytes que não são UTF-8. */
  lossy: boolean
  crlf: boolean
  bom: boolean
  /** Versão do disco; vazio se o arquivo ainda não existe. */
  stamp: string
}

export interface Comparison {
  diff: string
  binary: boolean
  truncated: boolean
  identical: boolean
}
