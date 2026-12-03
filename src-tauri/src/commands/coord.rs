//! Painel do coord (coord.rs).

use crate::coord;

/// Sessões do Claude Code no painel do coord (`/agents`); inicia o painel se ele não estiver rodando.
#[tauri::command]
pub async fn coord_agents() -> Result<serde_json::Value, String> {
    tauri::async_runtime::spawn_blocking(|| coord::fetch("/agents")).await.map_err(|e| e.to_string())?
}

/// Ação no painel do coord sobre um arquivo: `release-claim` libera a reserva, `release` esquece o registro
/// de edição. Devolve o `/state` atualizado.
#[tauri::command]
pub async fn coord_act(action: String, file: String) -> Result<serde_json::Value, String> {
    let action = match action.as_str() {
        "release-claim" => "/release-claim",
        "release" => "/release",
        other => return Err(format!("ação desconhecida: {other}")),
    };
    tauri::async_runtime::spawn_blocking(move || coord::act(action, &file)).await.map_err(|e| e.to_string())?
}

/// Histórico do coord (`/state`): sessões que já terminaram, com o plano de cada uma.
#[tauri::command]
pub async fn coord_state() -> Result<serde_json::Value, String> {
    tauri::async_runtime::spawn_blocking(|| coord::fetch("/state")).await.map_err(|e| e.to_string())?
}
