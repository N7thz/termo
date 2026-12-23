//! Abrir, ver, editar e comparar arquivos, pastas e links (viewer.rs, editor.rs).

use tauri::{AppHandle, State};
use tauri_plugin_opener::OpenerExt;

use super::blocking;
use crate::{browsers, editor, viewer};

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

/// Tamanho, data e tipo de um arquivo citado na saída (card ao passar o mouse no caminho).
#[tauri::command]
pub async fn file_info(path: String, cwd: Option<String>) -> Result<editor::FileInfo, String> {
    blocking(move || editor::info(&path, cwd.as_deref())).await
}

/// Abre um arquivo citado no app padrão, só se ele não roda nada ao abrir (texto, imagem, PDF, mídia).
#[tauri::command]
pub async fn file_open(app: AppHandle, path: String, cwd: Option<String>) -> Result<(), String> {
    let file = editor::resolve_file(&path, cwd.as_deref())?;
    if editor::runs_when_opened(&file) {
        return Err("esse tipo de arquivo não é aberto pelo Termo: use Mostrar na pasta".into());
    }
    app.opener().open_path(file.to_string_lossy(), None::<&str>).map_err(|e| e.to_string())
}

/// Abre a pasta de um arquivo citado, com ele selecionado.
#[tauri::command]
pub async fn file_reveal(app: AppHandle, path: String, cwd: Option<String>) -> Result<(), String> {
    let file = editor::resolve_file(&path, cwd.as_deref())?;
    app.opener().reveal_item_in_dir(&file).map_err(|e| e.to_string())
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

/// Navegadores instalados, o padrão do Windows primeiro.
#[tauri::command]
pub async fn browsers_list() -> Vec<browsers::Browser> {
    browsers::installed()
}

/// Abre o link no navegador `browser` (id de `browsers_list`); sem ele, no padrão do Windows.
#[tauri::command]
pub fn open_url(app: AppHandle, url: String, browser: Option<String>) -> Result<(), String> {
    if !(url.starts_with("http://") || url.starts_with("https://")) {
        return Err("só links http(s) podem ser abertos".into());
    }
    if let Some(id) = browser {
        return browsers::open(&id, &url);
    }
    app.opener().open_url(url, None::<&str>).map_err(|e| e.to_string())
}
