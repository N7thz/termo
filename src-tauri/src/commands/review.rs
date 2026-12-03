//! Code review das alterações da pasta (review.rs).

use crate::review;

/// Code review: arquivos alterados do repositório da pasta (em relação ao HEAD); `None` fora de repositório.
#[tauri::command]
pub async fn review_status(cwd: String) -> Result<Option<review::ReviewStatus>, String> {
    review::status(std::path::Path::new(&cwd))
}

/// Diff unificado de um arquivo alterado (`path` relativo à raiz do repositório).
#[tauri::command]
pub async fn review_diff(cwd: String, path: String) -> Result<review::FileDiff, String> {
    review::diff(std::path::Path::new(&cwd), &path)
}

/// Prepara (`staged: true`) ou tira do stage um arquivo alterado.
#[tauri::command]
pub async fn review_stage(cwd: String, path: String, staged: bool) -> Result<(), String> {
    review::stage(std::path::Path::new(&cwd), &path, staged)
}

/// Descarta as alterações de um arquivo (volta ao HEAD; arquivo novo é apagado).
#[tauri::command]
pub async fn review_discard(cwd: String, path: String) -> Result<(), String> {
    review::discard(std::path::Path::new(&cwd), &path)
}

/// Prepara (`staged: true`) ou tira do stage todas as alterações do repositório.
#[tauri::command]
pub async fn review_stage_all(cwd: String, staged: bool) -> Result<(), String> {
    review::stage_all(std::path::Path::new(&cwd), staged)
}

/// Commita o que está no stage com a mensagem dada; devolve o hash curto.
#[tauri::command]
pub async fn review_commit(cwd: String, message: String) -> Result<String, String> {
    tauri::async_runtime::spawn_blocking(move || review::commit(std::path::Path::new(&cwd), &message))
        .await
        .map_err(|e| e.to_string())?
}
