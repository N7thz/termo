//! Área de transferência.

use serde::Serialize;
use tauri::AppHandle;
use tauri_plugin_clipboard_manager::ClipboardExt;

#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
pub struct ClipboardContent {
    text: Option<String>,
    has_image: bool,
}

/// `async`: decodificar uma imagem grande da área de transferência não pode travar a janela.
#[tauri::command]
pub async fn clipboard_read(app: AppHandle) -> ClipboardContent {
    let clip = app.clipboard();
    ClipboardContent {
        text: clip.read_text().ok().filter(|t| !t.is_empty()),
        has_image: clip.read_image().is_ok(),
    }
}

#[tauri::command]
pub fn clipboard_write(app: AppHandle, text: String) -> Result<(), String> {
    app.clipboard().write_text(text).map_err(|e| e.to_string())
}
