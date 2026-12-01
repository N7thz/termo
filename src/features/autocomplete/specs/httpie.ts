import { type Command, cmd, flag } from './types'

/** Flags do HTTPie (`http`/`https`), da 3.x. */
const flags = [
  flag('--json -j', 'corpo em JSON (padrão)'),
  flag('--form -f', 'corpo como formulário'),
  flag('--multipart', 'formulário multipart'),
  flag('--raw', 'corpo cru', true),
  flag('--offline', 'monta o pedido sem enviar'),
  flag('--verbose -v', 'mostra o pedido e a resposta'),
  flag('--headers -h', 'só os cabeçalhos da resposta'),
  flag('--body -b', 'só o corpo da resposta'),
  flag('--meta -m', 'só o tempo e o tamanho'),
  flag('--print -p', 'o que mostrar: H B h b m', true),
  flag('--pretty', 'all, colors, format ou none', true),
  flag('--style -s', 'tema das cores', true),
  flag('--sorted', 'ordena cabeçalhos e chaves'),
  flag('--unsorted', 'mantém a ordem original'),
  flag('--stream -S', 'mostra a resposta enquanto chega'),
  flag('--quiet -q', 'sem saída'),
  flag('--check-status', 'sai com erro em 3xx, 4xx e 5xx'),
  flag('--follow -F', 'segue redirecionamentos'),
  flag('--all', 'mostra as respostas intermediárias'),
  flag('--max-redirects', 'limite de redirecionamentos', true),
  flag('--timeout', 'segundos até desistir', true),
  flag('--auth -a', 'usuário:senha ou token', true),
  flag('--auth-type -A', 'basic, digest ou bearer', true),
  flag('--session', 'sessão nomeada (cookies e cabeçalhos)', true),
  flag('--session-read-only', 'usa a sessão sem gravar', true),
  flag('--download -d', 'baixa o corpo para um arquivo'),
  flag('--output -o', 'arquivo de saída', true),
  flag('--continue -c', 'retoma o download'),
  flag('--verify', 'yes, no ou o caminho do CA', true),
  flag('--cert', 'certificado do cliente', true),
  flag('--cert-key', 'chave do certificado', true),
  flag('--proxy', 'protocolo:url do proxy', true),
  flag('--chunked', 'envia em partes'),
  flag('--compress -x', 'comprime o corpo'),
  flag('--path-as-is', 'não normaliza o caminho'),
  flag('--ignore-stdin -I', 'não lê a entrada padrão'),
  flag('--default-scheme', 'esquema padrão (http)', true),
  flag('--response-charset', 'charset da resposta', true),
  flag('--response-mime', 'tipo da resposta', true),
  flag('--version', 'versão'),
  flag('--help', 'ajuda'),
]

/** Os métodos entram como subcomandos: são a primeira palavra livre (`http POST :3000/x a=1`). */
const methods: Array<[string, string]> = [
  ['GET', 'lê o recurso'],
  ['POST', 'cria ou envia dados'],
  ['PUT', 'substitui o recurso'],
  ['PATCH', 'altera parte do recurso'],
  ['DELETE', 'apaga o recurso'],
  ['HEAD', 'só os cabeçalhos'],
  ['OPTIONS', 'métodos aceitos'],
]

const client = (name: string, description: string): Command =>
  cmd(name, description, { flags, subcommands: methods.map(([n, d]) => cmd(n, d)) })

export const http = client('http', 'pedidos HTTP (HTTPie)')
export const https = client('https', 'pedidos HTTPS (HTTPie)')

const plugins = cmd('plugins', 'plugins', {
  subcommands: [
    cmd('install', 'instala'),
    cmd('upgrade', 'atualiza'),
    cmd('uninstall', 'remove'),
    cmd('list', 'lista'),
  ],
})

export const httpie = cmd('httpie', 'gerencia o HTTPie', {
  flags: [flag('--version', 'versão'), flag('--help', 'ajuda'), flag('--debug', 'detalhes de depuração')],
  subcommands: [
    cmd('cli', 'opções da linha de comando', {
      subcommands: [
        cmd('check-updates', 'procura versão nova'),
        cmd('export-args', 'exporta as opções em JSON'),
        cmd('sessions', 'sessões gravadas', { subcommands: [cmd('upgrade', 'atualiza uma sessão')] }),
        plugins,
      ],
    }),
    plugins,
  ],
})
