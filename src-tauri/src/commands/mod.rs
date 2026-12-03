//! Comandos do Tauri, agrupados pelo módulo que chamam. São registrados no `generate_handler!` do lib.rs.

pub mod ai;
pub mod browser;
pub mod claude;
pub mod clipboard;
pub mod coord;
pub mod files;
pub mod git;
pub mod images;
pub mod ports;
pub mod project;
pub mod pty;
pub mod review;
pub mod session;
pub mod settings;
pub mod shell;
pub mod system;
pub mod viewer;

/// Histórico, stashes e arquivos dentro do Termo (gitlog.rs e viewer.rs), fora da thread da interface.
pub(super) async fn blocking<T: Send + 'static>(task: impl FnOnce() -> Result<T, String> + Send + 'static) -> Result<T, String> {
    tauri::async_runtime::spawn_blocking(task).await.map_err(|e| e.to_string())?
}
