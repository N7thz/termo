mod agent_status;
mod agents;
mod ai;
mod claude_account;
mod claude_commands;
mod boot_color;
mod browser;
mod browsers;
mod cli;
mod commands;
mod config_io;
mod control;
mod coord;
mod editor;
mod elevation;
mod files;
mod gitlog;
mod git;
mod hotkey;
mod history;
mod export;
mod images;
mod logging;
mod memory;
mod node;
mod notify;
mod paths;
mod peek;
mod ports;
mod pty;
mod recent;
mod review;
mod session;
mod settings;
mod shell;
mod theme_import;
mod tray;
mod shells;
mod ssh;
mod status_items;
mod tasks;
mod updater;
mod usage;
mod window;
mod viewer;
mod worktree;

use std::sync::Arc;

use tauri::webview::PageLoadEvent;
use tauri::{Manager, RunEvent, WindowEvent};

use crate::commands::pty::Ptys;
use crate::pty::PtyManager;
use crate::settings::SettingsStore;

#[cfg_attr(mobile, tauri::mobile_entry_point)]
pub fn run() {
    let cli = shell::parse_cli(std::env::args());
    let background = std::env::args().any(|a| a == tray::BACKGROUND_ARG);

    logging::install_panic_hook();

    let separate = elevation::is_separate();
    let mut context = tauri::generate_context!();
    elevation::configure(context.config_mut(), elevation::is_elevated(), separate);

    let app = tauri::Builder::default()
        // Antes de tudo: um segundo termo.exe só repassa o argv para este e sai.
        .plugin(tauri_plugin_single_instance::init(|app, argv, cwd| {
            // `Termo.exe run ...`, `Termo.exe tabs`...: subcomandos da CLI; o resto (--claude, --cwd) é do cli.rs.
            if !control::subcommand(app, &argv, &cwd) {
                cli::forward(app, argv, cwd)
            }
        }))
        // Primeiro, para registrar também o que os outros plugins logam ao subir.
        .plugin(logging::plugin())
        .plugin(tauri_plugin_clipboard_manager::init())
        .plugin(tauri_plugin_opener::init())
        // Só o seletor de pasta ("Escolher pasta…" da linha de contexto); nada de ler ou gravar arquivos.
        .plugin(tauri_plugin_dialog::init())
        // Avisos e atualização só por comandos próprios (notify, update_*): o frontend não recebe permissão dos plugins.
        .plugin(tauri_plugin_notification::init())
        .plugin(tauri_plugin_updater::Builder::new().build())
        .plugin(hotkey::plugin())
        .plugin(tray::autostart_plugin())
        .setup(move |app| {
            let dir = app.path().app_config_dir()?;
            if separate {
                if let Err(e) = elevation::seed_settings(&dir) {
                    log::warn!("configurações do modo administrador: {e}");
                }
                if let Err(e) = elevation::register_notifications(&app.config().identifier) {
                    log::warn!("avisos do modo administrador: {e}");
                }
            }
            let store = SettingsStore::load(&dir);
            let initial = store.get();
            app.manage(store);
            // Antes do WebView pintar: a janela já com o fundo do último tema usado.
            boot_color::apply_saved(app.handle());
            app.manage(updater::PendingUpdate::default());
            if let Err(e) = hotkey::apply(app.handle(), "", &initial.global_hotkey) {
                log::warn!("atalho global: {e}");
            }
            if initial.auto_update {
                updater::check_on_startup(app.handle().clone());
            }
            if let Err(e) = tray::build(app.handle(), &initial.tray) {
                log::warn!("bandeja: {e}");
            }
            // O registro pode ter sido mudado por fora (Gerenciador de Tarefas): vale o que está salvo.
            // O registro é um só: quem manda nele é o Termo normal, não a cópia das configurações do administrador.
            if !separate {
                if let Err(e) = tray::apply_autostart(app.handle(), initial.tray.launch_at_login) {
                    log::warn!("início com o Windows: {e}");
                }
            }
            // Aberto pelo Windows no login, com "ficar só na bandeja": a janela principal nem aparece.
            if background && initial.tray.starts_hidden() {
                if let Some(w) = app.get_webview_window("main") {
                    let _ = w.hide();
                }
            }
            app.manage(session::SessionStore::new(&dir));
            app.manage(session::ScrollbackStore::new(&dir));
            app.manage(recent::RecentDirs::load(&dir, dirs::home_dir().as_deref()));
            app.manage(files::FileIndex::default());
            app.manage(viewer::EditGrants::default());
            app.manage(node::VersionCache::default());
            app.manage::<Ptys>(Arc::new(PtyManager::default()));
            app.manage(cli);
            // `termo open/run/tabs/send...` (cliente em cli/) fala com esta instância por 127.0.0.1.
            if let Err(e) = control::serve(app.handle(), &dir, separate) {
                log::warn!("controle pela linha de comando: {e}");
            }
            Ok(())
        })
        // Recarregar a página (Ctrl+R, HMR, travamento) não pode deixar shells órfãos.
        .on_page_load(|webview, payload| {
            if payload.event() == PageLoadEvent::Started {
                if let Some(ptys) = webview.try_state::<Ptys>() {
                    ptys.kill_owner(webview.label());
                }
                // Um `termo edit --wait` esperando a janela principal não fica pendurado.
                if webview.label() == "main" {
                    control::reset(webview.app_handle());
                }
                // A interface recarregou e perdeu o estado do painel: fecha a página que ficou aberta.
                if !webview.label().starts_with("browser-") {
                    let _ = browser::close(webview.app_handle(), webview.label());
                }
            }
        })
        .on_window_event(|window, event| {
            // Modo bandeja: fechar/minimizar a janela principal só a esconde.
            if let WindowEvent::CloseRequested { api, .. } = event {
                if tray::on_close_requested(window) {
                    api.prevent_close();
                }
            }
            if let WindowEvent::Resized(_) = event {
                tray::on_resized(window);
            }
            if let WindowEvent::Destroyed = event {
                if let Some(ptys) = window.try_state::<Ptys>() {
                    ptys.kill_owner(window.label());
                }
            }
        })
        .invoke_handler(tauri::generate_handler![
            commands::shell::launch_info,
            boot_color::set_window_color,
            commands::pty::pty_create,
            commands::shell::shell_list,
            commands::shell::claude_installed,
            commands::shell::ssh_hosts,
            commands::pty::pty_write,
            commands::pty::pty_resize,
            commands::pty::pty_ack,
            commands::pty::pty_kill,
            commands::files::suggest_paths,
            commands::files::record_dir,
            commands::files::recent_dirs,
            commands::git::git_info,
            commands::git::git_branches,
            commands::git::git_switch,
            commands::git::git_create_branch,
            commands::git::worktree_list,
            commands::system::memory_usage,
            commands::system::memory_background,
            commands::claude::claude_agents,
            commands::git::project_names,
            commands::git::worktree_create,
            commands::git::worktree_merge,
            commands::git::worktree_discard,
            commands::project::node_info,
            commands::project::node_versions,
            commands::images::image_existing,
            commands::images::image_preview,
            commands::images::image_open,
            commands::images::export_save,
            commands::images::clipboard_save_image,
            commands::files::search_files,
            commands::files::history_read,
            commands::settings::settings_get,
            commands::settings::settings_reset_take,
            commands::settings::settings_set,
            commands::settings::config_export,
            commands::settings::config_import_read,
            commands::settings::theme_import_read,
            commands::clipboard::clipboard_read,
            commands::clipboard::clipboard_write,
            commands::viewer::open_in_editor,
            commands::viewer::file_info,
            commands::viewer::file_open,
            commands::viewer::file_reveal,
            commands::viewer::open_folder,
            commands::viewer::open_url,
            commands::viewer::browsers_list,
            commands::browser::browser_open,
            commands::browser::browser_bounds,
            commands::browser::browser_visible,
            commands::browser::browser_go,
            commands::browser::browser_close,
            commands::session::session_load,
            commands::session::session_save,
            commands::session::scrollback_load,
            commands::session::scrollback_save,
            commands::session::scrollback_prune,
            commands::coord::coord_agents,
            commands::coord::coord_state,
            control::cli_reply,
            control::cli_install_path,
            commands::coord::coord_act,
            commands::claude::claude_usage,
            commands::claude::claude_accounts,
            commands::claude::set_claude_account,
            commands::claude::claude_tab_account,
            commands::claude::claude_commands,
            commands::claude::claude_handoff,
            commands::claude::claude_line,
            commands::claude::claude_session,
            commands::pty::pty_kill_children,
            commands::ports::port_list,
            commands::ports::tab_processes,
            commands::ports::port_kill,
            commands::project::vscode_tasks,
            commands::project::status_item_run,
            commands::session::session_peek,
            commands::session::session_names,
            commands::ai::ai_ask,
            commands::review::review_status,
            commands::review::review_diff,
            commands::review::review_stage,
            commands::review::review_discard,
            commands::review::review_stage_all,
            commands::review::review_commit,
            commands::ai::review_commit_message,
            commands::git::git_log,
            commands::git::git_commit_detail,
            commands::git::git_commit_diff,
            commands::git::git_stashes,
            commands::git::git_stash_apply,
            commands::git::git_stash_drop,
            commands::viewer::viewer_read,
            commands::viewer::editor_open,
            commands::viewer::editor_save,
            commands::viewer::compare_files,
            commands::system::new_window,
            commands::system::notify,
            commands::system::window_progress,
            commands::system::update_check,
            commands::system::update_install,
        ])
        .build(context)
        .expect("falha ao iniciar o Termo");

    app.run(|handle, event| {
        if let RunEvent::Exit = event {
            control::cleanup(handle);
            if let Some(ptys) = handle.try_state::<Ptys>() {
                ptys.kill_all();
            }
        }
    });
}
