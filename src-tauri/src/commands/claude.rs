//! Agentes, situação e uso do Claude Code (agents.rs, agent_status.rs, usage.rs).

use crate::{agent_status, agents, usage};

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
