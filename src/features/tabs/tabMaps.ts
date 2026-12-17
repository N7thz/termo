import type { TabAlertState } from '../notifications/TabAlert'
import type { Progress } from '../terminal/programOsc'

/** Contas sobre os mapas por aba. Quando nada muda, devolvem o mesmo mapa (o React não redesenha). */

/** Põe (ou, sem valor, tira) o item da aba. */
export function withEntry<V>(map: ReadonlyMap<number, V>, key: number, value: V | null): ReadonlyMap<number, V> {
  if ((map.get(key) ?? null) === value) return map
  const next = new Map(map)
  if (value != null) next.set(key, value)
  else next.delete(key)
  return next
}

export function withProgress(map: ReadonlyMap<number, Progress>, key: number, p: Progress | null) {
  const cur = map.get(key)
  if (p && cur && cur.state === p.state && cur.value === p.value) return map
  return withEntry(map, key, p)
}

/** Junta `patch` ao alerta da aba (contadores zerados se ela ainda não tinha nenhum). */
export function withAlert(
  map: ReadonlyMap<number, TabAlertState>,
  key: number,
  patch: (cur: TabAlertState) => Partial<TabAlertState>,
): ReadonlyMap<number, TabAlertState> {
  const cur = map.get(key) ?? { errors: 0, warnings: 0 }
  return new Map(map).set(key, { ...cur, ...patch(cur) })
}
