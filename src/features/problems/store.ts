import { useSyncExternalStore } from 'react'
import type { ParsedProblem } from './parse'

/** Um problema achado na saída de uma aba, com o jeito de voltar até a linha dele. */
export interface Problem extends ParsedProblem {
  /** Rola o terminal da aba até a linha (falso se ela já saiu do histórico). */
  reveal: () => boolean
}

/** Problemas de um comando: rodar o mesmo comando de novo na aba troca o grupo inteiro. */
export interface ProblemGroup {
  command: string
  cwd: string | null
  at: number
  problems: Problem[]
}

export interface TabProblems {
  key: number
  /** "aba 3 · api". */
  tab: string
  groups: ProblemGroup[]
}

/** Comandos guardados por aba (os mais antigos saem). */
const MAX_GROUPS = 8

let tabs: ReadonlyMap<number, TabProblems> = new Map()
const listeners = new Set<() => void>()
const emit = () => {
  for (const l of listeners) l()
}

/**
 * Resultado de um comando da aba. Um comando sem problemas tira o grupo anterior do mesmo comando (o erro foi
 * corrigido); `null` esquece a aba (fechou).
 */
export function reportProblems(key: number, tab: string, group: ProblemGroup | null) {
  const next = new Map(tabs)
  if (!group) {
    if (!next.delete(key)) return
  } else {
    const cur = next.get(key)
    const others = (cur?.groups ?? []).filter((g) => g.command !== group.command)
    if (!cur && group.problems.length === 0) return
    const groups = group.problems.length ? [...others, group].slice(-MAX_GROUPS) : others
    if (groups.length) next.set(key, { key, tab, groups })
    else next.delete(key)
  }
  tabs = next
  emit()
}

export function clearProblems() {
  if (tabs.size === 0) return
  tabs = new Map()
  emit()
}

function subscribe(cb: () => void) {
  listeners.add(cb)
  return () => listeners.delete(cb)
}

export function useProblems(): ReadonlyMap<number, TabProblems> {
  return useSyncExternalStore(subscribe, () => tabs)
}

export function countProblems(all: ReadonlyMap<number, TabProblems>) {
  let errors = 0
  let warnings = 0
  for (const t of all.values())
    for (const g of t.groups)
      for (const p of g.problems) {
        if (p.severity === 'error') errors++
        else warnings++
      }
  return { errors, warnings }
}
