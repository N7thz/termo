---
description: Lança uma versão nova do Termo (valida, commita, push no master e acompanha a Release automática)
argument-hint: "[mensagem do commit, opcional]"
---

# Release do Termo

A versão sai sozinha do CI: todo push no `master` passa pelo `.github/workflows/auto-release.yml`, que roda o
`bun run release --next` sobre os commits desde a última tag `v*` (`feat:` sobe a minor, `fix:` sobe o patch, `!`
ou `BREAKING CHANGE` sobe a major; `chore:`, `docs:`, `refactor:`, `test:` não geram versão). Ele faz o commit
"chore: versão X.Y.Z" e a tag, e chama o `release.yml`, que gera o instalador. Não rode `bun run release <versão>`
à mão nem crie a tag: isso duplica o que o CI faz.

1. Confira se está no `master` (`git status -sb`). Em outra branch, pare e pergunte.
2. Veja o que vai sair: `git status`, `git diff` e `git log origin/master..HEAD`. Não havendo nada para commitar nem
   commits locais, avise e pare.
3. Valide com `bun run check`. Se falhar com "O arquivo já está sendo usado por outro processo" (os error 32), é o
   `bun run dev` aberto travando `src-tauri/target/debug`: rode `bun run typecheck`, `bun run lint` e `bun test src
   scripts`, e avise que o clippy e os testes do Rust ficaram para o CI. Qualquer outra falha: corrija ou pare.
4. Commite só o que é desta tarefa (respeite as reservas do coord; nada de `git add -A`). Mensagem em português, no
   padrão de Conventional Commits: use `$ARGUMENTS` se veio, senão escreva uma. Ela decide a versão: código que muda
   o comportamento é `feat:` ou `fix:`; com só `chore:`/`docs:`, avise que não vai sair versão.
5. `git push origin master`. Recusado por commits novos no remoto: `git pull --rebase origin master` e tente de novo;
   nunca `--force`.
6. Mostre a versão esperada com `bun run release --next` (rodado depois do push, sobre a última tag) e confira se os
   workflows começaram: `gh run list --limit 3`.
7. Responda com o hash do commit, a versão esperada e o id da execução da "Release automática", sugerindo
   `gh run watch <id>` para acompanhar até o fim.
