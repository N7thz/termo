//! Termo aberto como administrador: a marca na interface e a instância própria.
//!
//! Com o UAC, o Termo elevado é outro aplicativo para o Windows (identificador com `.admin`): abre ao lado do
//! normal em vez de cair na instância única dele, com sessão, `settings.json` e pasta do WebView2 próprios (o
//! WebView2 não divide a pasta entre um processo elevado e um comum).

use std::path::Path;

use tauri::Config;

const SUFFIX: &str = ".admin";
const TITLE: &str = "Termo (administrador)";

/// Este processo tem direitos de administrador?
pub fn is_elevated() -> bool {
    use windows::Win32::Security::TokenElevation;
    token_value(TokenElevation).is_some_and(|v| v != 0)
}

/// Elevado pelo UAC, com um Termo comum possível ao lado. Com o UAC desligado (ou na conta Administrador interna)
/// todo processo é elevado: aí o Termo é um só e continua com as pastas de sempre.
pub fn is_separate() -> bool {
    use windows::Win32::Security::{TokenElevationType, TokenElevationTypeFull};
    token_value(TokenElevationType) == Some(TokenElevationTypeFull.0 as u32)
}

/// As duas classes consultadas aqui devolvem um valor de 32 bits.
fn token_value(class: windows::Win32::Security::TOKEN_INFORMATION_CLASS) -> Option<u32> {
    use windows::Win32::Foundation::{CloseHandle, HANDLE};
    use windows::Win32::Security::{GetTokenInformation, TOKEN_QUERY};
    use windows::Win32::System::Threading::{GetCurrentProcess, OpenProcessToken};
    let (mut token, mut value, mut len) = (HANDLE::default(), 0u32, 0u32);
    // SAFETY: `value` tem os 4 bytes informados, e o token é fechado uma vez, só se abriu.
    unsafe {
        OpenProcessToken(GetCurrentProcess(), TOKEN_QUERY, &mut token).ok()?;
        let read = GetTokenInformation(token, class, Some(&mut value as *mut u32 as *mut _), 4, &mut len);
        let _ = CloseHandle(token);
        read.ok()?;
    }
    Some(value)
}

/// Antes de subir o app: título das janelas (Alt+Tab, barra de tarefas) e, separado, o identificador.
pub fn configure(config: &mut Config, elevated: bool, separate: bool) {
    if elevated {
        for w in &mut config.app.windows {
            w.title = TITLE.into();
        }
    }
    if separate {
        config.identifier.push_str(SUFFIX);
    }
}

/// Primeira abertura separada: começa com uma cópia das configurações do Termo normal (`dir` é a pasta deste).
pub fn seed_settings(dir: &Path) -> std::io::Result<()> {
    let to = dir.join("settings.json");
    let Some(normal) = dir.to_str().and_then(|d| d.strip_suffix(SUFFIX)) else { return Ok(()) };
    let from = Path::new(normal).join("settings.json");
    if to.exists() || !from.exists() {
        return Ok(());
    }
    std::fs::create_dir_all(dir)?;
    std::fs::copy(from, to).map(|_| ())
}

/// O Windows só mostra avisos de um identificador registrado; o instalador registra apenas o do Termo normal.
pub fn register_notifications(identifier: &str) -> Result<(), String> {
    windows_registry::CURRENT_USER
        .create(format!(r"Software\Classes\AppUserModelId\{identifier}"))
        .and_then(|k| k.set_string("DisplayName", TITLE))
        .map_err(|e| e.to_string())
}

#[cfg(test)]
mod tests {
    use super::*;

    fn config() -> Config {
        serde_json::from_str(include_str!("../tauri.conf.json")).unwrap()
    }

    #[test]
    fn only_the_uac_elevated_app_gets_its_own_identifier() {
        let mut normal = config();
        configure(&mut normal, false, false);
        assert_eq!((normal.identifier.as_str(), normal.app.windows[0].title.as_str()), ("dev.termo.app", "Termo"));
        let mut no_uac = config();
        configure(&mut no_uac, true, false);
        assert_eq!((no_uac.identifier.as_str(), no_uac.app.windows[0].title.as_str()), ("dev.termo.app", TITLE));
        let mut admin = config();
        configure(&mut admin, true, true);
        assert_eq!(admin.identifier, "dev.termo.app.admin");
    }

    #[test]
    fn token_is_readable_and_separate_implies_elevated() {
        use windows::Win32::Security::TokenElevation;
        assert!(token_value(TokenElevation).is_some());
        assert!(!is_separate() || is_elevated());
    }

    #[test]
    fn seeds_settings_only_once() {
        let root = std::env::temp_dir().join(format!("termo-elevation-{}", std::process::id()));
        let (normal, admin) = (root.join("app"), root.join("app.admin"));
        std::fs::create_dir_all(&normal).unwrap();
        seed_settings(&admin).unwrap();
        assert!(!admin.join("settings.json").exists());
        std::fs::write(normal.join("settings.json"), "1").unwrap();
        seed_settings(&admin).unwrap();
        std::fs::write(normal.join("settings.json"), "2").unwrap();
        seed_settings(&admin).unwrap();
        assert_eq!(std::fs::read_to_string(admin.join("settings.json")).unwrap(), "1");
        let _ = std::fs::remove_dir_all(&root);
    }
}
