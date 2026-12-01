import { expect, test } from 'bun:test'
import { groupPorts, ownersOf, type PortInfo, portUrl, processLabel, reachableFromNetwork } from './ports'

const port = (n: number, extra: Partial<PortInfo> = {}): PortInfo => ({
  port: n,
  pid: n + 1,
  process: 'node.exe',
  addresses: ['127.0.0.1'],
  ptyId: null,
  otherWindow: false,
  system: false,
  protected: false,
  ...extra,
})

test('endereço: localhost quando escuta aqui, senão o IP', () => {
  expect(portUrl(port(5173))).toBe('http://localhost:5173')
  expect(portUrl(port(80, { addresses: ['0.0.0.0', '::'] }))).toBe('http://localhost:80')
  expect(portUrl(port(80, { addresses: ['::1'] }))).toBe('http://localhost:80')
  expect(portUrl(port(80, { addresses: ['192.168.0.4'] }))).toBe('http://192.168.0.4:80')
  expect(portUrl(port(80, { addresses: ['fe80::1'] }))).toBe('http://[fe80::1]:80')
  expect(reachableFromNetwork(port(1))).toBe(false)
  expect(reachableFromNetwork(port(1, { addresses: ['0.0.0.0'] }))).toBe(true)
})

test('abas primeiro, Windows escondido e busca por porta, nome ou PID', () => {
  const list = [
    port(135, { system: true, process: 'svchost.exe' }),
    port(8000, { ptyId: 3, process: 'python.exe' }),
    port(5432, { process: 'postgres.exe' }),
    port(5173, { otherWindow: true }),
  ]
  const g = groupPorts(list, '', false)
  expect(g.tabs.map((p) => p.port)).toEqual([5173, 8000])
  expect(g.others.map((p) => p.port)).toEqual([5432])
  expect(g.hidden).toBe(1)
  expect(groupPorts(list, '', true).others.map((p) => p.port)).toEqual([135, 5432])
  expect(groupPorts(list, '51', false).tabs.map((p) => p.port)).toEqual([5173])
  expect(groupPorts(list, 'PYTHON', false).tabs.map((p) => p.port)).toEqual([8000])
  expect(groupPorts(list, '5433', false).others.map((p) => p.port)).toEqual([5432])
})

test('quem ocupa e nome sem executável', () => {
  expect(ownersOf([port(1), port(2), port(1, { pid: 9 })], 1).map((p) => p.pid)).toEqual([2, 9])
  expect(processLabel(port(1, { process: '' }))).toBe('processo 2')
})
