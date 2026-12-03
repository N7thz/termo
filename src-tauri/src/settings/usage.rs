//! Bateria do uso do Claude.

use serde::{Deserialize, Serialize};

/// Bateria do uso do Claude (src/features/usage-battery).
#[derive(Clone, Debug, Serialize, Deserialize, PartialEq)]
#[serde(rename_all = "camelCase", default)]
pub struct UsageSettings {
    /// `session`: a bateria mostra a sessão atual (janela de 5 h); `tightest`: o limite mais apertado.
    pub mode: String,
    /// Abaixo dessa carga livre (%) a semana aparece ao lado da bateria; 0 desliga.
    pub week_alert: u32,
    /// Aviso do Windows quando a sessão passa de 80% e de 95% de uso.
    pub notify: bool,
}

impl Default for UsageSettings {
    fn default() -> Self {
        Self { mode: "session".into(), week_alert: 25, notify: true }
    }
}

impl UsageSettings {
    pub(super) fn sanitized(mut self) -> Self {
        if self.mode != "tightest" {
            self.mode = "session".into();
        }
        self.week_alert = self.week_alert.min(100);
        self
    }
}
