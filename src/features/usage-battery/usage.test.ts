import { expect, describe as group, test } from 'bun:test'
import {
  charge,
  clock,
  crossedMark,
  describe,
  elapsedFraction,
  emptiesAt,
  FIVE_HOURS,
  isStale,
  litSegments,
  moodOf,
  primary,
  readAgo,
  resetsIn,
  tightest,
  weeklyAlert,
} from './usage'

const now = 1_000_000_000_000
const H = 3_600_000

group('charge', () => {
  test('inverte o uso e limita a 0..100', () => {
    expect(charge({ usedPct: 23.4, resetsAt: null }, now)).toBe(77)
    expect(charge({ usedPct: 130, resetsAt: null }, now)).toBe(0)
    expect(charge(null, now)).toBeNull()
  })
  test('janela que já recomeçou volta cheia', () => {
    expect(charge({ usedPct: 90, resetsAt: now - 1 }, now)).toBe(100)
  })
})

group('tightest', () => {
  test('pega o limite mais apertado', () => {
    const u = {
      fiveHour: { usedPct: 10, resetsAt: null },
      sevenDay: { usedPct: 70, resetsAt: null },
      updatedAt: 1,
      tracking: true,
    }
    expect(tightest(u, now)).toEqual({ level: 30, which: 'semana' })
    expect(tightest({ ...u, sevenDay: null }, now)).toEqual({ level: 90, which: '5h' })
    expect(tightest({ ...u, fiveHour: null, sevenDay: null }, now)).toBeNull()
  })
})

group('primary e weeklyAlert', () => {
  const u = {
    fiveHour: { usedPct: 10, resetsAt: null },
    sevenDay: { usedPct: 70, resetsAt: null },
    updatedAt: 1,
    tracking: true,
  }
  test('a bateria mostra a sessão (5 h) mesmo com a semana mais apertada', () => {
    expect(primary(u, now)).toEqual({ level: 90, which: '5h' })
    expect(primary({ ...u, fiveHour: null }, now)).toEqual({ level: 30, which: 'semana' })
    expect(primary({ ...u, fiveHour: null, sevenDay: null }, now)).toBeNull()
  })
  test('a semana só avisa quando está baixa e abaixo da sessão', () => {
    expect(weeklyAlert(u, now)).toBeNull() // 30% livre: ainda acima do aviso
    expect(weeklyAlert({ ...u, sevenDay: { usedPct: 85, resetsAt: null } }, now)).toBe(15)
    expect(
      weeklyAlert({ ...u, fiveHour: { usedPct: 95, resetsAt: null }, sevenDay: { usedPct: 85, resetsAt: null } }, now),
    ).toBeNull()
    expect(weeklyAlert({ ...u, fiveHour: null, sevenDay: { usedPct: 85, resetsAt: null } }, now)).toBeNull()
  })
})

test('humor e segmentos', () => {
  expect(moodOf(null)).toBe('unknown')
  expect(moodOf(3)).toBe('empty')
  expect(moodOf(20)).toBe('tired')
  expect(moodOf(50)).toBe('ok')
  expect(moodOf(90)).toBe('happy')
  expect(litSegments(0)).toBe(0)
  expect(litSegments(2)).toBe(1)
  expect(litSegments(100)).toBe(5)
})

test('textos', () => {
  expect(resetsIn(now + 40 * 60000, now)).toBe('em 40 min')
  expect(resetsIn(now + 2 * H + 15 * 60000, now)).toBe('em 2 h 15 min')
  expect(resetsIn(now + 3 * H, now)).toBe('em 3 h')
  expect(resetsIn(now + 26 * H, now)).toBe('em 1 dia')
  expect(describe('5 h', { usedPct: 23, resetsAt: now + 2 * H }, now)).toBe('5 h: 77% livre · recomeça em 2 h')
  expect(describe('Semana', null, now)).toBe('Semana: sem dados')
})

test('readAgo', () => {
  const now = 10 * 86_400_000
  expect(readAgo(0, now)).toBeNull()
  expect(readAgo(now - 20_000, now)).toBe('agora')
  expect(readAgo(now - 12 * 60000, now)).toBe('há 12 min')
  expect(readAgo(now - 3 * 3_600_000, now)).toBe('há 3 h')
  expect(readAgo(now - 30 * 3_600_000, now)).toBe('há 1 dia')
  expect(readAgo(now - 72 * 3_600_000, now)).toBe('há 3 dias')
})

group('ritmo e leitura velha', () => {
  test('leitura velha só depois de 30 min, e nunca sem leitura', () => {
    expect(isStale(0, now)).toBe(false)
    expect(isStale(now - 29 * 60_000, now)).toBe(false)
    expect(isStale(now - 31 * 60_000, now)).toBe(true)
  })
  test('fração da janela que passou', () => {
    expect(elapsedFraction({ usedPct: 0, resetsAt: now + 4 * H }, FIVE_HOURS, now)).toBeCloseTo(0.2)
    expect(elapsedFraction({ usedPct: 0, resetsAt: null }, FIVE_HOURS, now)).toBeNull()
  })
  test('acaba antes do recomeço no ritmo atual', () => {
    // 1 h passada, 50% usados: mais 1 h e acaba, 3 h antes do recomeço.
    const w = { usedPct: 50, resetsAt: now + 4 * H }
    expect(emptiesAt(w, FIVE_HOURS, now, now)).toBe(now + H)
    // 1 h passada, 10% usados: chega ao recomeço com folga.
    expect(emptiesAt({ usedPct: 10, resetsAt: now + 4 * H }, FIVE_HOURS, now, now)).toBeNull()
    // Cedo demais para medir.
    expect(emptiesAt({ usedPct: 50, resetsAt: now + FIVE_HOURS - 5 * 60_000 }, FIVE_HOURS, now, now)).toBeNull()
    // Já acabou: a contagem regressiva assume.
    expect(emptiesAt({ usedPct: 100, resetsAt: now + H }, FIVE_HOURS, now, now)).toBeNull()
    // Janela que já recomeçou.
    expect(emptiesAt({ usedPct: 50, resetsAt: now - 1 }, FIVE_HOURS, now, now)).toBeNull()
  })
  test('marca de aviso: só a mais alta e uma vez', () => {
    expect(crossedMark(70, [])).toBeNull()
    expect(crossedMark(81, [])).toBe(80)
    expect(crossedMark(81, [80])).toBeNull()
    expect(crossedMark(96, [80])).toBe(95)
    expect(crossedMark(96, [])).toBe(95)
    expect(crossedMark(99, [95])).toBeNull()
  })
  test('relógio com o dia quando não é hoje', () => {
    const base = new Date(2026, 10, 30, 10, 0).getTime()
    expect(clock(new Date(2026, 10, 30, 14, 5).getTime(), base)).toBe('14:05')
    expect(clock(new Date(2026, 11, 1, 0, 15).getTime(), base)).toBe('amanhã 00:15')
    expect(clock(new Date(2026, 11, 4, 9, 0).getTime(), base)).toBe('sex 09:00')
  })
})
