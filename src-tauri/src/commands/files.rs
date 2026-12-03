//! Pastas, arquivos e histórico para as buscas (paths.rs, files.rs, recent.rs, history.rs).

use tauri::State;

use crate::{files, history, paths, recent};

/// Pastas que combinam com o que foi digitado, cada uma com o `cd` pronto.
/// `async` para rodar fora da thread principal (disco lento ou pasta de rede).
#[tauri::command]
pub async fn suggest_paths(
    recent: State<'_, recent::RecentDirs>,
    cwd: String,
    query: String,
    shell: Option<String>,
) -> Result<Vec<paths::PathSuggestion>, String> {
    let dir = std::path::Path::new(&cwd);
    if paths::is_network_path(&cwd) || query.len() > 512 || !dir.is_dir() {
        return Ok(Vec::new());
    }
    Ok(paths::suggest_for(dir, &query, &recent.ranked(), shell.as_deref().unwrap_or("pwsh")))
}

/// Arquivos da pasta que combinam com a busca (correspondência difusa), para a busca geral.
#[tauri::command]
pub async fn search_files(
    index: State<'_, files::FileIndex>,
    cwd: String,
    query: String,
    limit: Option<usize>,
) -> Result<Vec<files::FileHit>, String> {
    let dir = std::path::Path::new(&cwd);
    if !dir.is_dir() || query.len() > 200 {
        return Ok(Vec::new());
    }
    Ok(files::search(&index.files(dir), &query, limit.unwrap_or(30).min(100)))
}

/// Lista as pastas recentes (mais relevantes primeiro), para a busca geral.
#[tauri::command]
pub async fn recent_dirs(recent: State<'_, recent::RecentDirs>, limit: Option<usize>) -> Result<Vec<String>, String> {
    Ok(recent
        .ranked()
        .into_iter()
        .take(limit.unwrap_or(50).min(300))
        .map(|p| p.to_string_lossy().into_owned())
        .collect())
}

/// Registra a pasta atual de uma aba (a cada prompt) no histórico de pastas recentes.
#[tauri::command]
pub async fn record_dir(recent: State<'_, recent::RecentDirs>, path: String) -> Result<(), String> {
    if !paths::is_network_path(&path) {
        recent.record(&path);
    }
    Ok(())
}

/// Histórico do PSReadLine para a busca do Ctrl+R (mais recentes primeiro, sem repetição).
#[tauri::command]
pub async fn history_read(limit: Option<usize>) -> Vec<String> {
    history::read(limit)
}
