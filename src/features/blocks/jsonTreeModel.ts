/**
 * Funções puras da árvore JSON do visualizador de dados (`JsonTree.tsx`), no estilo do Lumi: caminho no
 * formato do jq, tipo de cada valor, filhos (com as chaves em ordem alfabética se pedido), contagem de
 * resultados da busca, trecho a destacar e o resumo do topo.
 */
import type { JsonValue } from './dataView'

export type Path = (string | number)[]
export type JsonType = 'string' | 'number' | 'boolean' | 'null' | 'object' | 'array'

/** Sem acento e em minúsculas, para buscar. */
export const norm = (s: string) => s.normalize('NFD').replace(/\p{M}/gu, '').toLowerCase()

/** Caminho no formato do jq: `.items[3].name`. */
export function pathText(path: Path): string {
  if (path.length === 0) return '.'
  return path
    .map((p) => (typeof p === 'number' ? `[${p}]` : /^[A-Za-z_]\w*$/.test(p) ? `.${p}` : `[${JSON.stringify(p)}]`))
    .join('')
    .replace(/^\[/, '.[')
}

export function typeOf(v: JsonValue): JsonType {
  if (v === null) return 'null'
  if (Array.isArray(v)) return 'array'
  return typeof v as 'string' | 'number' | 'boolean' | 'object'
}

/** Filhos de uma lista ou objeto; com `sortKeys`, as chaves do objeto em ordem alfabética. */
export function entriesOf(value: JsonValue, sortKeys: boolean): [string | number, JsonValue][] {
  if (Array.isArray(value)) return value.map((v, i) => [i, v])
  if (value === null || typeof value !== 'object') return []
  const list = Object.entries(value)
  return sortKeys ? list.sort(([a], [b]) => a.localeCompare(b, 'pt-BR', { numeric: true })) : list
}

/** Texto do valor simples como aparece na árvore (sem as aspas da string). */
export const leafText = (v: JsonValue) => (v === null ? 'null' : String(v))

/** O nó ou algum descendente bate com a busca (na chave ou no valor). `q` já normalizado. */
export function matches(key: string, value: JsonValue, q: string): boolean {
  if (norm(key).includes(q)) return true
  if (value === null || typeof value !== 'object') return norm(leafText(value)).includes(q)
  return Object.entries(value).some(([k, v]) => matches(k, v as JsonValue, q))
}

/** Quantas chaves de objeto e valores simples batem com a busca (`q` já normalizado). */
export function countMatches(value: JsonValue, q: string): number {
  if (!q) return 0
  let count = 0
  const walk = (v: JsonValue) => {
    if (v !== null && typeof v === 'object') {
      if (Array.isArray(v)) for (const item of v) walk(item)
      else
        for (const [k, child] of Object.entries(v)) {
          if (norm(k).includes(q)) count++
          walk(child)
        }
    } else if (norm(leafText(v)).includes(q)) count++
  }
  walk(value)
  return count
}

/**
 * Onde destacar a busca no texto: `[início, fim]` ou `null`. A comparação ignora acento; quando tirar o
 * acento muda o tamanho do texto (letras compostas fora do NFC), não destaca, para não errar a posição.
 */
export function highlightRange(text: string, q: string): [number, number] | null {
  if (!q) return null
  const n = norm(text)
  if (n.length !== text.length) return null
  const i = n.indexOf(q)
  return i < 0 ? null : [i, i + q.length]
}

/** `512 B`, `3,4 KB`, `1,2 MB`. */
export function sizeText(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`
  const kb = bytes / 1024
  const fmt = (n: number) => n.toLocaleString('pt-BR', { maximumFractionDigits: 1 })
  return kb < 1024 ? `${fmt(kb)} KB` : `${fmt(kb / 1024)} MB`
}

/** Resumo do topo: tipo da raiz, quantos filhos ela tem e o tamanho do JSON compacto. */
export function jsonSummary(value: JsonValue): { type: JsonType; count: number; size: string } {
  const type = typeOf(value)
  const count = Array.isArray(value) ? value.length : value && typeof value === 'object' ? Object.keys(value).length : 0
  return { type, count, size: sizeText(new TextEncoder().encode(JSON.stringify(value)).length) }
}

/** JSON formatado; com `sortKeys`, as chaves dos objetos em ordem alfabética, em todos os níveis. */
export function formatJson(value: JsonValue, sortKeys: boolean): string {
  if (!sortKeys) return JSON.stringify(value, null, 2)
  return JSON.stringify(
    value,
    (_k, v: JsonValue) =>
      v && typeof v === 'object' && !Array.isArray(v) ? Object.fromEntries(entriesOf(v, true)) : v,
    2,
  )
}
