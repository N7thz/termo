//! Abrir, ver, editar e comparar arquivos, pastas e links (viewer.rs, editor.rs).

use tauri::{AppHandle, State};
use tauri_plugin_opener::OpenerExt;

use super::blocking;
use crate::{editor, viewer};

/// Abre um arquivo citado na saída: VS Code na linha/coluna; sem VS Code, o app padrão do arquivo.
#[tauri::command]
pub async fn open_in_editor(
    app: AppHandle,
    path: String,
    line: Option<u32>,
    column: Option<u32>,
    cwd: Option<String>,
) -> Result<(), String> {
    let file = editor::resolve_file(&path, cwd.as_deref())?;
    if editor::open_in_vscode(&file, line, column) {
        return Ok(());
    }
    // Sem VS Code: só texto, imagem, PDF e mídia abrem no app padrão; o resto abre a pasta (com o arquivo
    // selecionado) e nunca roda.
    if editor::runs_when_opened(&file) {
        return app.opener().reveal_item_in_dir(&file).map_err(|e| e.to_string());
    }
    app.opener().open_path(file.to_string_lossy(), None::<&str>).map_err(|e| e.to_string())
}

#[tauri::command]
pub async fn viewer_read(path: String, cwd: Option<String>) -> Result<viewer::FileContent, String> {
    blocking(move || viewer::read(&path, cwd.as_deref())).await
}

#[tauri::command]
pub async fn editor_open(grants: State<'_, viewer::EditGrants>, path: String) -> Result<viewer::FileContent, String> {
    viewer::open_for_edit(&grants, &path)
}

#[tauri::command]
pub async fn editor_save(
    grants: State<'_, viewer::EditGrants>,
    path: String,
    text: String,
    crlf: bool,
    bom: bool,
    expected: Option<String>,
) -> Result<String, String> {
    viewer::save(&grants, &path, &text, crlf, bom, expected.as_deref())
}

#[tauri::command]
pub async fn compare_files(left: String, right: String) -> Result<viewer::Comparison, String> {
    blocking(move || viewer::compare(&left, &right)).await
}

/// Abre uma pasta no Explorador de Arquivos.
#[tauri::command]
pub async fn open_folder(app: AppHandle, path: String) -> Result<(), String> {
    if !std::path::Path::new(&path).is_dir() {
        return Err(format!("pasta não encontrada: {path}"));
    }
    app.opener().open_path(path, None::<&str>).map_err(|e| e.to_string())
}

#[tauri::command]
pub fn open_url(app: AppHandle, url: String) -> Result<(), String> {
    if !(url.starts_with("http://") || url.starts_with("https://")) {
        return Err("só links http(s) podem ser abertos".into());
    }
    app.opener().open_url(url, None::<&str>).map_err(|e| e.to_string())
}
