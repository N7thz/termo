//! Partes da janela que podem ser ligadas e desligadas.

use serde::{Deserialize, Serialize};

#[derive(Clone, Debug, Serialize, Deserialize, PartialEq)]
#[serde(rename_all = "camelCase", default)]
pub struct LayoutSettings {
    pub sidebar: bool,
    /// Lateral minimizada: uma faixa estreita só com os ícones das abas.
    pub sidebar_collapsed: bool,
    pub status_bar: bool,
    pub diff_badge: bool,
}

impl Default for LayoutSettings {
    fn default() -> Self {
        Self {
            sidebar: true,
            sidebar_collapsed: false,
            status_bar: true,
            diff_badge: true,
        }
    }
}
