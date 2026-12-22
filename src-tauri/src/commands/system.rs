//! Janela, memória, avisos e atualização (window.rs, memory.rs, notify.rs, updater.rs).

use tauri::{AppHandle, State};

use crate::settings::SettingsStore;
use crate::{memory, notify, updater, window};

/// Uso de memória do Termo e de tudo que ele abriu (WebView2, shells, Claude).
#[tauri::command]
pub async fn memory_usage() -> memory::MemoryUsage {
    memory::usage()
}

/// Janela entrou ou saiu do segundo plano. Com o modo leve ligado, em segundo plano o WebView2 vai para
/// o modo de pouca memória e a memória ociosa volta ao Windows; ao voltar, o WebView2 volta ao normal.
/// No modo batata o WebView2 fica sempre no modo de pouca memória. Devolve o uso depois.
#[tauri::command]
pub async fn memory_background(window: tauri::WebviewWindow, settings: State<'_, SettingsStore>, hidden: bool) -> Result<memory::MemoryUsage, ()> {
    let s = settings.get();
    let light = s.tray.light_background || s.potato_mode;
    memory::set_webview_low(&window, (hidden && light) || s.potato_mode);
    Ok(if hidden && light { memory::trim() } else { memory::usage() })
}

/// Progresso no ícone da barra de tarefas (OSC 9;4 da aba ativa): `none`, `normal`, `error`,
/// `indeterminate` ou `paused`, com 0 a 100.
#[tauri::command]
pub fn window_progress(window: tauri::WebviewWindow, state: String, value: u64) -> Result<(), String> {
    use tauri::window::{ProgressBarState, ProgressBarStatus};
    let status = match state.as_str() {
        "none" => ProgressBarStatus::None,
        "normal" => ProgressBarStatus::Normal,
        "error" => ProgressBarStatus::Error,
        "indeterminate" => ProgressBarStatus::Indeterminate,
        "paused" => ProgressBarStatus::Paused,
        other => return Err(format!("estado de progresso desconhecido: {other}")),
    };
    window
        .set_progress_bar(ProgressBarState { status: Some(status), progress: Some(value.min(100)) })
        .map_err(|e| e.to_string())
}

/// Aviso do Windows (Claude esperando, comando longo). Respeita a configuração.
#[tauri::command]
pub fn notify(app: AppHandle, window: tauri::WebviewWindow, settings: State<SettingsStore>, title: String, body: String) -> Result<(), String> {
    notify::show(&app, &window, &settings, &title, &body)
}

#[tauri::command]
pub async fn update_check(app: AppHandle) -> Result<Option<updater::UpdateInfo>, String> {
    updater::check(&app).await
}

#[tauri::command]
pub async fn update_install(app: AppHandle) -> Result<(), String> {
    updater::install(&app).await
}

/// Abre outra janela do Termo; a primeira aba dela abre em `cwd` (a pasta da aba de onde veio o pedido).
#[tauri::command]
pub async fn new_window(app: AppHandle, cwd: Option<String>) -> Result<(), String> {
    window::open(&app, cwd.as_deref())
}
