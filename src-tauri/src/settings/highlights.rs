//! Destaques na saída do terminal.

use serde::{Deserialize, Serialize};
use super::validate::is_hex_color;

pub const MAX_RULES: usize = 20;
pub const MAX_PATTERN: usize = 200;

#[derive(Clone, Debug, Serialize, Deserialize, PartialEq)]
#[serde(rename_all = "camelCase", default)]
pub struct HighlightSettings {
    /// Caminhos `arquivo:linha:coluna` clicáveis (abrem no VS Code).
    pub file_links: bool,
    /// Marca linhas de erro/aviso e conta nas abas em segundo plano.
    pub severity: bool,
    /// Hashes do git clicáveis (copiam).
    pub git_hashes: bool,
    /// `localhost:porta` e IPs clicáveis.
    pub network: bool,
    /// Níveis de log (INFO, WARN, DEBUG...).
    pub log_levels: bool,
    /// Linhas de diff (+/-).
    pub diffs: bool,
    /// Datas e horários.
    pub timestamps: bool,
    /// UUIDs.
    pub uuids: bool,
    /// Stack traces: linhas de bibliotecas e do runtime esmaecidas, as do projeto ficam em destaque.
    pub stack_traces: bool,
    /// Caminhos: a pasta esmaecida, o nome do arquivo em destaque.
    pub file_names: bool,
    /// Regras próprias: regex + cor.
    pub rules: Vec<HighlightRule>,
}

impl Default for HighlightSettings {
    fn default() -> Self {
        Self {
            file_links: true,
            severity: true,
            git_hashes: true,
            network: true,
            log_levels: true,
            diffs: true,
            timestamps: true,
            uuids: true,
            stack_traces: true,
            file_names: true,
            rules: vec![HighlightRule {
                pattern: r"\b(TODO|FIXME|HACK)\b".into(),
                color: "#e0af68".into(),
                ..Default::default()
            }],
        }
    }
}

#[derive(Clone, Debug, Serialize, Deserialize, PartialEq, Default)]
pub struct HighlightRule {
    pub pattern: String,
    pub color: String,
    /// Gatilho: a linha que casa vira aviso (central e, com a janela sem foco, Windows).
    #[serde(default)]
    pub notify: bool,
    /// Gatilho: a linha que casa marca a aba escondida até ela ser aberta.
    #[serde(default)]
    pub mark: bool,
}

impl HighlightSettings {
    /// Mantém só regras com padrão não vazio (até 200 caracteres) e cor `#rrggbb`, no máximo 20.
    pub(super) fn sanitized(mut self) -> Self {
        self.rules = self
            .rules
            .into_iter()
            .map(|r| HighlightRule {
                pattern: r.pattern.trim().to_string(),
                color: r.color.trim().to_ascii_lowercase(),
                notify: r.notify,
                mark: r.mark,
            })
            .filter(|r| {
                !r.pattern.is_empty() && r.pattern.len() <= MAX_PATTERN && is_hex_color(&r.color)
            })
            .take(MAX_RULES)
            .collect();
        self
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::settings::{Settings, SettingsPatch};

    #[test]
    fn sanitizes_highlight_rules() {
        let mut s = Settings::default();
        let mut rules = vec![
            HighlightRule {
                pattern: " ok ".into(),
                color: "#AABBCC".into(),
                ..Default::default()
            },
            HighlightRule {
                pattern: "".into(),
                color: "#aabbcc".into(),
                ..Default::default()
            },
            HighlightRule {
                pattern: "x".into(),
                color: "red".into(),
                ..Default::default()
            },
            HighlightRule {
                pattern: "y".repeat(MAX_PATTERN + 1),
                color: "#aabbcc".into(),
                ..Default::default()
            },
        ];
        rules.extend((0..30).map(|i| HighlightRule {
            pattern: format!("r{i}"),
            color: "#000000".into(),
            ..Default::default()
        }));
        s.apply(SettingsPatch {
            highlights: Some(HighlightSettings {
                rules,
                severity: false,
                ..Default::default()
            }),
            ..Default::default()
        });
        assert!(!s.highlights.severity);
        assert_eq!(s.highlights.rules.len(), MAX_RULES);
        assert_eq!(
            s.highlights.rules[0],
            HighlightRule {
                pattern: "ok".into(),
                color: "#aabbcc".into(),
                ..Default::default()
            }
        );
    }

    #[test]
    fn rule_triggers_survive_and_old_rules_have_none() {
        let mut s = Settings::default();
        let rule = HighlightRule { pattern: "ready".into(), color: "#00ff00".into(), notify: true, mark: true };
        s.apply(SettingsPatch {
            highlights: Some(HighlightSettings { rules: vec![rule.clone()], ..Default::default() }),
            ..Default::default()
        });
        assert_eq!(s.highlights.rules, vec![rule]);
        let old: HighlightRule = serde_json::from_str(r##"{"pattern":"x","color":"#000000"}"##).unwrap();
        assert!(!old.notify && !old.mark);
    }

    #[test]
    fn old_settings_file_gets_default_highlights() {
        let s: Settings = serde_json::from_str(r#"{"theme":"dracula"}"#).unwrap();
        assert_eq!(s.highlights, HighlightSettings::default());
    }

    #[test]
    fn old_highlights_get_new_toggles_and_session_defaults() {
        let s: Settings =
            serde_json::from_str(r#"{"highlights":{"fileLinks":false,"rules":[]}}"#).unwrap();
        assert!(!s.highlights.file_links);
        assert!(s.highlights.log_levels && s.highlights.diffs);
        assert!(s.highlights.timestamps && s.highlights.uuids);
        assert!(s.restore_session);
        assert!(!s.input_editor);
    }
}
