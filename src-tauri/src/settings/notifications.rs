//! Avisos do Windows.

use serde::{Deserialize, Serialize};

#[derive(Clone, Debug, Serialize, Deserialize, PartialEq)]
#[serde(rename_all = "camelCase", default)]
pub struct NotificationSettings {
    pub enabled: bool,
    /// Aba do Claude esperando você ou bloqueada (pedido de permissão).
    pub claude: bool,
    /// Comando que terminou depois de `command_secs` segundos com a janela sem foco.
    pub commands: bool,
    pub command_secs: u32,
}

impl Default for NotificationSettings {
    fn default() -> Self {
        Self { enabled: true, claude: true, commands: true, command_secs: 30 }
    }
}

pub const COMMAND_SECS_MIN: u32 = 5;
pub const COMMAND_SECS_MAX: u32 = 3600;
