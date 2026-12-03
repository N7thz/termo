//! Imagens e exportação de blocos (images.rs, export.rs).

use tauri::AppHandle;
use tauri_plugin_clipboard_manager::ClipboardExt;
use tauri_plugin_opener::OpenerExt;

use crate::{export, images, paths};

/// Dos nomes citados na saída de um comando, as imagens que existem (caminhos absolutos).
#[tauri::command]
pub async fn image_existing(cwd: Option<String>, candidates: Vec<String>) -> Vec<String> {
    let cwd = cwd.filter(|c| !paths::is_network_path(c));
    images::existing(cwd.as_deref(), &candidates)
}

/// A imagem como `data:` para a prévia do bloco.
#[tauri::command]
pub async fn image_preview(path: String) -> Result<images::Preview, String> {
    images::preview(&path)
}

/// Abre a imagem no visualizador padrão do sistema (só arquivos de imagem).
#[tauri::command]
pub async fn image_open(app: AppHandle, path: String) -> Result<(), String> {
    images::check_openable(&path)?;
    app.opener().open_path(path, None::<&str>).map_err(|e| e.to_string())
}

/// Salva um bloco exportado (`txt`, `md` ou `png`) no caminho escolhido no "Salvar como". `None`: cancelou.
#[tauri::command]
pub async fn export_save(app: AppHandle, name: String, ext: String, data: Vec<u8>) -> Result<Option<String>, String> {
    export::check(&ext, data.len())?;
    tauri::async_runtime::spawn_blocking(move || export::save(&app, &name, &ext, &data))
        .await
        .map_err(|e| e.to_string())?
}

/// Imagem da área de transferência (print, imagem copiada) gravada como PNG numa pasta temporária,
/// para entrar como caminho na linha do shell. `None` se não houver imagem.
#[tauri::command]
pub async fn clipboard_save_image(app: AppHandle) -> Result<Option<String>, String> {
    let Ok(img) = app.clipboard().read_image() else { return Ok(None) };
    let (rgba, w, h) = (img.rgba().to_vec(), img.width(), img.height());
    tauri::async_runtime::spawn_blocking(move || images::save_png(&images::paste_dir(), &rgba, w, h))
        .await
        .map_err(|e| e.to_string())?
        .map(|p| Some(p.to_string_lossy().into_owned()))
}
