//! Painel de navegador ao lado do terminal (browser.rs).

use tauri::{AppHandle, Webview};

use crate::browser;

/// Abre `url` no painel de navegador ao lado do terminal, na área `bounds` (pixels lógicos).
#[tauri::command]
pub async fn browser_open(app: AppHandle, webview: Webview, url: String, bounds: browser::Bounds) -> Result<(), String> {
    browser::open(&app, webview.window().label(), browser::parse_web_url(&url)?, bounds)
}

/// Reposiciona o painel quando a área reservada para ele muda de tamanho.
#[tauri::command]
pub async fn browser_bounds(app: AppHandle, webview: Webview, bounds: browser::Bounds) -> Result<(), String> {
    browser::set_bounds(&app, webview.window().label(), bounds)
}

#[tauri::command]
pub async fn browser_visible(app: AppHandle, webview: Webview, visible: bool) -> Result<(), String> {
    browser::set_visible(&app, webview.window().label(), visible)
}

/// `back`, `forward` ou `reload`.
#[tauri::command]
pub async fn browser_go(app: AppHandle, webview: Webview, action: String) -> Result<(), String> {
    browser::go(&app, webview.window().label(), &action)
}

#[tauri::command]
pub async fn browser_close(app: AppHandle, webview: Webview) -> Result<(), String> {
    browser::close(&app, webview.window().label())
}
