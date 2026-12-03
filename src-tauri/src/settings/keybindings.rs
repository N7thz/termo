//! Atalhos trocados pela pessoa.

use std::collections::BTreeMap;
use super::validate::{is_valid_hotkey, is_valid_theme_id};

pub const MAX_KEYBINDINGS: usize = 100;

/// Ações com id válido (letras minúsculas, números e hífen) e combinações no formato do atalho global.
pub(super) fn sanitize_keybindings(map: BTreeMap<String, String>) -> BTreeMap<String, String> {
    map.into_iter()
        .map(|(k, v)| (k, v.trim().to_string()))
        .filter(|(k, v)| is_valid_theme_id(k) && is_valid_hotkey(v))
        .take(MAX_KEYBINDINGS)
        .collect()
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::settings::{Settings, SettingsPatch};

    #[test]
    fn keybindings_keep_only_valid_entries() {
        let mut s = Settings::default();
        let map: BTreeMap<String, String> = [
            ("new-shell", "Ctrl+Alt+T"),
            ("palette", ""),
            ("Bad Id", "Ctrl+X"),
            ("themes", "Ctrl+<script>"),
            ("font-up", " Ctrl+Equal "),
        ]
        .into_iter()
        .map(|(k, v)| (k.to_string(), v.to_string()))
        .collect();
        s.apply(SettingsPatch { keybindings: Some(map), ..Default::default() });
        let got: Vec<(&str, &str)> = s.keybindings.iter().map(|(k, v)| (k.as_str(), v.as_str())).collect();
        assert_eq!(got, vec![("font-up", "Ctrl+Equal"), ("new-shell", "Ctrl+Alt+T"), ("palette", "")]);
    }
}
