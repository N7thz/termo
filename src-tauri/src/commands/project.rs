//! Ferramentas do projeto da aba (node.rs, tasks.rs, status_items.rs).

use tauri::State;

use crate::settings::SettingsStore;
use crate::{node, paths, shell, status_items, tasks};

/// Versão do node que o shell da aba resolve (`node` vem do prompt) e se a pasta é um projeto Node.
#[tauri::command]
pub async fn node_info(cache: State<'_, node::VersionCache>, node: Option<String>, cwd: Option<String>) -> Result<node::NodeInfo, String> {
    let cwd = cwd.filter(|c| !paths::is_network_path(c));
    Ok(node::node_info(&cache, node.as_deref(), cwd.as_deref()))
}

/// Gerenciador de versões do Node encontrado (fnm, nvm-windows ou Volta) e as versões instaladas.
#[tauri::command]
pub async fn node_versions() -> node::NodeVersions {
    node::node_versions()
}

/// Tarefas do `.vscode/tasks.json` do projeto da pasta; `None` quando não há.
#[tauri::command]
pub async fn vscode_tasks(cwd: String) -> Option<tasks::TasksFile> {
    let dir = std::path::Path::new(&cwd);
    if paths::is_network_path(&cwd) || !dir.is_dir() {
        return None;
    }
    tasks::load(dir)
}

/// Roda o comando do item `id` da barra de status. O comando vem das configurações, não do frontend.
/// `None` quando não roda agora: janela escondida ou minimizada, ou item desligado ou apagado.
#[tauri::command]
pub async fn status_item_run(
    window: tauri::WebviewWindow,
    settings: State<'_, SettingsStore>,
    id: String,
    cwd: Option<String>,
) -> Result<Option<String>, String> {
    if !window.is_visible().unwrap_or(true) || window.is_minimized().unwrap_or(false) {
        return Ok(None);
    }
    let Some(item) = settings.get().status_items.into_iter().find(|i| i.id == id && i.enabled) else {
        return Ok(None);
    };
    let cwd = cwd.filter(|c| !paths::is_network_path(c)).map(std::path::PathBuf::from).filter(|p| p.is_dir());
    let cwd = cwd.or_else(dirs::home_dir).unwrap_or_else(std::env::temp_dir);
    tauri::async_runtime::spawn_blocking(move || {
        status_items::run(&shell::detect_shell(), &item.command, &cwd, status_items::TIMEOUT).map(Some)
    })
    .await
    .map_err(|e| e.to_string())?
}
