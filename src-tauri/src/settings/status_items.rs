//! Itens próprios da barra de status.

use serde::{Deserialize, Serialize};
use super::validate::is_valid_theme_id;

pub const MAX_STATUS_ITEMS: usize = 10;
pub const STATUS_SECS_MIN: u32 = 5;
pub const STATUS_SECS_MAX: u32 = 3600;
pub const MAX_STATUS_COMMAND: usize = 500;
/// Ícones que o frontend sabe desenhar (features/status-items); vazio = sem ícone.
const STATUS_ICONS: &[&str] = &["", "terminal", "cloud", "box", "database", "git", "server", "activity", "globe"];

#[derive(Clone, Debug, Serialize, Deserialize, PartialEq)]
#[serde(rename_all = "camelCase", default)]
pub struct StatusItem {
    /// Letras minúsculas, números e hífen; único na lista.
    pub id: String,
    /// Até 30 caracteres; vazio mostra só o ícone e o resultado.
    pub label: String,
    pub icon: String,
    /// Uma linha, rodada no PowerShell.
    pub command: String,
    pub interval_secs: u32,
    /// Só com a aba nesta pasta (ou dentro dela); vazio = em todas.
    pub folder: String,
    /// Roda na aba ao clicar no item; vazio = o clique só atualiza.
    pub click_command: String,
    pub enabled: bool,
}

impl Default for StatusItem {
    fn default() -> Self {
        Self {
            id: String::new(),
            label: String::new(),
            icon: "terminal".into(),
            command: String::new(),
            interval_secs: 30,
            folder: String::new(),
            click_command: String::new(),
            enabled: true,
        }
    }
}

/// Até 10 itens de id válido e único, com comando de uma linha; o resto é aparado.
pub(super) fn sanitize_status_items(list: Vec<StatusItem>) -> Vec<StatusItem> {
    let one_line = |s: &str| {
        let s = s.trim();
        (s.chars().count() <= MAX_STATUS_COMMAND && !s.chars().any(char::is_control)).then(|| s.to_string())
    };
    let mut out: Vec<StatusItem> = Vec::new();
    for item in list {
        let Some(command) = one_line(&item.command).filter(|c| !c.is_empty()) else { continue };
        if !is_valid_theme_id(&item.id) || out.iter().any(|o| o.id == item.id) {
            continue;
        }
        let folder = item.folder.trim();
        out.push(StatusItem {
            label: item.label.trim().chars().filter(|c| !c.is_control()).take(30).collect(),
            icon: if STATUS_ICONS.contains(&item.icon.as_str()) { item.icon } else { "terminal".into() },
            command,
            interval_secs: item.interval_secs.clamp(STATUS_SECS_MIN, STATUS_SECS_MAX),
            folder: if folder.len() <= 1000 && !folder.contains('\0') { folder.to_string() } else { String::new() },
            click_command: one_line(&item.click_command).unwrap_or_default(),
            id: item.id,
            enabled: item.enabled,
        });
        if out.len() == MAX_STATUS_ITEMS {
            break;
        }
    }
    out
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn sanitizes_status_items() {
        let item = |id: &str, command: &str, secs: u32| StatusItem {
            id: id.into(),
            command: command.into(),
            interval_secs: secs,
            icon: "nope".into(),
            click_command: "a\nb".into(),
            ..Default::default()
        };
        let list = sanitize_status_items(vec![
            item("a", " kubectl config current-context ", 1),
            item("a", "repetido", 30),
            item("b", "duas\nlinhas", 30),
            item("Id ruim", "x", 30),
            item("c", "", 30),
            item("d", "x", 99_999),
        ]);
        assert_eq!(list.len(), 2);
        assert_eq!(list[0].command, "kubectl config current-context");
        assert_eq!((list[0].interval_secs, list[1].interval_secs), (STATUS_SECS_MIN, STATUS_SECS_MAX));
        assert_eq!(list[0].icon, "terminal");
        assert_eq!(list[0].click_command, "");
    }
}
