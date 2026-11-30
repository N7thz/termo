import { describe, expect, test } from 'bun:test'
import {
  applyLine,
  classifyLine,
  finishServer,
  isServerCommand,
  normalizeUrl,
  orderServers,
  portLabel,
  projectName,
  type ServerInfo,
  serverNotice,
  serversSummary,
  startServer,
  statusLabel,
  uptimeLabel,
} from './server'

const feed = (info: ServerInfo, lines: string[], now = 1000) =>
  lines.reduce((acc, l) => applyLine(acc, classifyLine(l), now), info)

describe('isServerCommand', () => {
  test('scripts e ferramentas de servidor', () => {
    for (const c of [
      'bun dev',
      'npm run dev',
      'pnpm dev:web',
      'yarn start',
      'deno task dev',
      'npx vite',
      'vite --port 4000',
      'next dev',
      'bunx next start',
      'cargo tauri dev',
      'tauri dev',
      'node server.js',
      'node --watch src/api/index.ts',
      'python manage.py runserver',
      'python -m http.server 8000',
      'uvicorn app:app --reload',
      'docker compose up',
      'cd web && bun run dev',
      '$env:PORT=4000; bun dev',
      'PORT=4000 npm start',
      'wrangler dev',
      'php artisan serve',
    ]) {
      expect([c, isServerCommand(c)]).toEqual([c, true])
    }
  })

  test('o que não sobe servidor', () => {
    for (const c of [
      'bun run build',
      'vite build',
      'npm test',
      'curl http://localhost:3000',
      'git status',
      'node scripts/release.ts',
      'docker compose up -d',
      'bun install',
      'cargo build',
      'ls',
      '',
    ]) {
      expect([c, isServerCommand(c)]).toEqual([c, false])
    }
  })
})

describe('classifyLine', () => {
  test('endereços normalizados', () => {
    expect(classifyLine('  - Local:   http://localhost:3000').urls).toEqual(['http://localhost:3000'])
    expect(classifyLine('  ➜  Local:   http://127.0.0.1:5173/').urls).toEqual(['http://localhost:5173'])
    expect(classifyLine('Uvicorn running on http://0.0.0.0:8000 (Press CTRL+C to quit)').urls).toEqual([
      'http://localhost:8000',
    ])
    expect(classifyLine('Listening on port 8080').urls).toEqual(['http://localhost:8080'])
    expect(classifyLine('GET /api 200 in 12ms').urls).toEqual([])
    expect(normalizeUrl('http://[::]:3000/.')).toBe('http://localhost:3000')
  })

  test('porta ocupada, mas não quando ele pula para outra', () => {
    expect(classifyLine('Error: listen EADDRINUSE: address already in use :::3000')).toMatchObject({
      kind: 'busy',
      busyPort: 3000,
    })
    expect(classifyLine('⚠ Port 3000 is in use, trying 3001 instead.').kind).not.toBe('busy')
    expect(classifyLine('Port 5173 is in use, trying another one...').kind).not.toBe('busy')
  })

  test('erros, avisos e recompilação', () => {
    expect(classifyLine(' ⨯ ./src/app/page.tsx:12:3').kind).toBe('error')
    expect(classifyLine('Failed to compile.').kind).toBe('error')
    expect(classifyLine('error[E0308]: mismatched types').kind).toBe('error')
    expect(classifyLine('TypeError: Cannot read properties of undefined').kind).toBe('error')
    expect(classifyLine('    at Object.<anonymous> (server.js:3:9)').kind).toBe(null)
    expect(classifyLine(' ⚠ Unsupported metadata viewport').kind).toBe('warning')
    expect(classifyLine('warning: unused variable: `x`').kind).toBe('warning')
    expect(classifyLine(' ✓ Compiled in 120ms').kind).toBe('ok')
    expect(classifyLine('11:02:13 [vite] hmr update /src/App.tsx').kind).toBe('ok')
    expect(classifyLine(' ○ Compiling /dashboard ...').kind).toBe('rebuild')
    expect(classifyLine('a linha comum de log').kind).toBe(null)
  })
})

describe('estado do servidor', () => {
  test('sobe, lista endereços com o localhost primeiro e conta avisos', () => {
    let s = startServer('bun dev', 0)
    expect(s.status).toBe('starting')
    s = feed(s, ['▲ Next.js 16.4.6', '- Network: http://192.168.0.105:3000', '- Local: http://localhost:3000'], 500)
    expect(s.status).toBe('up')
    expect(s.upSince).toBe(500)
    expect(s.urls).toEqual(['http://localhost:3000', 'http://192.168.0.105:3000'])
    s = feed(s, [' ⚠ Image is missing "sizes"', ' ⚠ Another warning'])
    expect(s.warnings).toBe(2)
    expect(s.status).toBe('up')
  })

  test('erro de compilação e volta ao passar', () => {
    let s = feed(startServer('bun dev', 0), ['- Local: http://localhost:3000'])
    s = feed(s, ['Failed to compile.', ' ⨯ ./src/page.tsx', 'Module not found: x'])
    expect(s.status).toBe('error')
    expect(s.errors).toBe(3)
    const pulse = s.pulse
    s = feed(s, [' ✓ Compiled in 80ms'])
    expect(s.status).toBe('up')
    expect(s.errors).toBe(0)
    expect(s.pulse).toBe(pulse + 1)
  })

  test('linha sem nada não cria objeto novo', () => {
    const s = feed(startServer('bun dev', 0), ['- Local: http://localhost:3000'])
    expect(feed(s, ['GET / 200 in 4ms'])).toBe(s)
    expect(feed(s, ['- Local: http://localhost:3000'])).toBe(s)
  })

  test('porta ocupada e fim do processo', () => {
    let s = feed(startServer('node server.js', 0), ['Error: listen EADDRINUSE: address already in use :::3000'])
    expect(s.status).toBe('port-busy')
    expect(statusLabel(s, 0)).toBe('Porta 3000 ocupada')
    s = finishServer(s, 1, false)
    expect(s.status).toBe('port-busy')
  })

  test('caiu, parou por pedido, saiu com 0', () => {
    const up = feed(startServer('bun dev', 0), ['- Local: http://localhost:3000'])
    expect(finishServer(up, 1, false).status).toBe('crashed')
    expect(statusLabel(finishServer(up, 1, false), 0)).toBe('Caiu · código 1')
    expect(finishServer(up, -1073741510, true).status).toBe('stopped')
    expect(finishServer(up, 0, false).status).toBe('stopped')
    expect(finishServer(up, null, false).status).toBe('stopped')
  })

  test('subindo há muito', () => {
    const s = startServer('cargo tauri dev', 0)
    expect(statusLabel(s, 5_000)).toBe('Subindo…')
    expect(statusLabel(s, 72_000)).toBe('Subindo há 1 min 12 s')
  })
})

test('rótulos', () => {
  expect(uptimeLabel(12_000)).toBe('há 12 s')
  expect(uptimeLabel(4 * 60_000)).toBe('há 4 min')
  expect(uptimeLabel(2 * 3_600_000)).toBe('há 2 h')
  expect(uptimeLabel(3 * 86_400_000)).toBe('há 3 dias')
  expect(portLabel('http://localhost:3000')).toBe(':3000')
  expect(portLabel('http://localhost:3000/a/b')).toBe(':3000')
  expect(portLabel('http://localhost')).toBe('localhost')
})

test('avisos no sino só ao cair, no primeiro erro e com a porta ocupada', () => {
  const up = feed(startServer('bun dev', 0), ['- Local: http://localhost:3000'])
  const err = feed(up, ['Failed to compile.'])
  expect(serverNotice(up, err)?.title).toBe('Servidor com erro')
  expect(serverNotice(err, feed(err, ['Module not found']))).toBeNull()
  expect(serverNotice(up, finishServer(up, 1, false))?.title).toBe('Servidor caiu')
  expect(serverNotice(up, finishServer(up, 0, true))).toBeNull()
  expect(serverNotice(null, startServer('bun dev', 0))).toBeNull()
})

test('nome do projeto pela pasta', () => {
  expect(projectName('D:\\estudos\\termo')).toBe('termo')
  expect(projectName('D:\\estudos\\loja\\web')).toBe('loja/web')
  expect(projectName('/home/ana/api')).toBe('ana/api')
  expect(projectName('D:\\estudos\\loja', 'cd web && bun dev')).toBe('loja/web')
  expect(projectName('D:\\estudos\\loja\\web', 'cd ../admin; npm run dev')).toBe('admin')
  expect(projectName('D:\\', 'bun dev')).toBeNull()
  expect(projectName(null, 'bun dev')).toBeNull()
  expect(projectName('C:\\x', 'cd "D:\\proj\\site" && bun dev')).toBe('proj/site')
})

describe('painel de servidores', () => {
  const at = (key: number, lines: string[], cwd = `D:/p/app${key}`) => ({
    key,
    tab: `aba ${key}`,
    info: feed(startServer('bun dev', 0, cwd), lines),
  })

  test('falhas primeiro, parados fora', () => {
    const a = at(1, ['- Local: http://localhost:3000'])
    const b = at(2, ['Error: listen EADDRINUSE: address already in use :::3001'])
    const c = { ...at(3, []), info: finishServer(at(3, []).info, 0, true) }
    expect(orderServers([a, b, c]).map((s) => s.key)).toEqual([2, 1])
  })

  test('resumo com um e com vários', () => {
    const up = at(1, ['- Local: http://localhost:1420'], 'D:/estudos/termo')
    expect(serversSummary([up])).toEqual({ text: 'termo :1420', tone: 'up' })
    const busy = at(2, ['Error: listen EADDRINUSE: address already in use :::3001'], 'D:/loja/web')
    expect(serversSummary([busy])).toEqual({ text: 'loja/web · porta 3001 ocupada', tone: 'err' })
    const boot = at(3, [])
    expect(serversSummary([up, busy, boot])).toEqual({ text: '1 com erro · 1 no ar · 1 subindo', tone: 'err' })
    expect(serversSummary([])).toBeNull()
  })
})
