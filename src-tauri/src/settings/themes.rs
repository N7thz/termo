//! Esquemas de cores importados.

use serde::{Deserialize, Serialize};
use super::validate::{is_hex_color, is_valid_theme_id};

pub const MAX_CUSTOM_THEMES: usize = 50;

/// Esquema importado, no formato do Windows Terminal (o mesmo `TerminalScheme` do frontend).
#[derive(Clone, Debug, Serialize, Deserialize, PartialEq, Default)]
#[serde(rename_all = "camelCase", default)]
pub struct CustomTheme {
    /// `custom-...`, letras minúsculas, números e hífen.
    pub id: String,
    pub name: String,
    pub author: String,
    pub source: String,
    pub background: String,
    pub foreground: String,
    pub cursor: String,
    pub selection: Option<String>,
    pub black: String,
    pub red: String,
    pub green: String,
    pub yellow: String,
    pub blue: String,
    pub magenta: String,
    pub cyan: String,
    pub white: String,
    pub bright_black: String,
    pub bright_red: String,
    pub bright_green: String,
    pub bright_yellow: String,
    pub bright_blue: String,
    pub bright_magenta: String,
    pub bright_cyan: String,
    pub bright_white: String,
}

impl CustomTheme {
    fn colors_mut(&mut self) -> [&mut String; 19] {
        [
            &mut self.background,
            &mut self.foreground,
            &mut self.cursor,
            &mut self.black,
            &mut self.red,
            &mut self.green,
            &mut self.yellow,
            &mut self.blue,
            &mut self.magenta,
            &mut self.cyan,
            &mut self.white,
            &mut self.bright_black,
            &mut self.bright_red,
            &mut self.bright_green,
            &mut self.bright_yellow,
            &mut self.bright_blue,
            &mut self.bright_magenta,
            &mut self.bright_cyan,
            &mut self.bright_white,
        ]
    }
}

/// Até 50 temas com id `custom-...` único, nome de 1 a 60 caracteres e todas as cores `#rrggbb`.
pub(super) fn sanitize_custom_themes(list: Vec<CustomTheme>) -> Vec<CustomTheme> {
    let mut out: Vec<CustomTheme> = Vec::new();
    for mut t in list {
        t.name = t.name.trim().chars().take(60).collect();
        t.author = t.author.trim().chars().take(80).collect();
        t.source = t.source.trim().chars().take(80).collect();
        let mut colors_ok = true;
        for c in t.colors_mut() {
            *c = c.trim().to_ascii_lowercase();
            colors_ok &= is_hex_color(c);
        }
        t.selection = t.selection.map(|s| s.trim().to_ascii_lowercase()).filter(|s| is_hex_color(s));
        if !colors_ok
            || t.name.is_empty()
            || !t.id.starts_with("custom-")
            || !is_valid_theme_id(&t.id)
            || out.iter().any(|o| o.id == t.id)
        {
            continue;
        }
        out.push(t);
        if out.len() == MAX_CUSTOM_THEMES {
            break;
        }
    }
    out
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::settings::{Settings, SettingsPatch};

    #[test]
    fn custom_themes_keep_only_valid_schemes() {
        let good = CustomTheme {
            id: "custom-meu".into(),
            name: " Meu ".into(),
            background: "#101010".into(),
            foreground: "#E0E0E0".into(),
            cursor: "#ffffff".into(),
            selection: Some("nada".into()),
            ..Default::default()
        };
        let mut good = good;
        for c in good.colors_mut().into_iter().skip(3) {
            *c = "#123456".into();
        }
        let mut bad_color = good.clone();
        bad_color.id = "custom-ruim".into();
        bad_color.red = "red".into();
        let mut bad_id = good.clone();
        bad_id.id = "dracula".into();
        let dup = good.clone();
        let mut s = Settings::default();
        s.apply(SettingsPatch { custom_themes: Some(vec![good, bad_color, bad_id, dup]), ..Default::default() });
        assert_eq!(s.custom_themes.len(), 1);
        let t = &s.custom_themes[0];
        assert_eq!((t.name.as_str(), t.foreground.as_str(), t.selection.clone()), ("Meu", "#e0e0e0", None));
    }
}
