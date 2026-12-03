//! Perfis: abas, cor de moldura, pasta inicial e pastas fixadas.

use serde::{Deserialize, Serialize};
use super::validate::{is_hex_color, is_valid_theme_id};

pub const MAX_PROFILES: usize = 9;
pub const MAX_PINNED: usize = 12;

#[derive(Clone, Debug, Serialize, Deserialize, PartialEq)]
#[serde(rename_all = "camelCase", default)]
pub struct Profile {
    /// Letras minúsculas, números e hífen, até 40 caracteres; único na lista.
    pub id: String,
    pub name: String,
    /// Tom do tema (`green`, `accent`...) que tinge a moldura; a cor real vem do tema ativo.
    pub color: String,
    /// Pasta inicial das abas deste perfil. Vazio = a pasta inicial geral.
    pub cwd: String,
    /// Pastas fixadas na lateral.
    pub pinned: Vec<String>,
    /// Agente de `.claude/agents` com que as abas do Claude Code deste perfil abrem (`claude --agent`).
    /// Vazio = o Claude Code comum.
    pub agent: String,
}

impl Default for Profile {
    fn default() -> Self {
        Self {
            id: String::new(),
            name: String::new(),
            color: "accent".into(),
            cwd: String::new(),
            pinned: Vec::new(),
            agent: String::new(),
        }
    }
}

pub(super) fn default_profiles() -> Vec<Profile> {
    vec![
        Profile {
            id: "trabalho".into(),
            name: "Trabalho".into(),
            color: "green".into(),
            ..Default::default()
        },
        Profile {
            id: "pessoal".into(),
            name: "Pessoal".into(),
            color: "yellow".into(),
            ..Default::default()
        },
    ]
}

/// Tons do tema aceitos como cor de perfil (mesma lista de PROFILE_COLORS no front).
pub const PROFILE_TONES: [&str; 8] = [
    "green", "yellow", "accent", "magenta", "cyan", "red", "blue", "claude",
];

/// Até 9 perfis válidos e de id único; nome com 1 a 30 caracteres; lista vazia volta aos padrões.
pub(super) fn sanitize_profiles(list: Vec<Profile>) -> Vec<Profile> {
    let mut out: Vec<Profile> = Vec::new();
    for p in list {
        let name = p.name.trim().to_string();
        // Cor fixa (`#rrggbb`, de uma versão anterior) vira tom do tema, para seguir o tema escolhido.
        let color = match p.color.trim().to_ascii_lowercase() {
            c if c == "#4fb38a" => "green".to_string(),
            c if c == "#d39a5c" => "yellow".to_string(),
            c if is_hex_color(&c) => "accent".to_string(),
            c => c,
        };
        if !is_valid_theme_id(&p.id)
            || out.iter().any(|o| o.id == p.id)
            || name.is_empty()
            || name.chars().count() > 30
            || !PROFILE_TONES.contains(&color.as_str())
        {
            continue;
        }
        let cwd = p.cwd.trim();
        let pinned = p
            .pinned
            .into_iter()
            .map(|d| d.trim().to_string())
            .filter(|d| !d.is_empty() && d.len() <= 1000)
            .take(MAX_PINNED)
            .collect();
        // Nome que não passaria no `--agent` vira o Claude Code comum.
        let agent = p.agent.trim();
        let agent = if crate::agents::valid_name(agent) { agent.to_string() } else { String::new() };
        out.push(Profile {
            id: p.id,
            name,
            color,
            cwd: if cwd.len() <= 1000 {
                cwd.to_string()
            } else {
                String::new()
            },
            pinned,
            agent,
        });
        if out.len() == MAX_PROFILES {
            break;
        }
    }
    if out.is_empty() {
        default_profiles()
    } else {
        out
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::settings::{Settings, SettingsPatch};

    #[test]
    fn sanitizes_profiles() {
        let mut s = Settings::default();
        let ok = Profile {
            id: "a".into(),
            name: " A ".into(),
            color: "#AABBCC".into(),
            ..Default::default()
        };
        // A cor fixa antiga vira o acento do tema.
        let mut list = vec![
            ok.clone(),
            Profile {
                id: "a".into(),
                name: "dup".into(),
                ..ok.clone()
            },
            Profile {
                id: "B C".into(),
                name: "x".into(),
                ..ok.clone()
            },
            Profile {
                id: "c".into(),
                name: "".into(),
                ..ok.clone()
            },
            Profile {
                id: "d".into(),
                name: "d".into(),
                color: "rosa".into(),
                ..Default::default()
            },
            Profile {
                id: "t".into(),
                name: "t".into(),
                color: "Cyan".into(),
                ..Default::default()
            },
            Profile {
                id: "e".into(),
                name: "e".into(),
                pinned: vec!["".into(), " D:/x ".into()],
                agent: " revisor ".into(),
                ..ok.clone()
            },
            Profile {
                id: "f".into(),
                name: "f".into(),
                agent: "nome com espaço".into(),
                ..ok.clone()
            },
        ];
        list.extend((0..20).map(|i| Profile {
            id: format!("p{i}"),
            name: format!("p{i}"),
            ..ok.clone()
        }));
        s.apply(SettingsPatch {
            profiles: Some(list),
            ..Default::default()
        });
        assert_eq!(s.profiles.len(), MAX_PROFILES);
        assert_eq!(
            (s.profiles[0].name.as_str(), s.profiles[0].color.as_str()),
            ("A", "accent")
        );
        assert_eq!(
            (s.profiles[1].id.as_str(), s.profiles[1].color.as_str()),
            ("t", "cyan")
        );
        assert_eq!(s.profiles[2].id, "e");
        assert_eq!(s.profiles[2].pinned, vec!["D:/x".to_string()]);
        assert_eq!(s.profiles[2].agent, "revisor");
        assert_eq!((s.profiles[3].id.as_str(), s.profiles[3].agent.as_str()), ("f", ""));
        s.apply(SettingsPatch {
            profiles: Some(vec![]),
            ..Default::default()
        });
        assert_eq!(s.profiles, default_profiles());
    }
}
