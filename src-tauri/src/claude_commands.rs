//! Comandos de barra próprios para o menu Comandos da barra do Claude: os `.md` de `commands/` da conta
//! (a pasta de configuração, `~/.claude` ou a do `CLAUDE_CONFIG_DIR`) e de `.claude/commands` do projeto.

use std::path::Path;

use serde::Serialize;

#[derive(Debug, Clone, PartialEq, Eq, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct SlashCommand {
    /// Com a barra: `/commit`.
    pub command: String,
    pub description: String,
    /// Do projeto (`.claude/commands` da pasta) ou da conta.
    pub project: bool,
}

/// Descrição: o `description` do frontmatter ou, sem ele, o primeiro título/linha do corpo.
fn description(text: &str) -> String {
    let mut body = text.lines().map(str::trim).peekable();
    if body.peek() == Some(&"---") {
        body.next();
        for line in body.by_ref() {
            if line == "---" {
                break;
            }
            if let Some(v) = line.strip_prefix("description:") {
                return v.trim().trim_matches(['"', '\'']).to_string();
            }
        }
    }
    body.find(|l| !l.is_empty()).map(|l| l.trim_start_matches('#').trim().to_string()).unwrap_or_default()
}

/// Nome que o Claude Code aceita depois da barra: letras, números, `-`, `_` e `:`.
fn valid(name: &str) -> bool {
    !name.is_empty() && name.len() <= 64 && name.chars().all(|c| c.is_ascii_alphanumeric() || "-_:".contains(c))
}

// shortcut: só o primeiro nível da pasta; subpastas (`/pasta:nome`) ficam de fora até alguém usar.
fn read_dir(dir: &Path, project: bool, out: &mut Vec<SlashCommand>) {
    let Ok(entries) = std::fs::read_dir(dir) else { return };
    for e in entries.flatten() {
        let path = e.path();
        if path.extension().and_then(|x| x.to_str()) != Some("md") || e.metadata().map(|m| m.len() > 256 * 1024).unwrap_or(true) {
            continue;
        }
        let stem = path.file_stem().and_then(|s| s.to_str()).unwrap_or_default();
        if !valid(stem) {
            continue;
        }
        let command = format!("/{stem}");
        if out.iter().any(|c| c.command == command) {
            continue;
        }
        let description = std::fs::read_to_string(&path).map(|t| description(&t)).unwrap_or_default();
        out.push(SlashCommand { command, description, project });
    }
}

/// Comandos do projeto (`<cwd>/.claude/commands`) e da conta (`<conta>/commands`); o do projeto vale sobre o de
/// mesmo nome. Ordem: projeto, depois conta, cada um por nome.
pub fn list(cwd: Option<&Path>, account: Option<&Path>) -> Vec<SlashCommand> {
    let mut out = Vec::new();
    if let Some(cwd) = cwd {
        read_dir(&cwd.join(".claude").join("commands"), true, &mut out);
    }
    if let Some(account) = account {
        read_dir(&account.join("commands"), false, &mut out);
    }
    out.sort_by(|a, b| (!a.project, &a.command).cmp(&(!b.project, &b.command)));
    out
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn reads_description() {
        assert_eq!(description("---\ndescription: \"Faz o commit\"\n---\n# Outro"), "Faz o commit");
        assert_eq!(description("# Commit e push\n\nFaça..."), "Commit e push");
        assert_eq!(description("---\nmodel: opus\n---\n\nTexto"), "Texto");
        assert_eq!(description(""), "");
    }

    #[test]
    fn project_overrides_account() {
        let root = std::env::temp_dir().join(format!("termo-cmds-{}", std::process::id()));
        let _ = std::fs::remove_dir_all(&root);
        let proj = root.join("proj").join(".claude").join("commands");
        let acc = root.join("conta").join("commands");
        for (dir, name, text) in [(&proj, "commit", "# do projeto"), (&acc, "commit", "# da conta"), (&acc, "merge-main", "# merge"), (&acc, "com espaço", "# x")] {
            std::fs::create_dir_all(dir).unwrap();
            std::fs::write(dir.join(format!("{name}.md")), text).unwrap();
        }
        let l = list(Some(&root.join("proj")), Some(&root.join("conta")));
        assert_eq!(
            l.iter().map(|c| (c.command.as_str(), c.description.as_str(), c.project)).collect::<Vec<_>>(),
            vec![("/commit", "do projeto", true), ("/merge-main", "merge", false)]
        );
        std::fs::remove_dir_all(&root).ok();
    }
}
