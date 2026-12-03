# Termo: regras para quem trabalha neste repositório

Terminal para Windows inspirado no Warp: Tauri 2 (Rust, `src-tauri/`), React 19 + xterm.js (`src/`) e o comando
`termo` (Rust, `cli/`, um projeto Cargo à parte). O README tem o mapa das pastas (seção "Estrutura") e o DESIGN.md as
regras visuais.

## Validar

- `bun run check` antes de commitar: typecheck, Biome, clippy com `-D warnings` e todos os testes (bun e cargo). O CI
  roda o mesmo.
- Testes do frontend ficam ao lado do código (`*.test.ts`, `bun test`); os do Rust, num `mod tests` no próprio arquivo.
- Rust fixo em `rust-toolchain.toml`. Para subir a versão, troque lá e corrija os avisos novos do clippy no mesmo commit.
- O clippy do app precisa do `cli/target/release/termo.exe`: o `bun run lint:rust` compila o CLI antes.
- Fim de linha LF (`.gitattributes`). O Biome falha com CRLF.

## Onde mexer

- **Chamada nova ao backend**: o comando `#[tauri::command]` vai em `src-tauri/src/commands/` (ou no módulo da área),
  é registrado no `generate_handler!` do `src-tauri/src/lib.rs` e ganha a função tipada em `src/lib/ipc.ts`. O
  frontend nunca chama `invoke` direto.
- **Configuração nova**: o campo entra em `Settings` e em `SettingsPatch` (`src-tauri/src/settings/`), com default e
  sanitize; no tipo de `src/shared/types.ts`; no default de `src/shared/settings.ts`; no
  `src/shared/settings.contract.json` (o teste compara os dois lados); e, se for levada para outra máquina, nas seções
  de `src/features/config-io`.
- **Citar argumento ou montar `cd` para um shell**: use `src/lib/shell.ts` (`quoteArg`, `cdCommand`, `familyOfShell`, `isPowerShell`).
  Não escreva outro escape. Os workflows (`features/workflows/params.ts`) têm um escape próprio, só do PowerShell, por
  contexto de aspas.
- **Classes repetidas de UI** (painéis, menus, tooltips, botões): `src/lib/ui.ts`.
- **Consulta periódica** (poll) no frontend: ponha `useDocumentVisible()` (`src/lib/useDocumentVisible.ts`) na
  condição do efeito, para ela parar com a janela minimizada ou na bandeja.
- **Subcomando novo do `termo`**: parse e envio em `src-tauri/src/control.rs`, execução em
  `src/features/cli/useCliActions.ts`, texto de ajuda em `cli/src/main.rs` e linha na tabela do README.

## Interface

- Todo texto em português do Brasil, curto e direto.
- Cores só pelos tokens do tema (`--bg`, `--surface`, `--text`, `--muted`, `--accent`, `--tone-*`... em
  `src/tailwind.css`). Nunca hex fixo em componente.
- Respeitar "reduzir movimento" (`motion-reduce:`) e "reduzir transparência" (`reduced-transparency:`).
- O `html` fica em 16px; o tamanho da interface é o zoom do webview.
- Ícones de `lucide-react`.

## Segurança

- Dado que vem de fora (saída de programa, página do painel de navegador, arquivo importado, repositório clonado) nunca
  chega a um sink privilegiado sem validação: abrir URL só http/https, caminhos de rede recusados, o `claude -p` da IA
  roda numa pasta neutra sem configurações de projeto.
- O painel de navegador nunca carrega a origem do próprio app (`tauri.localhost`).

## Não mexer

- `.claude/skills/` são skills de terceiros sobre Tauri; não edite.
- Não reabrir a escolha Tauri vs Electron.
