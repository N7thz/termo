//! Configurações, exportação/importação e temas (settings/, config_io.rs, theme_import.rs).

use tauri::{AppHandle, Manager, State};

use crate::settings::{self, Settings, SettingsPatch, SettingsStore};
use crate::{config_io, hotkey, theme_import, tray};

#[tauri::command]
pub fn settings_get(settings: State<SettingsStore>) -> Settings {
    settings.get()
}

/// O `settings.json` estava ilegível ao abrir (uma vez por abertura): a interface põe o aviso no sino.
#[tauri::command]
pub fn settings_reset_take(settings: State<SettingsStore>) -> Option<settings::SettingsReset> {
    settings.take_reset()
}

#[tauri::command]
pub fn settings_set(app: AppHandle, settings: State<SettingsStore>, patch: SettingsPatch) -> Result<Settings, String> {
    // O atalho global é registrado antes de salvar: se outro programa já o usa, nada muda e o erro volta.
    if let Some(next) = patch.global_hotkey.as_deref() {
        let previous = settings.get().global_hotkey;
        let next = next.trim();
        if next != previous && settings::is_valid_hotkey(next) {
            hotkey::apply(&app, &previous, next)?;
        }
    }
    // Iniciar com o Windows também vem antes: sem permissão no registro, nada é salvo.
    let tray_patch = patch.tray.clone();
    if let Some(t) = &tray_patch {
        if t.launch_at_login != settings.get().tray.launch_at_login {
            tray::apply_autostart(&app, t.launch_at_login)?;
        }
    }
    let saved = settings.update(patch)?;
    if tray_patch.is_some() {
        tray::apply(&app, &saved.tray);
    }
    Ok(saved)
}

/// Exporta as configurações atuais para um arquivo escolhido no "Salvar como". `None`: cancelou.
#[tauri::command]
pub async fn config_export(app: AppHandle, exported_at: String) -> Result<Option<String>, String> {
    let current = app.state::<SettingsStore>().get();
    tauri::async_runtime::spawn_blocking(move || config_io::export(&app, &current, &exported_at))
        .await
        .map_err(|e| e.to_string())?
}

/// Escolhe e lê um esquema de cores de outro terminal (o formato é lido no frontend). `None`: cancelou.
#[tauri::command]
pub async fn theme_import_read(app: AppHandle) -> Result<Option<theme_import::SchemeFile>, String> {
    tauri::async_runtime::spawn_blocking(move || theme_import::pick_and_read(&app))
        .await
        .map_err(|e| e.to_string())?
}

/// Escolhe e lê um arquivo de configurações para importar (nada é aplicado aqui). `None`: cancelou.
#[tauri::command]
pub async fn config_import_read(app: AppHandle) -> Result<Option<config_io::ImportFile>, String> {
    tauri::async_runtime::spawn_blocking(move || config_io::pick_and_read(&app))
        .await
        .map_err(|e| e.to_string())?
}
