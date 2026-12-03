//! IA pelo Claude Code (ai.rs).

use crate::{ai, review, shell};

/// Mensagem de commit escrita pelo Claude Code (`claude -p`, sem ferramentas) a partir do diff do stage.
#[tauri::command]
pub async fn review_commit_message(cwd: String) -> Result<String, String> {
    tauri::async_runtime::spawn_blocking(move || {
        let context = review::commit_context(std::path::Path::new(&cwd))?;
        let claude = shell::find_claude()?;
        let shell_name = shell::shell_name(&shell::detect_shell());
        ai::ask(&claude, ai::Mode::CommitMessage, &context, Some(&cwd), &shell_name)
    })
    .await
    .map_err(|e| e.to_string())?
}

/// IA pelo Claude Code (`claude -p`): `mode` é `explain` (explicar um erro) ou `command` (linguagem natural
/// vira um comando do PowerShell, que volta para a caixa sem ser executado).
#[tauri::command]
pub async fn ai_ask(mode: String, input: String, cwd: Option<String>) -> Result<String, String> {
    let mode = ai::Mode::parse(&mode)?;
    if input.len() > 64 * 1024 {
        return Err("pedido grande demais".into());
    }
    tauri::async_runtime::spawn_blocking(move || {
        let claude = shell::find_claude()?;
        let shell_name = shell::shell_name(&shell::detect_shell());
        ai::ask(&claude, mode, &input, cwd.as_deref(), &shell_name)
    })
    .await
    .map_err(|e| e.to_string())?
}
