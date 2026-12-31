//! Abertura do app e o que há instalado para abrir (shell.rs, shells.rs, ssh.rs).

use serde::Serialize;
use tauri::State;

use crate::settings::SettingsStore;
use crate::shell::{self, CliArgs};
use crate::{cli, elevation, shells, ssh};

#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
pub struct LaunchInfo {
    open_claude_first: bool,
    cwd: Option<String>,
    /// A pasta veio da linha de comando ("Abrir no Termo" do Explorador), não da configuração.
    cwd_from_args: bool,
    shell_name: String,
    /// Aba do Claude pedida na linha de comando (`--title`, `--prompt-file`, `-- <args>`).
    launch: Option<cli::ClaudeLaunch>,
    /// O Termo está rodando como administrador.
    elevated: bool,
}

#[tauri::command]
pub fn launch_info(cli: State<CliArgs>, settings: State<SettingsStore>) -> LaunchInfo {
    let s = settings.get();
    LaunchInfo {
        open_claude_first: cli.claude || s.start_with_claude,
        cwd_from_args: cli.cwd.is_some(),
        cwd: cli.cwd.clone().or_else(|| Some(s.default_cwd).filter(|c| !c.is_empty())),
        shell_name: shell::shell_name(&shell::detect_shell()),
        launch: cli.launch.clone(),
        elevated: elevation::is_elevated(),
    }
}

/// Shells instalados (pwsh, Windows PowerShell, cmd e as distros do WSL). `async`: o `wsl.exe -l -q` pode demorar.
#[tauri::command]
pub async fn shell_list() -> Vec<shells::ShellInfo> {
    shells::detect()
}

/// O Claude Code está instalado? Usado pelo primeiro acesso para não oferecer abrir com ele à toa.
#[tauri::command]
pub async fn claude_installed() -> bool {
    shell::find_claude().is_ok()
}

/// Hosts do `~/.ssh/config` (sem curingas) para o menu das abas SSH.
#[tauri::command]
pub async fn ssh_hosts() -> Vec<String> {
    ssh::hosts()
}
