//! Portas em escuta e processos das abas (ports.rs).

use tauri::{State, Webview};

use super::pty::Ptys;
use crate::ports;

/// Portas TCP em escuta, com o processo e a aba desta janela de que ele faz parte.
#[tauri::command]
pub async fn port_list(webview: Webview, ptys: State<'_, Ptys>) -> Result<Vec<ports::PortInfo>, String> {
    ports::list(&ptys.shells(), webview.label())
}

/// Processos de cada aba desta janela (descendentes do shell), para a árvore das Sessões.
#[tauri::command]
pub async fn tab_processes(webview: Webview, ptys: State<'_, Ptys>) -> Result<Vec<ports::TabProcess>, String> {
    let (shells, window) = (ptys.shells(), webview.label().to_string());
    tauri::async_runtime::spawn_blocking(move || ports::tab_processes(&shells, &window))
        .await
        .map_err(|e| e.to_string())?
}

/// Encerra o processo que escuta em `port` (confere antes se o `pid` ainda é o dono dela).
#[tauri::command]
pub async fn port_kill(webview: Webview, ptys: State<'_, Ptys>, port: u16, pid: u32) -> Result<(), String> {
    let (shells, window) = (ptys.shells(), webview.label().to_string());
    tauri::async_runtime::spawn_blocking(move || ports::kill(port, pid, &shells, &window))
        .await
        .map_err(|e| e.to_string())?
}
