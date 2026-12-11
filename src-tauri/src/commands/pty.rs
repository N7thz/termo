//! Sessões de terminal (pty.rs).

use std::sync::Arc;

use serde::{Deserialize, Serialize};
use tauri::ipc::{Channel, InvokeResponseBody};
use tauri::{State, Webview};

use crate::pty::{PtyEvent, PtyManager, SpawnSpec};
use crate::settings::SettingsStore;
use crate::{agent_status, cli, shell, shells};

pub type Ptys = Arc<PtyManager>;

#[derive(Deserialize, Clone, Copy, PartialEq)]
#[serde(rename_all = "camelCase")]
pub enum SessionKind {
    Shell,
    Claude,
}

#[derive(Deserialize)]
#[serde(rename_all = "camelCase")]
pub struct CreateSessionOptions {
    kind: SessionKind,
    cols: u16,
    rows: u16,
    cwd: Option<String>,
    /// Perfil de shell da aba (`pwsh`, `cmd`, `wsl:<distro>`...). Sem ele, vale `defaultShell`.
    shell: Option<String>,
    /// Aba do Claude aberta pela linha de comando: argumentos extras, pedido inicial e se fecha ao sair.
    launch: Option<cli::TabLaunch>,
}

#[derive(Serialize)]
#[serde(rename_all = "camelCase")]
pub struct CreateSessionResult {
    id: u32,
    /// Avisos para mostrar no terminal (pasta inválida, Claude ausente...).
    warnings: Vec<String>,
    /// Pode diferir do pedido: sem Claude instalado, a aba vira shell.
    kind: &'static str,
    /// Perfil concreto aberto (`pwsh`, `powershell`, `cmd`, `wsl`, `wsl:<distro>`): a aba guarda para reabrir igual.
    shell: String,
}

/// `async`: comando síncrono roda na thread principal, e abrir a sessão confere a pasta no disco (uma pasta
/// de rede fora do ar esperaria o tempo limite com a janela congelada), procura executáveis e cria o processo.
#[tauri::command]
pub async fn pty_create(
    webview: Webview,
    ptys: State<'_, Ptys>,
    settings: State<'_, SettingsStore>,
    opts: CreateSessionOptions,
    on_event: Channel<InvokeResponseBody>,
) -> Result<CreateSessionResult, String> {
    let mut warnings = Vec::new();
    let (cwd, cwd_warning) = shell::resolve_cwd(opts.cwd.as_deref());
    warnings.extend(cwd_warning);

    let claude = match opts.kind {
        SessionKind::Claude => match shell::find_claude() {
            Ok(path) => Some(path),
            Err(msg) => {
                warnings.push(msg);
                None
            }
        },
        SessionKind::Shell => None,
    };

    let current = settings.get();
    let requested = opts.shell.as_deref().unwrap_or(&current.default_shell);
    let mut plan = shells::plan(
        requested,
        cwd,
        claude.as_deref(),
        agent_status::settings_file().as_deref(),
        current.shell_predictions,
    );
    warnings.extend(std::mem::take(&mut plan.warnings));
    if let (Some(_), Some(launch)) = (&claude, &opts.launch) {
        let powershell = shell::is_powershell(&plan.program);
        if let Err(e) = cli::apply(&mut plan.args, powershell, launch) {
            warnings.push(e);
        }
    }
    let spec = SpawnSpec { shell: &plan.program, args: plan.args, cwd: plan.cwd, cols: opts.cols, rows: opts.rows };
    let id = ptys.spawn(webview.label(), spec, move |ev| {
        // Saída como binário (chega como ArrayBuffer): sem escapar cada ESC em JSON nem decodificar aqui.
        let body = match ev {
            PtyEvent::Data(bytes) => InvokeResponseBody::Raw(bytes),
            other => match serde_json::to_string(&other) {
                Ok(json) => InvokeResponseBody::Json(json),
                Err(_) => return true,
            },
        };
        on_event.send(body).is_ok()
    })?;
    Ok(CreateSessionResult {
        id,
        warnings,
        kind: if claude.is_some() { "claude" } else { "shell" },
        shell: plan.shell_id,
    })
}

#[tauri::command]
pub fn pty_write(ptys: State<Ptys>, id: u32, data: String) -> Result<(), String> {
    ptys.write(id, &data)
}

#[tauri::command]
pub fn pty_resize(ptys: State<Ptys>, id: u32, cols: u16, rows: u16) -> Result<(), String> {
    ptys.resize(id, cols, rows)
}

#[tauri::command]
pub fn pty_ack(ptys: State<Ptys>, id: u32, bytes: usize) {
    ptys.ack(id, bytes)
}

#[tauri::command]
pub fn pty_kill(ptys: State<Ptys>, id: u32) {
    ptys.kill(id)
}

/// "Forçar parada" da barra do servidor: encerra o que o shell da aba abriu, sem fechar a aba.
#[tauri::command]
pub async fn pty_kill_children(ptys: State<'_, Ptys>, id: u32) -> Result<usize, String> {
    Ok(ptys.kill_children(id))
}
