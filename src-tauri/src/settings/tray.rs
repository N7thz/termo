//! Ícone na bandeja e o que fechar/minimizar fazem.

use serde::{Deserialize, Serialize};
use super::yes;

#[derive(Clone, Debug, Serialize, Deserialize, PartialEq)]
#[serde(rename_all = "camelCase", default)]
pub struct TraySettings {
    /// Mostra o ícone na bandeja, com o menu (mostrar, nova aba, Claude Code, nova janela, sair).
    pub enabled: bool,
    /// Fechar a janela principal só a esconde; as abas continuam rodando. Sair pelo menu da bandeja.
    pub close_to_tray: bool,
    /// Minimizar a janela principal a esconde na bandeja (some da barra de tarefas).
    pub minimize_to_tray: bool,
    /// Abre o Termo junto com o Windows.
    pub launch_at_login: bool,
    /// Aberto junto com o Windows, fica só na bandeja (sem janela) até ser chamado.
    pub start_hidden: bool,
    /// Modo leve em segundo plano: minimizado ou na bandeja, o WebView2 vai para o modo de pouca memória
    /// e a memória ociosa do Termo e das abas volta ao Windows (memory.rs). Ligado por padrão.
    #[serde(default = "yes")]
    pub light_background: bool,
}

impl Default for TraySettings {
    fn default() -> Self {
        Self {
            enabled: false,
            close_to_tray: false,
            minimize_to_tray: false,
            launch_at_login: false,
            start_hidden: false,
            light_background: true,
        }
    }
}

impl TraySettings {
    /// Esconder na bandeja só vale com o ícone ligado: sem ele, a janela sumiria sem volta.
    pub fn hides_on_close(&self) -> bool {
        self.enabled && self.close_to_tray
    }
    pub fn hides_on_minimize(&self) -> bool {
        self.enabled && self.minimize_to_tray
    }
    pub fn starts_hidden(&self) -> bool {
        self.enabled && self.start_hidden
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::settings::Settings;

    #[test]
    fn tray_options_need_the_icon() {
        let mut t = TraySettings { close_to_tray: true, minimize_to_tray: true, start_hidden: true, ..Default::default() };
        assert!(!t.hides_on_close() && !t.hides_on_minimize() && !t.starts_hidden());
        t.enabled = true;
        assert!(t.hides_on_close() && t.hides_on_minimize() && t.starts_hidden());
        // Arquivo antigo, sem o campo: tudo desligado.
        let s: Settings = serde_json::from_str("{}").unwrap();
        assert_eq!(s.tray, TraySettings::default());
    }
}
