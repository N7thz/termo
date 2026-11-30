/**
 * Servidor rodando na aba (dev server, API): reconhece o comando, lê a saída linha a linha e guarda o estado
 * que a barra do servidor e o cartão da aba mostram. Só lógica pura; a ligação com o xterm fica em serverWatch.
 */

export type ServerStatus =
  /** Comando de servidor rodando, ainda sem endereço na saída. */
  | 'starting'
  /** Mostrou o endereço (ou a porta) e não há erro pendente. */
  | 'up'
  /** Erro de compilação ou de execução na saída; volta a `up` quando a próxima compilação passa. */
  | 'error'
  /** A porta já estava em uso (EADDRINUSE). */
  | 'port-busy'
  /** O processo terminou sozinho com código diferente de 0. */
  | 'crashed'
  /** Pediu-se para parar (Ctrl+C) e o processo ainda não saiu. */
  | 'stopping'
  /** Parou por pedido (Parar, Ctrl+C) ou saiu com código 0. */
  | 'stopped'
  /** Reiniciar: o processo saiu e o mesmo comando vai rodar de novo no próximo prompt. */
  | 'restarting'

export interface ServerInfo {
  command: string
  status: ServerStatus
  /** Endereços na ordem em que apareceram, um por host:porta; o primeiro do localhost vem antes. */
  urls: string[]
  startedAt: number
  /** Quando ficou no ar pela primeira vez (para o "há 4 min"). */
  upSince: number | null
  /** Erros desde a última compilação que passou. */
  errors: number
  /** Avisos desde que o servidor subiu. */
  warnings: number
  /** Porta ocupada, quando `status` é `port-busy`. */
  busyPort: number | null
  exitCode: number | null
  /** Parando há mais de alguns segundos sem sair: a barra oferece forçar a parada. */
  stuck: boolean
  /** Muda a cada recompilação (HMR): a barra pisca o ponto. */
  pulse: number
  /** Projeto (pasta onde o comando rodou, ver `projectName`); `null` quando a pasta não é conhecida. */
  project: string | null
}

/** O que a barra, o cartão da aba e o painel de servidores pedem ao terminal da aba. */
export type ServerAction = 'restart' | 'stop' | 'force-stop' | 'error' | 'warning'

export type LineKind = 'error' | 'warning' | 'ok' | 'rebuild' | 'busy'

export interface LineInfo {
  kind: LineKind | null
  urls: string[]
  busyPort: number | null
}

const SEGMENT_SPLIT = /&&|\|\||;|\|/

/** Comandos que sobem um servidor que fica rodando: só eles ganham a barra (um `curl localhost` não). */
const SERVER_PATTERNS: RegExp[] = [
  // Scripts do package.json: dev, start, serve, preview, watch (e variações como dev:web).
  /^(?:npm|pnpm|yarn|bun|deno)\s+(?:run\s+|task\s+)?(?:dev|start|serve|preview|watch)(?::[\w-]+)?(?:\s|$)/,
  /^(?:(?:npx|bunx|pnpx|pnpm\s+(?:exec|dlx)|yarn\s+dlx)\s+)?(?:vite(?!\s+build)|next\s+(?:dev|start)|nuxi?\s+(?:dev|preview)|astro\s+(?:dev|preview)|remix\s+dev|ng\s+serve|webpack(?:-dev-server|\s+serve)|http-server|live-server|serve|nodemon|wrangler\s+dev|vercel\s+dev|netlify\s+dev|firebase\s+(?:serve|emulators)|tauri\s+dev|expo\s+start|storybook\s+dev|tsx\s+watch)(?:\s|$)/,
  /^cargo\s+(?:tauri\s+dev|watch|leptos\s+(?:watch|serve)|shuttle\s+run)(?:\s|$)/,
  /^(?:hugo\s+(?:server|serve)|jekyll\s+serve|bundle\s+exec\s+jekyll\s+serve|rails\s+(?:s|server)|bin\/rails\s+(?:s|server)|flask\s+run|uvicorn|gunicorn|php\s+(?:artisan\s+serve|-s\s))(?:\s|$)/,
  /^(?:py|python3?)\s+(?:-m\s+(?:http\.server|uvicorn|flask\s+run)|manage\.py\s+runserver)(?:\s|$)/,
  /^docker(?:-compose|\s+compose)\s+up(?!.*\s-d\b)(?:\s|$)/,
  // Arquivo de servidor rodado direto: node server.js, bun api/index.ts, node --watch app.mjs.
  /^(?:node|tsx|ts-node|bun|deno\s+run)\s+(?:--?[\w-]+(?:=\S+)?\s+)*\S*(?:server|app|api|main)\S*\.[mc]?[jt]sx?(?:\s|$)/,
]

/** O comando sobe um servidor? Olha cada parte de `a && b; c`, ignorando `VAR=x` e `$env:X=...` no começo. */
export function isServerCommand(command: string): boolean {
  return command
    .toLowerCase()
    .split(SEGMENT_SPLIT)
    .map((s) =>
      s
        .trim()
        .replace(/^(?:\$env:\w+\s*=\s*\S+\s*)+/, '')
        .replace(/^(?:\w+=\S+\s+)+/, '')
        .replace(/^cross-env\s+(?:\w+=\S+\s+)*/, ''),
    )
    .some((s) => SERVER_PATTERNS.some((re) => re.test(s)))
}

const URL_RE =
  /\bhttps?:\/\/(?:localhost|127\.0\.0\.1|0\.0\.0\.0|\[::1?\]|(?:\d{1,3}\.){3}\d{1,3})(?::\d{2,5})?(?:\/[^\s'"`<>)\]]*)?/gi
/** Servidores que só dizem a porta: "Listening on port 8080", "Server running at :3001". */
const PORT_ONLY_RE =
  /\b(?:listening|running|started|serving|server|ready)\b[^\n]*?(?:\bport\b\s*:?\s*|[\s(]:)(\d{2,5})\b/i
const BUSY_RE = /\bEADDRINUSE\b|address already in use|\bport\s+(\d{2,5})\s+is\s+(?:already\s+)?in\s+use/i
const BUSY_PORT_RE = /(?:port\s+|:)(\d{2,5})\b/i
const ERROR_RE =
  /^\s*(?:⨯|✖|✗|×|\[ERROR\]|ERROR\b|error(?:\[E\d+\])?:|(?:[A-Z]\w*)?Error:|Failed to compile|Module not found|Build failed|Uncaught\b|Unhandled\b|\[vite\] (?:Internal server error|Pre-transform error)|panicked at)/
const WARNING_RE = /^\s*(?:⚠|\[WARN(?:ING)?\]|WARN(?:ING)?\b|warning(?:\[\w+\])?:|\(!\))/i
const OK_RE =
  /(?:✓|✔)\s*(?:Compiled|Ready|Built)|\bcompiled\b.*\bsuccessfully\b|\bready in\b|\bhmr update\b|\bpage reload\b|\bFinished\b.*\btarget|\bwatching for file changes\b|\bno errors?\b|\bFound 0 errors\b/i
const REBUILD_RE =
  /\b(?:compiling|rebuilding|recompiling|reloading|hmr update|page reload|file change detected)\b|○ Compiling/i

/** Endereço comparável: 0.0.0.0 e [::] viram localhost e a barra no fim sai. */
export function normalizeUrl(url: string): string {
  return url
    .replace(/[.,;:]+$/, '')
    .replace(/\/\/(?:0\.0\.0\.0|\[::\]|\[::1\]|127\.0\.0\.1)(?=[:/]|$)/, '//localhost')
    .replace(/\/$/, '')
}

const hostPort = (url: string) => url.replace(/^https?:\/\//, '').split('/')[0]

/** O que uma linha da saída diz sobre o servidor. */
export function classifyLine(line: string): LineInfo {
  const text = line.replace(/\s+$/, '')
  const urls = [...text.matchAll(URL_RE)].map((m) => normalizeUrl(m[0]))
  if (!urls.length) {
    const port = PORT_ONLY_RE.exec(text)?.[1]
    if (port) urls.push(`http://localhost:${port}`)
  }
  const busy = BUSY_RE.exec(text)
  // "Port 3000 is in use, trying 3001 instead" (Next, Vite): não é falha, ele pula para a próxima porta.
  if (busy && !/\btrying\b|\busing\b.*\binstead\b/i.test(text)) {
    const port = Number.parseInt(busy[1] ?? BUSY_PORT_RE.exec(text.slice(busy.index))?.[1] ?? '', 10)
    return { kind: 'busy', urls: [], busyPort: Number.isFinite(port) ? port : null }
  }
  let kind: LineKind | null = null
  if (ERROR_RE.test(text)) kind = 'error'
  else if (WARNING_RE.test(text)) kind = 'warning'
  else if (OK_RE.test(text)) kind = 'ok'
  else if (REBUILD_RE.test(text)) kind = 'rebuild'
  return { kind, urls, busyPort: null }
}

export function startServer(command: string, now: number, cwd: string | null = null): ServerInfo {
  return {
    project: projectName(cwd, command),
    command: command.trim(),
    status: 'starting',
    urls: [],
    startedAt: now,
    upSince: null,
    errors: 0,
    warnings: 0,
    busyPort: null,
    exitCode: null,
    stuck: false,
    pulse: 0,
  }
}

const settled = (s: ServerStatus) => s === 'crashed' || s === 'stopped' || s === 'restarting'

/** Junta uma linha da saída ao estado. Devolve o mesmo objeto quando nada muda. */
export function applyLine(info: ServerInfo, line: LineInfo, now: number): ServerInfo {
  if (settled(info.status)) return info
  let next = info
  const patch = (p: Partial<ServerInfo>) => {
    next = { ...next, ...p }
  }

  if (line.urls.length) {
    const known = new Set(next.urls.map(hostPort))
    const fresh = line.urls.filter((u) => {
      const key = hostPort(u)
      if (known.has(key)) return false
      known.add(key)
      return true
    })
    if (fresh.length) {
      // O localhost vai na frente (é o que se abre); os outros ficam na ordem em que apareceram.
      const urls = [...next.urls, ...fresh]
      const local = urls.findIndex((u) => /\/\/localhost[:/]|\/\/localhost$/.test(u))
      if (local > 0) urls.unshift(...urls.splice(local, 1))
      patch({ urls })
    }
    if (next.status === 'starting' || next.status === 'port-busy') {
      patch({ status: next.errors > 0 ? 'error' : 'up', upSince: next.upSince ?? now, busyPort: null })
    }
  }

  switch (line.kind) {
    case 'busy':
      if (next.status !== 'stopping') patch({ status: 'port-busy', busyPort: line.busyPort })
      break
    case 'error':
      patch({ errors: next.errors + 1, ...(next.status === 'stopping' ? {} : { status: 'error' as const }) })
      break
    case 'warning':
      patch({ warnings: next.warnings + 1 })
      break
    case 'ok':
      if (next.errors > 0 || next.status === 'error') {
        patch({ errors: 0, status: next.urls.length ? 'up' : 'starting' })
      }
      if (next.urls.length) patch({ pulse: next.pulse + 1 })
      break
    case 'rebuild':
      if (next.urls.length) patch({ pulse: next.pulse + 1 })
      break
  }
  return next
}

/** O processo saiu. `requested`: a pessoa pediu para parar (botão Parar ou Ctrl+C). */
export function finishServer(info: ServerInfo, exitCode: number | null, requested: boolean): ServerInfo {
  const ok = exitCode == null || exitCode === 0
  return {
    ...info,
    exitCode,
    stuck: false,
    status: requested || ok ? 'stopped' : info.status === 'port-busy' ? 'port-busy' : 'crashed',
  }
}

/** Tempo no ar, curto: "há 12 s", "há 4 min", "há 2 h", "há 3 dias". */
export function uptimeLabel(ms: number): string {
  const s = Math.max(0, Math.floor(ms / 1000))
  if (s < 60) return `há ${s} s`
  const m = Math.floor(s / 60)
  if (m < 60) return `há ${m} min`
  const h = Math.floor(m / 60)
  if (h < 24) return `há ${h} h`
  const d = Math.floor(h / 24)
  return d === 1 ? 'há 1 dia' : `há ${d} dias`
}

/** Tempo subindo: "12 s", "1 min 12 s". */
export function elapsedLabel(ms: number): string {
  const s = Math.max(0, Math.floor(ms / 1000))
  if (s < 60) return `${s} s`
  const m = Math.floor(s / 60)
  const rest = s % 60
  return rest ? `${m} min ${rest} s` : `${m} min`
}

/** A partir de quantos segundos subindo a barra diz "Subindo há …". */
export const SLOW_START_MS = 20_000

/** Porta do endereço (":3000"), ou o endereço sem o esquema quando não há porta. */
export function portLabel(url: string): string {
  const port = /:(\d{2,5})(?:\/|$)/.exec(url.replace(/^https?:\/\//, '//'))?.[1]
  return port ? `:${port}` : hostPort(url)
}

/** Endereço para mostrar: sem o http:// e sem a barra final. */
export const displayUrl = (url: string) => url.replace(/^https?:\/\//, '')

/** Rótulo do estado, igual na barra e no cartão. */
export function statusLabel(info: ServerInfo, now: number): string {
  switch (info.status) {
    case 'starting':
      return now - info.startedAt >= SLOW_START_MS ? `Subindo há ${elapsedLabel(now - info.startedAt)}` : 'Subindo…'
    case 'up':
      return 'No ar'
    case 'error':
      return 'Com erro'
    case 'port-busy':
      return info.busyPort ? `Porta ${info.busyPort} ocupada` : 'Porta ocupada'
    case 'crashed':
      return info.exitCode == null ? 'Caiu' : `Caiu · código ${info.exitCode}`
    case 'stopping':
      return 'Parando…'
    case 'stopped':
      return 'Parado'
    case 'restarting':
      return 'Reiniciando…'
  }
}

/** Tom do ponto de estado. */
export function statusTone(status: ServerStatus): 'boot' | 'up' | 'err' | 'off' {
  if (status === 'up') return 'up'
  if (status === 'error' || status === 'port-busy' || status === 'crashed') return 'err'
  if (status === 'stopped') return 'off'
  return 'boot'
}

/** Vale um aviso no sino? Só ao cair, no primeiro erro e com a porta ocupada (não a cada erro de um build quebrado). */
export function serverNotice(prev: ServerInfo | null, next: ServerInfo | null): { title: string; body: string } | null {
  if (!next || prev?.status === next.status) return null
  if (next.status === 'crashed') {
    return {
      title: 'Servidor caiu',
      body: `${next.command}${next.exitCode == null ? '' : ` · código ${next.exitCode}`}`,
    }
  }
  if (next.status === 'error' && prev?.status !== 'error') return { title: 'Servidor com erro', body: next.command }
  if (next.status === 'port-busy') {
    return { title: next.busyPort ? `Porta ${next.busyPort} ocupada` : 'Porta ocupada', body: next.command }
  }
  return null
}

/** Pastas que sozinhas não dizem qual é o projeto: o nome leva o pai junto ("termo/web"). */
const GENERIC_DIRS = new Set([
  'src',
  'web',
  'app',
  'apps',
  'site',
  'www',
  'ui',
  'client',
  'server',
  'api',
  'frontend',
  'backend',
  'packages',
  'dashboard',
  'docs',
])

/**
 * Nome do projeto para mostrar ao lado da porta: a pasta onde o comando rodou (seguindo um `cd pasta &&` no
 * começo do comando), com o pai quando ela tem nome genérico. Sem pasta conhecida, `null` (mostra-se o comando).
 */
export function projectName(cwd: string | null | undefined, command = ''): string | null {
  if (!cwd) return null
  const parts = cwd.split(/[\\/]+/).filter(Boolean)
  const cd = /^\s*(?:cd|pushd|set-location)\s+(?:-\w+\s+)?(["']?)([^"'&|;]+?)\1\s*(?:&&|;|\|\|)/i.exec(command)?.[2]
  if (cd) {
    const target = cd.trim()
    if (/^(?:[a-z]:)?[\\/]|^~/i.test(target)) parts.splice(0, parts.length, ...target.split(/[\\/]+/).filter(Boolean))
    else
      for (const seg of target.split(/[\\/]+/)) {
        if (seg === '..') parts.pop()
        else if (seg && seg !== '.') parts.push(seg)
      }
  }
  // Raiz de unidade ("D:") não é nome de projeto.
  const named = parts.filter((p) => !/^[a-z]:$/i.test(p))
  const last = named.at(-1)
  if (!last) return null
  const parent = named.at(-2)
  return GENERIC_DIRS.has(last.toLowerCase()) && parent ? `${parent}/${last}` : last
}

/** Servidor de uma aba, para o painel de servidores. */
export interface TabServer {
  key: number
  /** Nome da aba, como na lateral. */
  tab: string
  info: ServerInfo
}

/**
 * Servidores para o painel: os com falha primeiro, o resto na ordem das abas. Os parados por você ficam de fora
 * (a barra da aba já some em 3 s).
 */
export function orderServers(list: readonly TabServer[]): TabServer[] {
  return list
    .filter((s) => s.info.status !== 'stopped')
    .map((s, i) => ({ s, i, err: statusTone(s.info.status) === 'err' ? 0 : 1 }))
    .sort((a, b) => a.err - b.err || a.i - b.i)
    .map(({ s }) => s)
}

/**
 * Resumo do botão da barra inferior: "termo :1420" com um servidor; "1 com erro · 2 no ar · 1 subindo" com vários.
 * `null` quando não há servidor para mostrar.
 */
export function serversSummary(list: readonly TabServer[]): { text: string; tone: 'boot' | 'up' | 'err' } | null {
  const shown = orderServers(list)
  if (!shown.length) return null
  const tones = shown.map((s) => statusTone(s.info.status))
  const tone = tones.includes('err') ? 'err' : tones.includes('up') ? 'up' : 'boot'
  if (shown.length === 1) {
    const { info } = shown[0]
    const name = info.project ?? info.command
    const where = info.urls[0] ? portLabel(info.urls[0]) : null
    return {
      text: where && tone !== 'err' ? `${name} ${where}` : `${name} · ${statusLabel(info, 0).toLowerCase()}`,
      tone,
    }
  }
  const count = (t: string) => tones.filter((x) => x === t).length
  const parts = [
    count('err') && `${count('err')} com erro`,
    count('up') && `${count('up')} no ar`,
    count('boot') && `${count('boot')} subindo`,
  ].filter(Boolean)
  return { text: parts.join(' · '), tone }
}
