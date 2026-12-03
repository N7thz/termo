//! Sessão salva do Termo e sessões do Claude Code (session.rs, peek.rs).

use tauri::State;

use crate::{peek, session};

/// Abas, grupos e divisões salvos na última vez (`null` se não houver).
#[tauri::command]
pub async fn session_load(store: State<'_, session::SessionStore>) -> Result<Option<serde_json::Value>, String> {
    Ok(store.load())
}

#[tauri::command]
pub async fn session_save(store: State<'_, session::SessionStore>, session: serde_json::Value) -> Result<(), String> {
    store.save(&session)
}

#[tauri::command]
pub async fn scrollback_load(store: State<'_, session::ScrollbackStore>, id: String) -> Result<Option<String>, String> {
    Ok(store.load(&id))
}

#[tauri::command]
pub async fn scrollback_save(store: State<'_, session::ScrollbackStore>, id: String, text: String) -> Result<(), String> {
    store.save(&id, &text)
}

/// Apaga a saída guardada das abas que não estão em `keep`.
#[tauri::command]
pub async fn scrollback_prune(store: State<'_, session::ScrollbackStore>, keep: Vec<String>) -> Result<usize, String> {
    Ok(store.prune(&keep))
}

/// Painel de Sessões: último pedido, última resposta, arquivos editados e nome de recado de uma sessão.
#[tauri::command]
pub async fn session_peek(id: String, cwd: Option<String>) -> Option<peek::SessionPeek> {
    peek::peek(&id, cwd.as_deref())
}

/// Sessões vivas do Claude Code (id, nome de recado, situação), para os links de sessão.
#[tauri::command]
pub async fn session_names() -> Vec<peek::LiveSession> {
    peek::live_sessions()
}
