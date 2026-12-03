//! Imagem de fundo e brilho da moldura.

use serde::{Deserialize, Serialize};

#[derive(Clone, Debug, Serialize, Deserialize, PartialEq)]
#[serde(rename_all = "camelCase", default)]
pub struct BackgroundSettings {
    pub enabled: bool,
    /// Caminhos absolutos das imagens (até `MAX_BACKGROUNDS`).
    pub images: Vec<String>,
    /// `terminal` (atrás do texto do terminal) ou `window` (sobre a janela inteira, sem pegar cliques).
    pub target: String,
    /// Opacidade da imagem, em %: `BG_OPACITY_MIN` a 100.
    pub opacity: u8,
    /// Desfoque em px: 0 a `BG_BLUR_MAX`.
    pub blur: u8,
    /// `cover`, `contain`, `center` (tamanho original) ou `tile` (repetida).
    pub fit: String,
    /// Troca a imagem a cada N segundos; 0 = não troca. Fora do 0: `BG_CHANGE_MIN` a `BG_CHANGE_MAX`.
    pub change_secs: u32,
    /// Ordem aleatória no slideshow.
    pub shuffle: bool,
    /// Brilho suave nas bordas da janela (na moldura, em volta do terminal), nas cores do tema.
    pub glow: bool,
    /// Intensidade do brilho, em %: `GLOW_MIN` a 100.
    pub glow_strength: u8,
}

impl Default for BackgroundSettings {
    fn default() -> Self {
        Self {
            enabled: false,
            images: Vec::new(),
            target: "terminal".into(),
            opacity: 20,
            blur: 0,
            fit: "cover".into(),
            change_secs: 0,
            shuffle: false,
            glow: true,
            glow_strength: 50,
        }
    }
}

pub const MAX_BACKGROUNDS: usize = 50;
pub const BG_OPACITY_MIN: u8 = 5;
pub const GLOW_MIN: u8 = 10;
pub const BG_BLUR_MAX: u8 = 40;
pub const BG_CHANGE_MIN: u32 = 5;
pub const BG_CHANGE_MAX: u32 = 86_400;
const BG_TARGETS: &[&str] = &["terminal", "window"];
const BG_FITS: &[&str] = &["cover", "contain", "center", "tile"];

/// Limita cada campo à faixa aceita; arquivo editado à mão ou patch fora da faixa volta ao válido.
pub(super) fn sanitize_background(mut b: BackgroundSettings) -> BackgroundSettings {
    let mut images: Vec<String> = Vec::new();
    for raw in b.images {
        let p = raw.trim().to_string();
        if p.is_empty() || p.len() > 1024 || p.contains('\0') || images.contains(&p) {
            continue;
        }
        images.push(p);
        if images.len() >= MAX_BACKGROUNDS {
            break;
        }
    }
    b.images = images;
    if !BG_TARGETS.contains(&b.target.as_str()) {
        b.target = "terminal".into();
    }
    if !BG_FITS.contains(&b.fit.as_str()) {
        b.fit = "cover".into();
    }
    b.opacity = b.opacity.clamp(BG_OPACITY_MIN, 100);
    b.glow_strength = b.glow_strength.clamp(GLOW_MIN, 100);
    b.blur = b.blur.min(BG_BLUR_MAX);
    if b.change_secs != 0 {
        b.change_secs = b.change_secs.clamp(BG_CHANGE_MIN, BG_CHANGE_MAX);
    }
    b
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::settings::{Settings, SettingsPatch};

    #[test]
    fn sanitizes_background() {
        let mut s = Settings::default();
        s.apply(SettingsPatch {
            background: Some(BackgroundSettings {
                enabled: true,
                images: vec![" C:/a.png ".into(), "C:/a.png".into(), "".into(), "D:/b.jpg".into()],
                target: "sidebar".into(),
                opacity: 0,
                blur: 200,
                fit: "stretch".into(),
                change_secs: 1,
                shuffle: true,
                glow: true,
                glow_strength: 0,
            }),
            ..Default::default()
        });
        let b = &s.background;
        assert_eq!(b.images, vec!["C:/a.png".to_string(), "D:/b.jpg".to_string()]);
        assert_eq!((b.target.as_str(), b.fit.as_str()), ("terminal", "cover"));
        assert_eq!((b.opacity, b.blur, b.change_secs), (BG_OPACITY_MIN, BG_BLUR_MAX, BG_CHANGE_MIN));
        assert_eq!(b.glow_strength, GLOW_MIN);
        // Arquivo antigo, sem o campo: desligado.
        let old: Settings = serde_json::from_str("{}").unwrap();
        assert_eq!(old.background, BackgroundSettings::default());
    }
}
