//! Navegadores instalados (chave `StartMenuInternet` do registro) e abrir um link num deles.

use std::path::{Path, PathBuf};
use std::process::Command;

use serde::Serialize;
use windows_registry::{Key, CLASSES_ROOT, CURRENT_USER, LOCAL_MACHINE};

const CLIENTS: &str = r"SOFTWARE\Clients\StartMenuInternet";
const USER_CHOICE: &str = r"Software\Microsoft\Windows\Shell\Associations\UrlAssociations\https\UserChoice";

#[derive(Debug, Serialize)]
pub struct Browser {
    /// Nome da chave no registro (`Google Chrome`, `Vivaldi.DHHM5...`).
    pub id: String,
    pub name: String,
    /// É o navegador padrão do Windows.
    pub default: bool,
    #[serde(skip)]
    exe: PathBuf,
}

/// Executável de um comando do registro: `"C:\...\chrome.exe" --opção "%1"` ou o caminho sem aspas.
fn exe_of(command: &str) -> Option<PathBuf> {
    let command = command.trim();
    let exe = match command.strip_prefix('"') {
        Some(rest) => rest.split('"').next()?,
        None => &command[..command.to_ascii_lowercase().find(".exe")? + 4],
    };
    let local = exe.as_bytes().get(1) == Some(&b':');
    (local && exe.to_ascii_lowercase().ends_with(".exe")).then(|| PathBuf::from(exe))
}

fn command_exe(root: &Key, path: &str) -> Option<PathBuf> {
    exe_of(&root.open(format!(r"{path}\shell\open\command")).ok()?.get_string("").ok()?)
}

fn same_file(a: &Path, b: &Path) -> bool {
    a.as_os_str().eq_ignore_ascii_case(b.as_os_str())
}

/// Em ordem alfabética, com o padrão do Windows primeiro. O Internet Explorer fica de fora: só redireciona ao Edge.
pub fn installed() -> Vec<Browser> {
    let default = CURRENT_USER
        .open(USER_CHOICE)
        .and_then(|k| k.get_string("ProgId"))
        .ok()
        .and_then(|id| command_exe(CLASSES_ROOT, &id));
    let mut found: Vec<Browser> = Vec::new();
    for root in [CURRENT_USER, LOCAL_MACHINE] {
        let Ok(clients) = root.open(CLIENTS) else { continue };
        let Ok(ids) = clients.keys() else { continue };
        for id in ids {
            let Some(exe) = command_exe(&clients, &id) else { continue };
            if id.eq_ignore_ascii_case("IEXPLORE.EXE") || !exe.is_file() || found.iter().any(|b| same_file(&b.exe, &exe)) {
                continue;
            }
            let name = clients.open(&id).and_then(|k| k.get_string("")).ok().filter(|n| !n.trim().is_empty());
            found.push(Browser {
                name: name.unwrap_or_else(|| id.clone()),
                default: default.as_deref().is_some_and(|d| same_file(d, &exe)),
                id,
                exe,
            });
        }
    }
    found.sort_by_key(|b| (!b.default, b.name.to_lowercase()));
    found
}

/// Abre `url` (já validada como http/https) no navegador `id`. O caminho vem sempre do registro, nunca da interface.
pub fn open(id: &str, url: &str) -> Result<(), String> {
    let browser = installed().into_iter().find(|b| b.id == id).ok_or("O navegador não foi encontrado")?;
    Command::new(&browser.exe).arg(url).spawn().map(drop).map_err(|e| format!("{}: {e}", browser.name))
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn exe_from_registry_commands() {
        let chrome = Some(PathBuf::from(r"C:\Program Files\Google\chrome.exe"));
        assert_eq!(exe_of(r#""C:\Program Files\Google\chrome.exe""#), chrome);
        assert_eq!(exe_of(r#""C:\Program Files\Google\chrome.exe" --single-argument "%1""#), chrome);
        assert_eq!(exe_of(r"C:\Program Files\Google\chrome.exe -url %1"), chrome);
        assert_eq!(exe_of(r#""\\servidor\x\chrome.exe""#), None);
        assert_eq!(exe_of(r#""C:\x\roda.bat""#), None);
        assert_eq!(exe_of(""), None);
    }

    #[test]
    fn unknown_browser_is_an_error() {
        assert!(open("não existe", "https://example.com").is_err());
    }
}
