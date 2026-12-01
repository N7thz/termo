/**
 * Bateria do uso do Claude: a janela de 5 h e o limite semanal, vindos do `statusLine` das abas do
 * Claude Code (src-tauri/src/usage.rs). Funções puras; quem busca os dados é o componente.
 */

export interface UsageWindow {
  /** Quanto já foi usado, de 0 a 100. */
  usedPct: number
  /** Quando a janela recomeça (ms desde 1970). */
  resetsAt: number | null
}

export interface ClaudeUsage {
  fiveHour: UsageWindow | null
  sevenDay: UsageWindow | null
  /** Quando o Claude Code mandou os dados (0 = nunca). */
  updatedAt: number
  /** `false` quando o usuário tem `statusLine` próprio e o Termo não consegue ler os limites. */
  tracking: boolean
}

/** Humor do mascote conforme a carga que sobra. */
export type Mood = 'happy' | 'ok' | 'tired' | 'empty' | 'unknown'

/** Carga que sobra (0 a 100). Uma janela que já recomeçou volta a 100. */
export function charge(w: UsageWindow | null, now: number): number | null {
  if (!w) return null
  if (w.resetsAt != null && w.resetsAt <= now) return 100
  return Math.round(Math.max(0, Math.min(100, 100 - w.usedPct)))
}

/** A bateria mostra o limite mais apertado entre as duas janelas. */
export function tightest(u: ClaudeUsage | null, now: number): { level: number; which: '5h' | 'semana' } | null {
  if (!u) return null
  const five = charge(u.fiveHour, now)
  const week = charge(u.sevenDay, now)
  if (five == null && week == null) return null
  if (week == null || (five != null && five <= week)) return { level: five as number, which: '5h' }
  return { level: week, which: 'semana' }
}

/**
 * O que a bateria mostra: a sessão atual (janela de 5 h), como na página de uso do Claude. A semana
 * só ocupa o lugar dela quando o Claude Code não mandou a janela de 5 h. No modo `tightest`, o limite
 * mais apertado dos dois.
 */
export function primary(
  u: ClaudeUsage | null,
  now: number,
  mode: 'session' | 'tightest' = 'session',
): { level: number; which: '5h' | 'semana' } | null {
  if (mode === 'tightest') return tightest(u, now)
  if (!u) return null
  const five = charge(u.fiveHour, now)
  if (five != null) return { level: five, which: '5h' }
  const week = charge(u.sevenDay, now)
  return week == null ? null : { level: week, which: 'semana' }
}

/** Padrão do aviso da semana: abaixo disso (em % livre) ela aparece ao lado da bateria. */
export const WEEK_ALERT = 25

/**
 * Carga da semana quando ela merece aviso: até `threshold`% livre e mais apertada que a sessão (aí é
 * ela que vai travar o Claude, mesmo com a sessão cheia). `null` quando a sessão basta; 0 desliga.
 */
export function weeklyAlert(u: ClaudeUsage | null, now: number, threshold = WEEK_ALERT): number | null {
  if (!u?.fiveHour || threshold <= 0) return null
  const five = charge(u.fiveHour, now)
  const week = charge(u.sevenDay, now)
  if (five == null || week == null || week > threshold || week >= five) return null
  return week
}

export const FIVE_HOURS = 5 * 3_600_000
export const SEVEN_DAYS = 7 * 86_400_000
/** Leitura mais velha que isso fica apagada: o uso pode ter subido em outro lugar. */
export const STALE_MS = 30 * 60_000

/** A leitura é velha? Nunca lida não conta (é "sem dados"). */
export function isStale(updatedAt: number, now: number): boolean {
  return updatedAt > 0 && now - updatedAt > STALE_MS
}

/** Quanto da janela de `length` ms já passou em `at`, de 0 a 1. `null` sem o horário do recomeço. */
export function elapsedFraction(w: UsageWindow | null, length: number, at: number): number | null {
  if (!w || w.resetsAt == null) return null
  return Math.max(0, Math.min(1, 1 - (w.resetsAt - at) / length))
}

/**
 * Quando a janela acaba no ritmo da leitura (uso ÷ tempo que passou), se for antes do recomeço.
 * `null` quando dá para chegar ao recomeço, quando a janela já recomeçou ou quando é cedo demais para
 * medir (menos de 10 min ou de 5% de uso: o ritmo ainda é ruído).
 */
export function emptiesAt(w: UsageWindow | null, length: number, readAt: number, now: number): number | null {
  if (!w || w.resetsAt == null || w.resetsAt <= now || !readAt) return null
  const elapsed = readAt - (w.resetsAt - length)
  if (elapsed < 10 * 60_000 || w.usedPct < 5) return null
  // Já acabou: quem mostra a volta é a contagem regressiva, não a previsão.
  if (w.usedPct >= 100) return null
  const at = readAt + ((100 - w.usedPct) / w.usedPct) * elapsed
  return at < w.resetsAt ? Math.max(at, now) : null
}

/** "14:30"; "amanhã 00:15"; com o dia da semana mais longe ("sex 09:00"). */
export function clock(at: number, now: number): string {
  const d = new Date(at)
  const hm = `${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`
  if (d.toDateString() === new Date(now).toDateString()) return hm
  const tomorrow = new Date(now)
  tomorrow.setDate(tomorrow.getDate() + 1)
  if (d.toDateString() === tomorrow.toDateString()) return `amanhã ${hm}`
  const day = ['dom', 'seg', 'ter', 'qua', 'qui', 'sex', 'sáb'][d.getDay()]
  return `${day} ${hm}`
}

/** Marcas de uso da sessão que viram aviso do Windows (uma vez por janela). */
export const NOTIFY_AT = [80, 95] as const

/**
 * A marca mais alta que o uso da sessão passou e ainda não foi avisada nesta janela. Avisa só a mais
 * alta: quem pula de 70% para 96% recebe um aviso, não dois.
 */
export function crossedMark(usedPct: number, notified: readonly number[]): number | null {
  const mark = [...NOTIFY_AT].reverse().find((m) => usedPct >= m)
  return mark != null && !notified.some((n) => n >= mark) ? mark : null
}

export function moodOf(level: number | null): Mood {
  if (level == null) return 'unknown'
  if (level <= 5) return 'empty'
  if (level <= 25) return 'tired'
  if (level <= 60) return 'ok'
  return 'happy'
}

/** Quantos dos `segments` blocos acendem; qualquer carga acima de zero acende pelo menos um. */
export function litSegments(level: number, segments = 5): number {
  if (level <= 0) return 0
  return Math.max(1, Math.round((level / 100) * segments))
}

/** "em 2 h 15 min", "em 3 dias", "em 40 min". */
export function resetsIn(at: number | null, now: number): string {
  if (at == null) return ''
  const min = Math.max(0, Math.round((at - now) / 60000))
  if (min < 60) return `em ${Math.max(1, min)} min`
  const h = Math.floor(min / 60)
  if (h < 24) return min % 60 ? `em ${h} h ${min % 60} min` : `em ${h} h`
  const d = Math.round(h / 24)
  return `em ${d} ${d === 1 ? 'dia' : 'dias'}`
}

/** Linha do resumo: "5 h: 77% livre · recomeça em 2 h". */
export function describe(label: string, w: UsageWindow | null, now: number): string {
  const level = charge(w, now)
  if (level == null || !w) return `${label}: sem dados`
  const reset = resetsIn(w.resetsAt, now)
  return `${label}: ${level}% livre${reset ? ` · recomeça ${reset}` : ''}`
}

/** Idade da leitura no tooltip: "agora", "há 12 min", "há 3 h". `null` quando nunca leu. */
export function readAgo(at: number, now: number): string | null {
  if (!at) return null
  const min = Math.max(0, Math.floor((now - at) / 60000))
  if (min < 1) return 'agora'
  if (min < 60) return `há ${min} min`
  const h = Math.floor(min / 60)
  return h < 24 ? `há ${h} h` : `há ${Math.floor(h / 24)} ${h < 48 ? 'dia' : 'dias'}`
}
