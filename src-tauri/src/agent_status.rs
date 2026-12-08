//! Estado do Claude Code de cada aba (pensando, trabalhando, esperando, bloqueado, pronto).
//!
//! A aba do Claude roda o `claude` com `--settings <hooks.json>`. Esses hooks gravam o estado
//! num arquivo por sessão, cujo caminho vem na variável `TERMO_AGENT_STATUS` que o PTY define.
//! Um vigia por sessão olha a data do arquivo e manda o estado novo ao frontend.
//!
//! Os hooks rodam no Git Bash (é o que o Claude Code usa no Windows) e não escrevem nada na
//! saída padrão: no `UserPromptSubmit` a saída viraria contexto da conversa.

use std::fs;
use std::path::PathBuf;
use std::sync::OnceLock;
use std::thread;
use std::time::{Duration, SystemTime};

use serde::Serialize;

/// Variável que leva o caminho do arquivo de estado para o processo e seus hooks.
pub const ENV_VAR: &str = "TERMO_AGENT_STATUS";
const POLL: Duration = Duration::from_millis(250);

#[derive(Clone, Copy, Debug, PartialEq, Eq, Serialize)]
#[serde(rename_all = "camelCase")]
pub enum AgentState {
    /// O Claude abriu e espera o primeiro pedido.
    Idle,
    Thinking,
    Working,
    /// Fez uma pergunta com opções (`AskUserQuestion`) e espera a resposta.
    Waiting,
    /// Pede permissão para usar uma ferramenta.
    Blocked,
    Done,
    /// O Claude saiu; a aba volta a ser um shell comum.
    Off,
}

/// Pasta deste processo do Termo (duas janelas do app não misturam as sessões).
pub fn dir() -> PathBuf {
    std::env::temp_dir().join("termo-agent").join(std::process::id().to_string())
}

/// Arquivo de estado da sessão `id`.
pub fn state_file(id: u32) -> PathBuf {
    dir().join(format!("{id}.state"))
}

/// Valor de `TERMO_AGENT_STATUS` para a sessão `id`, com barras normais para o Git Bash.
pub fn env_value(id: u32) -> String {
    state_file(id).to_string_lossy().replace('\\', "/")
}

/// Arquivo onde o `SessionStart` grava o JSON de entrada do hook (traz o `session_id` da conversa).
pub fn session_file(id: u32) -> PathBuf {
    dir().join(format!("{id}.state.session"))
}

/// Id da conversa do Claude Code que roda na aba `id` (o mesmo do coord); `None` antes de ela começar.
/// Muda a cada `/clear` ou `--resume`, porque o `SessionStart` roda de novo.
pub fn session_id(id: u32) -> Option<String> {
    parse_session(&fs::read_to_string(session_file(id)).ok()?)
}

/// `transcript_path` do `SessionStart` da aba `id` (diz em que pasta de configuração, ou seja, em que conta, o
/// Claude roda).
pub fn session_transcript(id: u32) -> Option<String> {
    let v: serde_json::Value = serde_json::from_str(fs::read_to_string(session_file(id)).ok()?.trim()).ok()?;
    Some(v.get("transcript_path")?.as_str()?.to_string())
}

/// Pasta em que a conversa da aba `id` começou (`cwd` do `SessionStart`).
pub fn session_cwd(id: u32) -> Option<String> {
    let v: serde_json::Value = serde_json::from_str(fs::read_to_string(session_file(id)).ok()?.trim()).ok()?;
    Some(v.get("cwd")?.as_str()?.to_string())
}

/// Estado gravado pelo último hook da aba `id` (`thinking`, `done`...); a notificação (JSON) vira `notification`.
pub fn raw_state(id: u32) -> Option<String> {
    let text = fs::read_to_string(state_file(id)).ok()?;
    let t = text.trim();
    Some(if t.starts_with('{') { "notification".to_string() } else { t.to_string() })
}

fn parse_session(text: &str) -> Option<String> {
    let v: serde_json::Value = serde_json::from_str(text.trim()).ok()?;
    let sid = v.get("session_id")?.as_str()?.trim();
    // Só o formato de id (letras, números e hífens): o valor vira chave de busca no painel do coord.
    (!sid.is_empty() && sid.len() <= 64 && sid.chars().all(|c| c.is_ascii_alphanumeric() || c == '-'))
        .then(|| sid.to_string())
}

/// Escreve (uma vez por processo) o `hooks.json` passado ao `claude --settings`.
pub fn settings_file() -> Option<PathBuf> {
    static FILE: OnceLock<Option<PathBuf>> = OnceLock::new();
    FILE.get_or_init(|| {
        let path = dir().join("hooks.json");
        fs::create_dir_all(dir()).ok()?;
        fs::write(&path, hooks_json()).ok()?;
        Some(path)
    })
    .clone()
}

/// Comando de um hook: grava `state` no arquivo da sessão. Fora do Termo não faz nada.
fn write_cmd(state: &str) -> String {
    format!("[ -n \"${ENV_VAR}\" ] && printf {state} > \"${ENV_VAR}\"; exit 0")
}

/// `PreToolUse`: uma pergunta com opções (`AskUserQuestion`) espera a pessoa; as outras ferramentas trabalham.
/// O nome da ferramenta vem no JSON da entrada (compacto, sem espaço depois dos dois-pontos).
fn pre_tool_cmd() -> String {
    format!(
        "[ -n \"${ENV_VAR}\" ] && {{ grep -q '\"tool_name\": *\"AskUserQuestion\"' && s=waiting || s=working; printf $s > \"${ENV_VAR}\"; }}; exit 0"
    )
}

/// Hooks do Claude Code. A notificação grava o JSON inteiro para dar para separar o pedido de
/// permissão do aviso de ociosidade.
pub fn hooks_json() -> String {
    let notify = format!("[ -n \"${ENV_VAR}\" ] && cat > \"${ENV_VAR}\"; exit 0");
    let events = [
        ("SessionStart", write_cmd("idle")),
        ("UserPromptSubmit", write_cmd("thinking")),
        ("PreToolUse", pre_tool_cmd()),
        ("PostToolUse", write_cmd("thinking")),
        ("PermissionRequest", write_cmd("blocked")),
        ("Notification", notify),
        ("Stop", write_cmd("done")),
        ("SessionEnd", write_cmd("off")),
    ];
    let mut hooks: serde_json::Map<String, serde_json::Value> = events
        .into_iter()
        .map(|(event, command)| {
            (event.to_string(), serde_json::json!([{ "hooks": [{ "type": "command", "command": command }] }]))
        })
        .collect();
    // No início da sessão o Claude fica sabendo do `termo` (nome da aba, outras abas).
    if let Some(start) = hooks.get_mut("SessionStart").and_then(|v| v[0]["hooks"].as_array_mut()) {
        start.push(serde_json::json!({ "type": "command", "command": termo_context_cmd() }));
        // E grava o `session_id` para o card da aba achar o plano da sessão no coord.
        let save = format!("[ -n \"${ENV_VAR}\" ] && cat > \"${ENV_VAR}.session\"; exit 0");
        start.push(serde_json::json!({ "type": "command", "command": save }));
    }
    let mut settings = serde_json::json!({ "hooks": hooks });
    // A bateria de uso lê os limites que o Claude Code passa ao `statusLine` (veja usage.rs).
    // Quem já tem uma linha de status própria continua vendo ela: o nosso comando grava e passa adiante.
    if let Some(line) = crate::usage::statusline_setting() {
        settings["statusLine"] = line;
    }
    settings.to_string()
}

/// O que o Claude da aba fica sabendo ao abrir: o `termo` está no PATH do terminal e nomeia a aba.
pub const TERMO_CONTEXT: &str = concat!(
    "Você está numa aba do Termo, o terminal desta pessoa. O comando `termo` (já no PATH) controla o Termo. ",
    "Dê nome a esta aba com `termo title \"<texto curto>\"` para mostrar o que está fazendo: ao começar uma tarefa ",
    "e quando mudar de etapa (ex.: \"API: rodando testes\", \"Migração: esperando revisão\"); use até ~40 caracteres, ",
    "sem informação sensível. Ao terminar, deixe um nome que resuma o resultado ou rode `termo title --clear`. ",
    "`termo tabs` lista as abas com número e nome: use os nomes para se referir às outras sessões e processos. ",
    "`termo send --tab <nome|número> <texto>` escreve numa aba, `termo run <comando>` abre uma aba rodando um ",
    "comando e `termo help` mostra o resto. ",
    "As abas que você abre (`termo run`, `termo open`, `termo claude`) entram ao lado desta e no grupo dela. ",
    "Agrupe-as por assunto: passe `--grupo \"<assunto curto>\"` antes do comando (ex.: ",
    "`termo run --grupo \"API\" bun dev`); o mesmo nome junta as abas no mesmo grupo, criado se não existir. ",
    "Esta aba também tem uma nota, que aparece na lateral do Termo: em tarefas longas, registre o progresso com ",
    "`termo nota --add \"<linha curta>\"` ao concluir cada etapa (decisões, o que falta, onde parou) e, ao terminar, ",
    "troque tudo por um resumo com `termo nota \"<resumo>\"`. `termo nota` sem texto mostra a nota atual."
);

/// Hook do `SessionStart` que entrega [`TERMO_CONTEXT`] como contexto extra. Só dentro do Termo.
fn termo_context_cmd() -> String {
    let out = serde_json::json!({
        "hookSpecificOutput": { "hookEventName": "SessionStart", "additionalContext": TERMO_CONTEXT }
    })
    .to_string();
    format!("[ -n \"$TERMO_PTY\" ] && printf '%s' '{}'; exit 0", out.replace('\'', r"'\''"))
}

/// O que um hook gravou no arquivo de estado.
#[derive(Clone, Copy, Debug, PartialEq, Eq)]
pub enum Hook {
    State(AgentState),
    /// Aviso de ociosidade do Claude Code (`idle_prompt`): uns 60 s sem nada depois do fim do turno.
    IdlePrompt,
}

/// Lê o conteúdo gravado por um hook. `None` quando não dá para entender (arquivo pela metade).
pub fn parse(content: &str) -> Option<Hook> {
    let text = content.trim();
    if text.starts_with('{') {
        let v: serde_json::Value = serde_json::from_str(text).ok()?;
        let kind = v.get("notification_type").and_then(|k| k.as_str()).unwrap_or("");
        let message = v.get("message").and_then(|m| m.as_str()).unwrap_or("").to_lowercase();
        return Some(if kind == "permission_prompt" || message.contains("permission") {
            Hook::State(AgentState::Blocked)
        } else {
            Hook::IdlePrompt
        });
    }
    Some(Hook::State(match text {
        "idle" => AgentState::Idle,
        "thinking" => AgentState::Thinking,
        "working" => AgentState::Working,
        "waiting" => AgentState::Waiting,
        "blocked" => AgentState::Blocked,
        "done" => AgentState::Done,
        "off" => AgentState::Off,
        _ => return None,
    }))
}

/// Estado depois do hook, sabendo o anterior. `None`: nada muda.
///
/// O aviso de ociosidade chega depois do `Stop`, então não apaga o "terminou" nem o "pronto". Depois de
/// pensando, trabalhando ou pedindo permissão ele quer dizer que o turno foi interrompido (Esc ou permissão
/// recusada, casos em que o `Stop` não roda): o Claude está parado, esperando o próximo pedido.
pub fn next(prev: Option<AgentState>, hook: Hook) -> Option<AgentState> {
    match hook {
        Hook::State(state) => Some(state),
        Hook::IdlePrompt => match prev {
            Some(AgentState::Thinking | AgentState::Working | AgentState::Blocked) => Some(AgentState::Idle),
            _ => None,
        },
    }
}

/// Vigia o arquivo de estado da sessão até `closed()` dar verdadeiro. Chama `emit` a cada hook que
/// muda ou repete o estado (o frontend pode ter trocado o estado na tecla, e um segundo pedido de
/// permissão seguido precisa chegar de novo) e apaga o arquivo no fim.
pub fn watch<C, F>(id: u32, closed: C, emit: F) -> std::io::Result<()>
where
    C: Fn() -> bool + Send + 'static,
    F: Fn(AgentState) + Send + 'static,
{
    let file = state_file(id);
    let _ = fs::remove_file(&file);
    thread::Builder::new().name(format!("pty-{id}-agent")).spawn(move || {
        let mut seen: Option<SystemTime> = None;
        let mut last: Option<AgentState> = None;
        while !closed() {
            thread::sleep(POLL);
            let Ok(modified) = fs::metadata(&file).and_then(|m| m.modified()) else { continue };
            if seen == Some(modified) {
                continue;
            }
            // Sem entender (o hook ainda escrevia), tenta de novo na próxima volta.
            let Some(hook) = fs::read_to_string(&file).ok().as_deref().and_then(parse) else { continue };
            seen = Some(modified);
            if let Some(state) = next(last, hook) {
                last = Some(state);
                emit(state);
            }
        }
        let _ = fs::remove_file(&file);
        let _ = fs::remove_file(crate::usage::line_file(id));
    })?;
    Ok(())
}

#[cfg(test)]
mod tests {
    use super::*;
    use std::sync::atomic::{AtomicBool, Ordering};
    use std::sync::Arc;

    #[test]
    fn parses_plain_states() {
        assert_eq!(parse("thinking\n"), Some(Hook::State(AgentState::Thinking)));
        assert_eq!(parse("done"), Some(Hook::State(AgentState::Done)));
        assert_eq!(parse("waiting"), Some(Hook::State(AgentState::Waiting)));
        assert_eq!(parse("off"), Some(Hook::State(AgentState::Off)));
        assert_eq!(parse(""), None);
        assert_eq!(parse("thin"), None);
    }

    #[test]
    fn notification_splits_permission_from_idle() {
        let perm = r#"{"hook_event_name":"Notification","message":"Claude needs your permission to use Bash","notification_type":"permission_prompt"}"#;
        let idle = r#"{"hook_event_name":"Notification","message":"Claude is waiting for your input","notification_type":"idle_prompt"}"#;
        let old = r#"{"hook_event_name":"Notification","message":"Claude needs your permission to use Edit"}"#;
        assert_eq!(parse(perm), Some(Hook::State(AgentState::Blocked)));
        assert_eq!(parse(idle), Some(Hook::IdlePrompt));
        assert_eq!(parse(old), Some(Hook::State(AgentState::Blocked)));
        assert_eq!(parse(r#"{"message":"#), None);
    }

    #[test]
    fn idle_prompt_keeps_done_and_ends_interrupted_turns() {
        use AgentState::*;
        // Depois do fim do turno, o aviso não apaga o "terminou" nem o "pronto".
        for prev in [None, Some(Idle), Some(Done), Some(Waiting), Some(Off)] {
            assert_eq!(next(prev, Hook::IdlePrompt), None, "{prev:?}");
        }
        // Turno interrompido (Esc, permissão recusada): o Stop não roda, o aviso põe o Claude parado.
        for prev in [Thinking, Working, Blocked] {
            assert_eq!(next(Some(prev), Hook::IdlePrompt), Some(Idle), "{prev:?}");
        }
        assert_eq!(next(Some(Blocked), Hook::State(Blocked)), Some(Blocked));
    }

    #[test]
    fn pre_tool_use_tells_questions_from_work() {
        let v: serde_json::Value = serde_json::from_str(&hooks_json()).unwrap();
        let cmd = v["hooks"]["PreToolUse"][0]["hooks"][0]["command"].as_str().unwrap();
        let dir = std::env::temp_dir();
        let Some(bash) = git_bash() else {
            eprintln!("sem bash: teste do PreToolUse pulado");
            return;
        };
        for (input, want) in [
            (r#"{"hook_event_name":"PreToolUse","tool_name":"AskUserQuestion","tool_input":{}}"#, "waiting"),
            (r#"{"hook_event_name":"PreToolUse","tool_name":"Bash","tool_input":{"command":"ls"}}"#, "working"),
            // O nome só no texto da ferramenta (escapado dentro do JSON) não conta.
            (r#"{"tool_name":"Edit","tool_input":{"new_string":"\"tool_name\":\"AskUserQuestion\""}}"#, "working"),
        ] {
            let file = dir.join(format!("termo-pretool-{}.state", std::process::id()));
            let mut child = std::process::Command::new(&bash)
                .args(["-c", cmd])
                .env(ENV_VAR, file.to_string_lossy().replace('\\', "/"))
                .stdin(std::process::Stdio::piped())
                .spawn()
                .unwrap();
            use std::io::Write;
            child.stdin.take().unwrap().write_all(input.as_bytes()).unwrap();
            assert!(child.wait().unwrap().success());
            assert_eq!(fs::read_to_string(&file).unwrap(), want, "{input}");
            let _ = fs::remove_file(&file);
        }
    }

    /// Bash para rodar os hooks no teste: o Git Bash no Windows (achado pelo `git --exec-path`, como
    /// o Claude Code acha), o do sistema fora dele. `None`: pula o teste.
    fn git_bash() -> Option<PathBuf> {
        if !cfg!(windows) {
            return Some(PathBuf::from("/bin/bash")).filter(|p| p.exists());
        }
        let out = std::process::Command::new("git").arg("--exec-path").output().ok()?;
        // .../Git/mingw64/libexec/git-core -> .../Git/bin/bash.exe
        let core = PathBuf::from(String::from_utf8(out.stdout).ok()?.trim());
        Some(core.ancestors().nth(3)?.join("bin").join("bash.exe")).filter(|p| p.exists())
    }

    #[test]
    fn hooks_are_silent_and_guarded() {
        let v: serde_json::Value = serde_json::from_str(&hooks_json()).unwrap();
        let hooks = v["hooks"].as_object().unwrap();
        for event in ["UserPromptSubmit", "PreToolUse", "PostToolUse", "Notification", "Stop", "SessionEnd"] {
            let cmd = hooks[event][0]["hooks"][0]["command"].as_str().unwrap();
            assert!(cmd.starts_with("[ -n \"$TERMO_AGENT_STATUS\" ]"), "{event}: {cmd}");
            assert!(cmd.ends_with("exit 0"), "{event}: {cmd}");
            assert!(cmd.contains("> \"$TERMO_AGENT_STATUS\""), "{event}: {cmd}");
        }
    }

    #[test]
    fn session_start_tells_claude_about_termo() {
        let v: serde_json::Value = serde_json::from_str(&hooks_json()).unwrap();
        let cmd = v["hooks"]["SessionStart"][0]["hooks"][1]["command"].as_str().unwrap();
        assert!(cmd.starts_with("[ -n \"$TERMO_PTY\" ] && printf '%s' '{"), "{cmd}");
        assert!(cmd.ends_with("'; exit 0"), "{cmd}");
        // O JSON vai entre aspas simples do bash: nenhuma aspa simples solta dentro dele.
        let json = cmd.trim_start_matches("[ -n \"$TERMO_PTY\" ] && printf '%s' '").trim_end_matches("'; exit 0");
        let parsed: serde_json::Value = serde_json::from_str(&json.replace(r"'\''", "'")).unwrap();
        assert_eq!(parsed["hookSpecificOutput"]["hookEventName"], "SessionStart");
        assert!(parsed["hookSpecificOutput"]["additionalContext"].as_str().unwrap().contains("termo title"));
    }

    #[test]
    fn session_start_saves_the_session_id() {
        let v: serde_json::Value = serde_json::from_str(&hooks_json()).unwrap();
        let cmd = v["hooks"]["SessionStart"][0]["hooks"][2]["command"].as_str().unwrap();
        assert_eq!(cmd, "[ -n \"$TERMO_AGENT_STATUS\" ] && cat > \"$TERMO_AGENT_STATUS.session\"; exit 0");
        let ok = r#"{"session_id":"25bec787-6869-4514-9a2a-75f880f21ca8","hook_event_name":"SessionStart"}"#;
        assert_eq!(parse_session(ok).as_deref(), Some("25bec787-6869-4514-9a2a-75f880f21ca8"));
        assert_eq!(parse_session(r#"{"session_id":"../x"}"#), None);
        assert_eq!(parse_session(r#"{"session_id":"#), None);
        assert_eq!(parse_session("{}"), None);
        assert!(session_file(3).to_string_lossy().ends_with("3.state.session"));
    }

    #[test]
    fn watcher_reports_each_hook() {
        let id = 900_000 + std::process::id() % 1000;
        fs::create_dir_all(dir()).unwrap();
        let closed = Arc::new(AtomicBool::new(false));
        let (tx, rx) = std::sync::mpsc::channel();
        let flag = closed.clone();
        watch(id, move || flag.load(Ordering::Relaxed), move |s| tx.send(s).unwrap()).unwrap();
        fs::write(state_file(id), "working").unwrap();
        assert_eq!(rx.recv_timeout(Duration::from_secs(3)).unwrap(), AgentState::Working);
        thread::sleep(Duration::from_millis(50));
        fs::write(state_file(id), "done").unwrap();
        assert_eq!(rx.recv_timeout(Duration::from_secs(3)).unwrap(), AgentState::Done);
        // O aviso de ociosidade depois do fim não muda nada.
        thread::sleep(Duration::from_millis(50));
        fs::write(state_file(id), r#"{"notification_type":"idle_prompt","message":"Claude is waiting for your input"}"#)
            .unwrap();
        assert!(rx.recv_timeout(POLL * 4).is_err());
        closed.store(true, Ordering::Relaxed);
        thread::sleep(POLL * 2);
        assert!(!state_file(id).exists());
    }

    #[test]
    fn env_value_uses_forward_slashes() {
        assert!(!env_value(7).contains('\\'));
        assert!(env_value(7).ends_with("/7.state"));
    }
}
