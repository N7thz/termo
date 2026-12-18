//! Agentes, situação e uso do Claude Code (agents.rs, agent_status.rs, usage.rs).

use crate::{agent_status, agents, claude_account, claude_commands, usage};

/// Agentes (`.claude/agents`) do projeto da pasta e do usuário, para abrir o Claude com um papel.
#[tauri::command]
pub async fn claude_agents(cwd: Option<String>) -> Vec<agents::AgentDef> {
    let cwd = cwd.map(std::path::PathBuf::from).filter(|p| p.is_dir());
    agents::list(cwd.as_deref(), dirs::home_dir().as_deref())
}

/// Linha de status do Claude Code da aba `id` (modelo, esforço, contexto, custo); `None` antes da primeira resposta.
#[tauri::command]
pub async fn claude_line(id: u32) -> Option<usage::ClaudeLine> {
    usage::session_line(id)
}

/// Id da conversa do Claude Code da aba `id` (o mesmo do coord); `None` antes de ela começar.
#[tauri::command]
pub async fn claude_session(id: u32) -> Option<String> {
    agent_status::session_id(id)
}

/// Uso do plano do Claude (5 h e semana), do último `statusLine` das abas do Claude.
#[tauri::command]
pub async fn claude_usage() -> usage::Usage {
    usage::read()
}

/// Contas do Claude Code (pastas de configuração) e a escolhida para o `claude` das abas.
#[tauri::command]
pub async fn claude_accounts() -> claude_account::Accounts {
    claude_account::read()
}

/// Troca a conta usada pelo próximo `claude` aberto nas abas.
#[tauri::command]
pub async fn set_claude_account(dir: String) -> Result<claude_account::Accounts, String> {
    claude_account::set(&dir)
}

/// Pasta da conta do Claude Code que roda na aba `id`, tirada do `transcript_path` do `SessionStart`;
/// `None` antes de ele começar.
#[tauri::command]
pub async fn claude_tab_account(id: u32) -> Option<String> {
    agent_status::session_transcript(id).as_deref().and_then(claude_account::dir_of_transcript)
}

/// Conversa, pasta, estado e última resposta do Claude da aba `id`, para continuar a sessão em outra conta.
#[tauri::command]
pub async fn claude_handoff(id: u32) -> Option<claude_account::Handoff> {
    claude_account::handoff(id)
}

/// Comandos de barra próprios (`commands/*.md`) do projeto da pasta e da conta em que roda o Claude da aba `id`;
/// antes de a sessão começar, vale a conta escolhida no Termo.
#[tauri::command]
pub async fn claude_commands(id: u32, cwd: Option<String>) -> Vec<claude_commands::SlashCommand> {
    let cwd = cwd.map(std::path::PathBuf::from).filter(|p| p.is_dir() && !crate::paths::is_network_path(&p.to_string_lossy()));
    let account = agent_status::session_transcript(id)
        .as_deref()
        .and_then(claude_account::dir_of_transcript)
        .unwrap_or_else(|| claude_account::read().active);
    claude_commands::list(cwd.as_deref(), Some(std::path::Path::new(&account)))
}
