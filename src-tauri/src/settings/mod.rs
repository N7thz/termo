//! Configurações em `<app config>/settings.json`, com validação e gravação atômica.

mod background;
mod highlights;
mod keybindings;
mod layouts;
mod notifications;
mod profiles;
mod status_items;
mod themes;
mod tray;
mod usage;
mod validate;
mod window_parts;
mod workflows;

pub use background::BackgroundSettings;
pub use highlights::HighlightSettings;
pub use layouts::SavedLayout;
pub use notifications::NotificationSettings;
pub use profiles::Profile;
pub use status_items::StatusItem;
pub use themes::CustomTheme;
pub use tray::TraySettings;
pub use usage::UsageSettings;
pub use validate::{is_valid_hotkey, is_valid_shell};
pub use window_parts::LayoutSettings;
pub use workflows::Workflow;

use background::sanitize_background;
use keybindings::sanitize_keybindings;
use layouts::sanitize_layouts;
use notifications::{COMMAND_SECS_MAX, COMMAND_SECS_MIN};
use profiles::{default_profiles, sanitize_profiles};
use status_items::sanitize_status_items;
use themes::sanitize_custom_themes;
use validate::{is_valid_link_app, is_valid_theme_id};
use workflows::sanitize_workflows;

use std::collections::BTreeMap;
use std::fs;
use std::path::{Path, PathBuf};
use std::sync::Mutex;

use serde::{Deserialize, Serialize};

pub const FONT_MIN: u16 = 9;
pub const FONT_MAX: u16 = 32;

#[derive(Clone, Debug, Serialize, Deserialize, PartialEq)]
#[serde(rename_all = "camelCase", default)]
pub struct Settings {
    /// Abre a primeira aba já rodando o Claude Code.
    pub start_with_claude: bool,
    pub font_family: String,
    pub font_size: u16,
    /// Pasta inicial das abas novas. Vazio = pasta do usuário.
    pub default_cwd: String,
    /// Sugestões do PSReadLine (histórico) numa lista abaixo do cursor. Vale para abas novas.
    pub shell_predictions: bool,
    /// Id do tema (`system`, `termo-dark`, `dracula`...). O frontend cai no padrão se não conhecer.
    pub theme: String,
    /// Destaques na saída do terminal.
    pub highlights: HighlightSettings,
    /// Partes da janela: abas na lateral, barra de status e diff do git no topo.
    pub layout: LayoutSettings,
    /// Perfis (como no Dia): cada um com as suas abas, cor de moldura, pasta inicial e pastas fixadas.
    pub profiles: Vec<Profile>,
    /// Onde os links abrem (veja `is_valid_link_app`). Ocupou o lugar do antigo `linkTarget`, que não sabia perguntar.
    pub link_app: String,
    /// Tamanho da interface: `small`, `medium` ou `large` (zoom do webview).
    pub interface_size: String,
    /// Reabre as abas, grupos e divisões de cada perfil ao abrir o app.
    pub restore_session: bool,
    /// Editor de entrada no estilo do Warp, com o comando colorido enquanto se digita.
    pub input_editor: bool,
    /// Avisos do Windows: Claude esperando você e comandos longos que terminam com a janela sem foco.
    pub notifications: NotificationSettings,
    /// Comandos salvos com parâmetros `{{nome}}`, chamados pela paleta.
    pub workflows: Vec<Workflow>,
    /// Atalho global que mostra e esconde o Termo (`Alt+F12`, `Ctrl+Shift+Space`...). Vazio = desligado.
    pub global_hotkey: String,
    /// Procura atualização nas releases do GitHub ao abrir.
    pub auto_update: bool,
    /// Reabre as abas com o fim da saída que elas tinham (só com `restore_session`).
    pub restore_output: bool,
    /// Shell das abas novas: `auto` (pwsh, senão Windows PowerShell), `pwsh`, `powershell`, `cmd`,
    /// `wsl` (distribuição padrão) ou `wsl:<distro>`.
    pub default_shell: String,
    /// Ctrl+R abre a busca no histórico do Termo; desligado, o Ctrl+R vai para o shell (busca do PSReadLine).
    pub history_search: bool,
    /// Ícone na bandeja do Windows (área de notificação) e o que fechar/minimizar fazem.
    pub tray: TraySettings,
    /// Imagem de fundo (uma ou várias, em slideshow) atrás do terminal ou sobre a janela inteira.
    pub background: BackgroundSettings,
    /// Layouts salvos: conjuntos de abas, grupos e divisões, abertos com um clique.
    pub layouts: Vec<SavedLayout>,
    /// Na tela dividida, o painel sem o foco fica mais apagado.
    pub dim_inactive_pane: bool,
    /// Contraste mínimo entre texto e fundo no terminal (`minimumContrastRatio` do xterm):
    /// 1 = desligado; 3, 4.5 (WCAG AA) ou 7 (AAA) clareiam ou escurecem o texto até chegar lá.
    pub minimum_contrast: f64,
    /// Programas podem copiar para a área de transferência pelo OSC 52 (tmux, nvim, ssh). Ler nunca.
    pub osc_clipboard: bool,
    /// Programas podem mandar avisos pelo OSC 9 / OSC 777 (`printf '\e]9;pronto\a'`).
    pub osc_notifications: bool,
    /// Atalhos trocados pela pessoa: ação do app (`new-shell`, `palette`...) → combinação (`Ctrl+Alt+T`).
    /// Vazio desliga o atalho; a ação que não está aqui usa o padrão.
    pub keybindings: BTreeMap<String, String>,
    /// Cabeçalho fixo do comando: quando a saída passa da tela, o comando fica preso no topo.
    pub sticky_command: bool,
    /// Saída de comando em JSON abre sozinha na árvore do visualizador de dados.
    pub auto_open_json: bool,
    /// Blocos de comandos anteriores esmaecidos: só o último fica em contraste total (o mouse em cima devolve).
    pub dim_old_blocks: bool,
    /// Esquemas de cores importados de outros terminais (a interface é gerada a partir deles).
    pub custom_themes: Vec<CustomTheme>,
    /// Itens próprios da barra de status: um comando que roda de tempos em tempos (status_items.rs).
    pub status_items: Vec<StatusItem>,
    /// Modo batata: o mínimo de memória. WebView2 sempre no modo de pouca memória e, nas abas novas,
    /// histórico curto, sem WebGL, sem imagens no terminal e sem ligaduras.
    pub potato_mode: bool,
    /// Bateria do uso do Claude na barra de título.
    pub usage: UsageSettings,
    /// O assistente de primeiro acesso já foi visto (concluído ou pulado). Sem `settings.json` vale `false`
    /// e o assistente abre; um arquivo antigo sem o campo vale `true`, para quem já usa o Termo não ver.
    #[serde(default = "yes")]
    pub setup_done: bool,
}

pub const CONTRAST_LEVELS: &[f64] = &[1.0, 3.0, 4.5, 7.0];

const INTERFACE_SIZES: [&str; 3] = ["small", "medium", "large"];

fn yes() -> bool {
    true
}

impl Default for Settings {
    fn default() -> Self {
        Self {
            start_with_claude: false,
            font_family: "'JetBrains Mono', 'Cascadia Code', 'Fira Code', Consolas, monospace"
                .into(),
            font_size: 14,
            default_cwd: String::new(),
            shell_predictions: true,
            theme: "system".into(),
            highlights: HighlightSettings::default(),
            layout: LayoutSettings::default(),
            profiles: default_profiles(),
            link_app: "ask".into(),
            interface_size: "medium".into(),
            restore_session: true,
            input_editor: true,
            notifications: NotificationSettings::default(),
            workflows: Vec::new(),
            global_hotkey: String::new(),
            auto_update: true,
            restore_output: true,
            default_shell: "auto".into(),
            history_search: true,
            tray: TraySettings::default(),
            background: BackgroundSettings::default(),
            layouts: Vec::new(),
            dim_inactive_pane: true,
            minimum_contrast: 1.0,
            osc_clipboard: true,
            osc_notifications: true,
            keybindings: BTreeMap::new(),
            sticky_command: true,
            auto_open_json: true,
            dim_old_blocks: true,
            custom_themes: Vec::new(),
            status_items: Vec::new(),
            potato_mode: false,
            usage: UsageSettings::default(),
            setup_done: false,
        }
    }
}

#[derive(Debug, Default, Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct SettingsPatch {
    pub start_with_claude: Option<bool>,
    pub font_family: Option<String>,
    pub font_size: Option<u16>,
    pub default_cwd: Option<String>,
    pub shell_predictions: Option<bool>,
    pub theme: Option<String>,
    /// Substitui todos os destaques de uma vez (já validados no apply).
    pub highlights: Option<HighlightSettings>,
    pub layout: Option<LayoutSettings>,
    /// Substitui a lista inteira de perfis (validada no apply).
    pub profiles: Option<Vec<Profile>>,
    pub link_app: Option<String>,
    pub interface_size: Option<String>,
    pub restore_session: Option<bool>,
    pub input_editor: Option<bool>,
    pub notifications: Option<NotificationSettings>,
    pub usage: Option<UsageSettings>,
    /// Substitui a lista inteira de workflows (validada no apply).
    pub workflows: Option<Vec<Workflow>>,
    pub global_hotkey: Option<String>,
    pub auto_update: Option<bool>,
    pub restore_output: Option<bool>,
    pub default_shell: Option<String>,
    pub history_search: Option<bool>,
    pub tray: Option<TraySettings>,
    /// Substitui a configuração inteira do fundo (validada no apply).
    pub background: Option<BackgroundSettings>,
    /// Substitui a lista inteira de layouts (validada no apply).
    pub layouts: Option<Vec<SavedLayout>>,
    pub dim_inactive_pane: Option<bool>,
    pub minimum_contrast: Option<f64>,
    pub osc_clipboard: Option<bool>,
    pub osc_notifications: Option<bool>,
    /// Substitui todos os atalhos trocados de uma vez (validados no apply).
    pub keybindings: Option<BTreeMap<String, String>>,
    pub sticky_command: Option<bool>,
    pub auto_open_json: Option<bool>,
    pub dim_old_blocks: Option<bool>,
    pub potato_mode: Option<bool>,
    pub setup_done: Option<bool>,
    /// Substitui a lista inteira de temas importados (validada no apply).
    pub custom_themes: Option<Vec<CustomTheme>>,
    /// Substitui a lista inteira de itens da barra de status (validada no apply).
    pub status_items: Option<Vec<StatusItem>>,
}

fn is_contrast_level(v: f64) -> bool {
    CONTRAST_LEVELS.iter().any(|l| (l - v).abs() < 1e-9)
}

impl Settings {
    /// Aplica o patch já validado: fonte limitada, textos aparados.
    pub fn apply(&mut self, patch: SettingsPatch) {
        if let Some(v) = patch.start_with_claude {
            self.start_with_claude = v;
        }
        if let Some(v) = patch.font_family {
            let v = v.trim();
            if !v.is_empty() && v.len() <= 300 {
                self.font_family = v.to_string();
            }
        }
        if let Some(v) = patch.font_size {
            self.font_size = v.clamp(FONT_MIN, FONT_MAX);
        }
        if let Some(v) = patch.default_cwd {
            self.default_cwd = v.trim().to_string();
        }
        if let Some(v) = patch.shell_predictions {
            self.shell_predictions = v;
        }
        if let Some(v) = patch.theme {
            if is_valid_theme_id(&v) {
                self.theme = v;
            }
        }
        if let Some(v) = patch.highlights {
            self.highlights = v.sanitized();
        }
        if let Some(v) = patch.layout {
            self.layout = v;
        }
        if let Some(v) = patch.profiles {
            self.profiles = sanitize_profiles(v);
        }
        if let Some(v) = patch.interface_size {
            if INTERFACE_SIZES.contains(&v.as_str()) {
                self.interface_size = v;
            }
        }
        if let Some(v) = patch.link_app {
            if is_valid_link_app(&v) {
                self.link_app = v;
            }
        }
        if let Some(v) = patch.restore_session {
            self.restore_session = v;
        }
        if let Some(v) = patch.input_editor {
            self.input_editor = v;
        }
        if let Some(mut v) = patch.notifications {
            v.command_secs = v.command_secs.clamp(COMMAND_SECS_MIN, COMMAND_SECS_MAX);
            self.notifications = v;
        }
        if let Some(v) = patch.usage {
            self.usage = v.sanitized();
        }
        if let Some(v) = patch.workflows {
            self.workflows = sanitize_workflows(v);
        }
        if let Some(v) = patch.global_hotkey {
            let v = v.trim();
            if is_valid_hotkey(v) {
                self.global_hotkey = v.to_string();
            }
        }
        if let Some(v) = patch.auto_update {
            self.auto_update = v;
        }
        if let Some(v) = patch.restore_output {
            self.restore_output = v;
        }
        if let Some(v) = patch.history_search {
            self.history_search = v;
        }
        if let Some(v) = patch.tray {
            self.tray = v;
        }
        if let Some(v) = patch.background {
            self.background = sanitize_background(v);
        }
        if let Some(v) = patch.layouts {
            self.layouts = sanitize_layouts(v);
        }
        if let Some(v) = patch.default_shell {
            if is_valid_shell(v.trim()) {
                self.default_shell = v.trim().to_string();
            }
        }
        if let Some(v) = patch.potato_mode {
            self.potato_mode = v;
        }
        if let Some(v) = patch.dim_inactive_pane {
            self.dim_inactive_pane = v;
        }
        if let Some(v) = patch.minimum_contrast {
            if is_contrast_level(v) {
                self.minimum_contrast = v;
            }
        }
        if let Some(v) = patch.osc_clipboard {
            self.osc_clipboard = v;
        }
        if let Some(v) = patch.custom_themes {
            self.custom_themes = sanitize_custom_themes(v);
        }
        if let Some(v) = patch.status_items {
            self.status_items = sanitize_status_items(v);
        }
        if let Some(v) = patch.sticky_command {
            self.sticky_command = v;
        }
        if let Some(v) = patch.auto_open_json {
            self.auto_open_json = v;
        }
        if let Some(v) = patch.dim_old_blocks {
            self.dim_old_blocks = v;
        }
        if let Some(v) = patch.setup_done {
            self.setup_done = v;
        }
        if let Some(v) = patch.keybindings {
            self.keybindings = sanitize_keybindings(v);
        }
        if let Some(v) = patch.osc_notifications {
            self.osc_notifications = v;
        }
    }
}

pub struct SettingsStore {
    path: PathBuf,
    current: Mutex<Settings>,
    /// O `settings.json` não pôde ser lido nesta abertura; entregue uma vez à interface (o aviso no sino).
    reset: Mutex<Option<SettingsReset>>,
}

/// `settings.json` ilegível ao abrir: o que foi salvo e onde ficou a cópia do arquivo original.
#[derive(Clone, Debug, Serialize, PartialEq)]
#[serde(rename_all = "camelCase")]
pub struct SettingsReset {
    /// Cópia do arquivo como estava (`settings.json.bad-<segundos>`); `None` se a cópia falhou.
    pub backup: Option<String>,
    /// Pasta das configurações (para abrir no Explorer).
    pub folder: String,
    /// Algum campo do arquivo foi aproveitado (senão, tudo voltou ao padrão).
    pub salvaged: bool,
}

impl SettingsStore {
    pub fn load(dir: &Path) -> Self {
        let path = dir.join("settings.json");
        let mut reset = None;
        let current = fs::read_to_string(&path)
            .ok()
            .and_then(|text| {
                let (parsed, bad) = parse_or_salvage(&path, &text);
                if let Some(backup) = bad {
                    reset = Some(SettingsReset {
                        backup: backup.map(|b| b.display().to_string()),
                        folder: dir.display().to_string(),
                        salvaged: parsed.is_some(),
                    });
                }
                // O arquivo existia: quem já usa o Termo não vê o primeiro acesso, nem com tudo perdido.
                parsed.or_else(|| Some(Settings { setup_done: true, ..Settings::default() }))
            })
            .map(|mut s| {
                // Arquivo editado à mão pode trazer valores fora da faixa.
                s.font_size = s.font_size.clamp(FONT_MIN, FONT_MAX);
                s.profiles = sanitize_profiles(std::mem::take(&mut s.profiles));
                if !is_valid_link_app(&s.link_app) {
                    s.link_app = "ask".into();
                }
                if !INTERFACE_SIZES.contains(&s.interface_size.as_str()) {
                    s.interface_size = "medium".into();
                }
                s.notifications.command_secs =
                    s.notifications.command_secs.clamp(COMMAND_SECS_MIN, COMMAND_SECS_MAX);
                s.workflows = sanitize_workflows(std::mem::take(&mut s.workflows));
                s.usage = std::mem::take(&mut s.usage).sanitized();
                if !is_valid_hotkey(&s.global_hotkey) {
                    s.global_hotkey.clear();
                }
                if !is_valid_shell(&s.default_shell) {
                    s.default_shell = "auto".into();
                }
                s.background = sanitize_background(std::mem::take(&mut s.background));
                s.layouts = sanitize_layouts(std::mem::take(&mut s.layouts));
                s.keybindings = sanitize_keybindings(std::mem::take(&mut s.keybindings));
                s.custom_themes = sanitize_custom_themes(std::mem::take(&mut s.custom_themes));
                if !is_contrast_level(s.minimum_contrast) {
                    s.minimum_contrast = 1.0;
                }
                s
            })
            .unwrap_or_default();
        Self {
            path,
            current: Mutex::new(current),
            reset: Mutex::new(reset),
        }
    }

    /// O aviso de configurações perdidas, uma vez por abertura (a segunda chamada devolve `None`).
    pub fn take_reset(&self) -> Option<SettingsReset> {
        self.reset.lock().unwrap().take()
    }

    pub fn get(&self) -> Settings {
        self.current.lock().unwrap().clone()
    }

    pub fn update(&self, patch: SettingsPatch) -> Result<Settings, String> {
        let mut cur = self.current.lock().unwrap();
        let mut next = cur.clone();
        next.apply(patch);
        if next != *cur {
            write_atomic(
                &self.path,
                &serde_json::to_string_pretty(&next).map_err(|e| e.to_string())?,
            )
            .map_err(|e| format!("não foi possível salvar as configurações: {e}"))?;
            *cur = next;
        }
        Ok(cur.clone())
    }
}

/// Lê o `settings.json`. Se um campo não fecha com o tipo esperado (arquivo editado à mão, versão mais nova
/// do Termo, tipo que mudou), não troca tudo pelos padrões: guarda uma cópia do arquivo
/// (`settings.json.bad-<segundos>`) e aproveita cada campo que ainda vale, campo a campo. Sem isso, o
/// primeiro salvamento gravaria os padrões por cima e levaria perfis, workflows, layouts e temas.
///
/// Devolve as configurações (ou `None` se nada pôde ser aproveitado) e, se o arquivo estava inválido,
/// `Some(cópia)`: o caminho da cópia, ou `None` dentro dele se a cópia falhou.
#[allow(clippy::option_option)]
fn parse_or_salvage(path: &Path, text: &str) -> (Option<Settings>, Option<Option<PathBuf>>) {
    let err = match serde_json::from_str::<Settings>(text) {
        Ok(s) => return (Some(s), None),
        Err(e) => e,
    };
    let backup = path.with_extension(format!("json.bad-{}", unix_secs()));
    let saved = fs::copy(path, &backup).is_ok();
    log::warn!(
        "settings.json inválido ({err}); {} e os campos válidos foram aproveitados",
        if saved { format!("cópia em {}", backup.display()) } else { "a cópia falhou".into() }
    );
    (salvage(text), Some(saved.then_some(backup)))
}

/// Campo a campo: começa dos padrões e põe cada campo do arquivo que, sozinho, ainda deixa o todo válido.
fn salvage(text: &str) -> Option<Settings> {
    let serde_json::Value::Object(file) = serde_json::from_str::<serde_json::Value>(text).ok()? else {
        return None;
    };
    let mut merged = serde_json::to_value(Settings::default()).ok()?;
    // Arquivo existente sem o campo = quem já usa o Termo (como no caminho normal, `default = "yes"`).
    if let serde_json::Value::Object(obj) = &mut merged {
        obj.insert("setupDone".into(), serde_json::Value::Bool(true));
    }
    for (key, value) in file {
        let serde_json::Value::Object(obj) = &mut merged else { return None };
        let previous = obj.insert(key.clone(), value);
        if serde_json::from_value::<Settings>(merged.clone()).is_err() {
            let serde_json::Value::Object(obj) = &mut merged else { return None };
            match previous {
                Some(p) => obj.insert(key, p),
                None => obj.remove(&key),
            };
        }
    }
    serde_json::from_value(merged).ok()
}

fn unix_secs() -> u64 {
    std::time::SystemTime::now().duration_since(std::time::UNIX_EPOCH).map(|d| d.as_secs()).unwrap_or(0)
}

/// Grava num `.tmp` e renomeia: uma queda no meio não corrompe o arquivo.
fn write_atomic(path: &Path, contents: &str) -> std::io::Result<()> {
    if let Some(dir) = path.parent() {
        fs::create_dir_all(dir)?;
    }
    let tmp = path.with_extension("json.tmp");
    fs::write(&tmp, contents)?;
    fs::rename(&tmp, path)
}

#[cfg(test)]
mod tests {
    use super::highlights::{MAX_PATTERN, MAX_RULES};
    use super::profiles::{MAX_PINNED, MAX_PROFILES};
    use super::*;

    #[test]
    fn clamps_font_size() {
        let mut s = Settings::default();
        s.apply(SettingsPatch {
            font_size: Some(1),
            ..Default::default()
        });
        assert_eq!(s.font_size, FONT_MIN);
        s.apply(SettingsPatch {
            font_size: Some(500),
            ..Default::default()
        });
        assert_eq!(s.font_size, FONT_MAX);
    }

    #[test]
    fn validates_new_settings() {
        let mut s = Settings::default();
        s.apply(SettingsPatch {
            notifications: Some(NotificationSettings { command_secs: 1, ..Default::default() }),
            workflows: Some(vec![
                Workflow { name: " Log ".into(), command: "git log --author={{autor}}".into(), ..Default::default() },
                Workflow { name: String::new(), command: "x".into(), ..Default::default() },
                Workflow { name: "vazio".into(), command: "  ".into(), ..Default::default() },
            ]),
            global_hotkey: Some("Ctrl+Alt+T".into()),
            default_shell: Some("wsl:Ubuntu-22.04".into()),
            usage: Some(UsageSettings { mode: "qualquer".into(), week_alert: 300, notify: false }),
            ..Default::default()
        });
        assert_eq!(s.usage, UsageSettings { mode: "session".into(), week_alert: 100, notify: false });
        assert_eq!(s.notifications.command_secs, COMMAND_SECS_MIN);
        assert_eq!(s.workflows.len(), 1);
        assert_eq!(s.workflows[0].name, "Log");
        assert_eq!(s.global_hotkey, "Ctrl+Alt+T");
        assert_eq!(s.default_shell, "wsl:Ubuntu-22.04");
        s.apply(SettingsPatch {
            global_hotkey: Some("Ctrl++".into()),
            default_shell: Some("wsl:a; rm".into()),
            ..Default::default()
        });
        assert_eq!(s.global_hotkey, "Ctrl+Alt+T");
        assert_eq!(s.default_shell, "wsl:Ubuntu-22.04");
        for ok in ["auto", "pwsh", "powershell", "cmd", "bash", "wsl"] {
            assert!(is_valid_shell(ok));
        }
        assert!(!is_valid_shell("zsh") && !is_valid_shell("bash:x"));
        assert!(is_valid_hotkey(""));
    }

    #[test]
    fn accepts_only_valid_theme_ids() {
        let mut s = Settings::default();
        s.apply(SettingsPatch {
            theme: Some("dracula".into()),
            ..Default::default()
        });
        assert_eq!(s.theme, "dracula");
        for bad in ["", "Dracula", "../x", "a b", &"x".repeat(41)] {
            s.apply(SettingsPatch {
                theme: Some(bad.to_string()),
                ..Default::default()
            });
            assert_eq!(s.theme, "dracula");
        }
    }

    #[test]
    fn accepts_only_known_interface_sizes() {
        let mut s = Settings::default();
        assert_eq!(s.interface_size, "medium");
        s.apply(SettingsPatch {
            interface_size: Some("large".into()),
            ..Default::default()
        });
        assert_eq!(s.interface_size, "large");
        s.apply(SettingsPatch {
            interface_size: Some("huge".into()),
            ..Default::default()
        });
        assert_eq!(s.interface_size, "large");
        let old: Settings = serde_json::from_str(r#"{"theme":"dracula"}"#).unwrap();
        assert_eq!(old.interface_size, "medium");
    }

    #[test]
    fn contrast_only_known_levels_and_osc_toggles() {
        let mut s = Settings::default();
        assert_eq!(s.minimum_contrast, 1.0);
        assert!(s.dim_inactive_pane && s.osc_clipboard && s.osc_notifications);
        s.apply(SettingsPatch { minimum_contrast: Some(4.5), osc_clipboard: Some(false), ..Default::default() });
        assert_eq!(s.minimum_contrast, 4.5);
        assert!(!s.osc_clipboard);
        s.apply(SettingsPatch { minimum_contrast: Some(30.0), ..Default::default() });
        assert_eq!(s.minimum_contrast, 4.5);
        s.apply(SettingsPatch { minimum_contrast: Some(f64::NAN), ..Default::default() });
        assert_eq!(s.minimum_contrast, 4.5);
    }

    #[test]
    fn accepts_only_known_link_apps() {
        let mut s = Settings::default();
        assert_eq!(s.link_app, "ask");
        for ok in ["panel", "browser", "app:Google Chrome", "ask", "app:Vivaldi.DHHM5"] {
            s.apply(SettingsPatch { link_app: Some(ok.into()), ..Default::default() });
            assert_eq!(s.link_app, ok);
        }
        for bad in ["arc", "app:", r"app:..\outra", ""] {
            s.apply(SettingsPatch { link_app: Some(bad.into()), ..Default::default() });
            assert_eq!(s.link_app, "app:Vivaldi.DHHM5");
        }
        // Arquivo de antes do menu "Abrir com": volta a perguntar.
        let old: Settings = serde_json::from_str(r#"{"linkTarget":"panel"}"#).unwrap();
        assert_eq!(old.link_app, "ask");
    }

    #[test]
    fn ignores_empty_font_family() {
        let mut s = Settings::default();
        let before = s.font_family.clone();
        s.apply(SettingsPatch {
            font_family: Some("   ".into()),
            ..Default::default()
        });
        assert_eq!(s.font_family, before);
    }

    #[test]
    fn one_bad_field_keeps_the_others_and_backs_up_the_file() {
        let dir = std::env::temp_dir().join(format!("termo-test-bad-{}", std::process::id()));
        fs::create_dir_all(&dir).unwrap();
        // fontSize com tipo errado; startWithClaude e fontFamily válidos.
        fs::write(
            dir.join("settings.json"),
            r#"{"fontSize":"grande","startWithClaude":true,"fontFamily":"Cascadia Code"}"#,
        )
        .unwrap();
        let store = SettingsStore::load(&dir);
        let s = store.get();
        assert!(s.start_with_claude);
        assert_eq!(s.font_family, "Cascadia Code");
        assert_eq!(s.font_size, Settings::default().font_size);
        let backups = fs::read_dir(&dir)
            .unwrap()
            .filter_map(Result::ok)
            .filter(|e| e.file_name().to_string_lossy().starts_with("settings.json.bad-"))
            .count();
        assert_eq!(backups, 1);
        let _ = fs::remove_dir_all(dir);
    }

    #[test]
    fn broken_json_falls_back_to_defaults_with_a_backup() {
        let dir = std::env::temp_dir().join(format!("termo-test-broken-{}", std::process::id()));
        fs::create_dir_all(&dir).unwrap();
        fs::write(dir.join("settings.json"), "{ isto não é json").unwrap();
        let store = SettingsStore::load(&dir);
        assert_eq!(store.get().font_size, Settings::default().font_size);
        assert!(fs::read_dir(&dir).unwrap().filter_map(Result::ok).any(|e| e
            .file_name()
            .to_string_lossy()
            .starts_with("settings.json.bad-")));
        let _ = fs::remove_dir_all(dir);
    }

    #[test]
    fn setup_done_only_on_first_run() {
        let dir = std::env::temp_dir().join(format!("termo-setup-{}", unix_secs_nanos()));
        fs::create_dir_all(&dir).unwrap();
        assert!(!SettingsStore::load(&dir).get().setup_done, "sem arquivo: primeiro acesso");
        fs::write(dir.join("settings.json"), r#"{ "fontSize": 15 }"#).unwrap();
        assert!(SettingsStore::load(&dir).get().setup_done, "arquivo antigo sem o campo: já usa o Termo");
        fs::write(dir.join("settings.json"), r#"{ "fontSize": "x" }"#).unwrap();
        assert!(SettingsStore::load(&dir).get().setup_done, "arquivo salvo campo a campo também");
        fs::write(dir.join("settings.json"), "{ isto não é json").unwrap();
        assert!(SettingsStore::load(&dir).get().setup_done, "arquivo ilegível: já usava o Termo");
        fs::write(dir.join("settings.json"), r#"{ "setupDone": false }"#).unwrap();
        assert!(!SettingsStore::load(&dir).get().setup_done);
        let _ = fs::remove_dir_all(&dir);
    }

    #[test]
    fn unreadable_file_is_reported_once() {
        let dir = std::env::temp_dir().join(format!("termo-reset-{}", unix_secs_nanos()));
        fs::create_dir_all(&dir).unwrap();
        fs::write(dir.join("settings.json"), r#"{ "fontSize": 15 }"#).unwrap();
        assert_eq!(SettingsStore::load(&dir).take_reset(), None, "arquivo bom não avisa");

        fs::write(dir.join("settings.json"), r#"{ "fontSize": "x", "theme": "nord" }"#).unwrap();
        let store = SettingsStore::load(&dir);
        let reset = store.take_reset().expect("campo inválido avisa");
        assert!(reset.salvaged);
        assert!(reset.backup.as_deref().is_some_and(|b| b.contains("settings.json.bad-")));
        assert_eq!(reset.folder, dir.display().to_string());
        assert_eq!(store.take_reset(), None, "só uma vez");

        fs::write(dir.join("settings.json"), "{ isto não é json").unwrap();
        assert!(!SettingsStore::load(&dir).take_reset().expect("ilegível avisa").salvaged);
        let _ = fs::remove_dir_all(&dir);
    }

    fn unix_secs_nanos() -> u128 {
        std::time::SystemTime::now().duration_since(std::time::UNIX_EPOCH).unwrap().as_nanos()
    }

    /// Os padrões e limites também vivem no frontend (`src/shared/settings.ts`). Este teste confere o lado do
    /// Rust contra `src/shared/settings.contract.json`, e o `settings.test.ts` confere o lado do TS: mudar um
    /// padrão só de um lado quebra um dos dois. Para regravar o arquivo depois de mudar de propósito:
    /// `TERMO_UPDATE_CONTRACT=1 cargo test --manifest-path src-tauri/Cargo.toml settings_contract`.
    #[test]
    fn settings_contract_matches_the_frontend() {
        let contract = serde_json::json!({
            "defaults": Settings::default(),
            "limits": {
                "fontMin": FONT_MIN,
                "fontMax": FONT_MAX,
                "maxProfiles": MAX_PROFILES,
                "maxPinned": MAX_PINNED,
                "maxRules": MAX_RULES,
                "maxPattern": MAX_PATTERN,
                "contrastLevels": CONTRAST_LEVELS,
            },
        });
        let path = Path::new(env!("CARGO_MANIFEST_DIR")).join("../src/shared/settings.contract.json");
        let text = format!("{}
", serde_json::to_string_pretty(&contract).unwrap());
        if std::env::var_os("TERMO_UPDATE_CONTRACT").is_some() {
            fs::write(&path, &text).unwrap();
        }
        let saved: serde_json::Value =
            serde_json::from_str(&fs::read_to_string(&path).expect("falta src/shared/settings.contract.json")).unwrap();
        assert_eq!(saved, contract, "padrões ou limites do Rust mudaram: regrave o contrato (veja o comentário do teste)");
    }

    #[test]
    fn persists_and_reloads() {
        let dir = std::env::temp_dir().join(format!("termo-test-{}", std::process::id()));
        let store = SettingsStore::load(&dir);
        store
            .update(SettingsPatch {
                start_with_claude: Some(true),
                font_size: Some(18),
                ..Default::default()
            })
            .unwrap();
        let again = SettingsStore::load(&dir);
        assert!(again.get().start_with_claude);
        assert_eq!(again.get().font_size, 18);
        let _ = fs::remove_dir_all(dir);
    }
}
