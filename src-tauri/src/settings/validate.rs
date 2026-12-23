//! Formatos conferidos por mais de uma seção.

/// Atalho no formato do tauri-plugin-global-shortcut (`Ctrl+Alt+T`); vazio desliga. Aqui só se confere
/// o formato; a combinação em si é validada ao registrar.
pub fn is_valid_hotkey(h: &str) -> bool {
    h.is_empty()
        || (h.len() <= 40
            && h.split('+').all(|p| !p.is_empty())
            && h.chars().all(|c| c.is_ascii_alphanumeric() || "+`-=[];',./\\".contains(c)))
}

/// `auto`, `pwsh`, `powershell`, `cmd`, `bash` (Git Bash), `wsl` ou `wsl:<distro>` (letras, números, `.`, `_`, `-`).
pub fn is_valid_shell(s: &str) -> bool {
    match s {
        "auto" | "pwsh" | "powershell" | "cmd" | "bash" | "wsl" => true,
        _ => s.strip_prefix("wsl:").is_some_and(|d| {
            (1..=64).contains(&d.len()) && d.chars().all(|c| c.is_ascii_alphanumeric() || "._-".contains(c))
        }),
    }
}

/// `ask` (perguntar), `panel` (painel do Termo), `browser` (padrão do Windows) ou `app:<id>` (um navegador instalado).
pub(super) fn is_valid_link_app(s: &str) -> bool {
    match s {
        "ask" | "panel" | "browser" => true,
        _ => s.strip_prefix("app:").is_some_and(|id| {
            (1..=255).contains(&id.len()) && !id.chars().any(|c| c.is_control() || c == '\\')
        }),
    }
}

pub(super) fn is_hex_color(c: &str) -> bool {
    c.len() == 7 && c.starts_with('#') && c[1..].chars().all(|c| c.is_ascii_hexdigit())
}

/// Ids de tema: letras minúsculas, números e hífen, até 40 caracteres.
pub(super) fn is_valid_theme_id(id: &str) -> bool {
    !id.is_empty()
        && id.len() <= 40
        && id
            .chars()
            .all(|c| c.is_ascii_lowercase() || c.is_ascii_digit() || c == '-')
}
