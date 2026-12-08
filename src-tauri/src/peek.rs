//! Resumo de uma sessão do Claude Code para o painel de Sessões: o último pedido, a última resposta e os
//! arquivos que ela editou (lidos da conversa em `~/.claude/projects/<pasta>/<id>.jsonl`), mais o nome de
//! recado e a situação que o Claude Code grava em `~/.claude/sessions/<pid>.json`.
//!
//! A conversa só cresce: cada leitura continua de onde a anterior parou, então reler a cada poucos segundos
//! custa só o trecho novo.

use std::collections::{BTreeSet, HashMap, VecDeque};
use std::fs;
use std::io::{Read, Seek, SeekFrom};
use std::path::{Path, PathBuf};
use std::sync::{Mutex, OnceLock};

use serde::Serialize;
use serde_json::Value;

/// Tamanho máximo do texto devolvido (pedido e resposta): o cartão mostra poucas linhas.
const MAX_TEXT: usize = 4000;
/// Texto de cada marca da linha do tempo (só a dica ao parar o mouse).
const MAX_EVENT_TEXT: usize = 160;
/// Marcas guardadas por sessão: a linha do tempo mostra só as últimas horas.
const MAX_EVENTS: usize = 400;

/// Marca da linha do tempo: um pedido da pessoa, uma entrega (a última resposta do turno) ou um commit.
#[derive(Debug, Clone, PartialEq, Serialize)]
pub struct PeekEvent {
    /// `prompt`, `reply` ou `commit`.
    pub kind: &'static str,
    pub at: String,
    /// O começo do pedido ou da resposta; no commit, `hash mensagem`.
    pub text: String,
}

#[derive(Debug, Clone, Default, PartialEq, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct SessionPeek {
    pub last_prompt: Option<String>,
    pub last_prompt_at: Option<String>,
    pub last_reply: Option<String>,
    pub last_reply_at: Option<String>,
    /// Caminhos absolutos dos arquivos que a sessão criou ou editou (Edit, Write, NotebookEdit).
    pub files: Vec<String>,
    /// Nome para mandar recado (ex.: `termo-48`), quando a sessão está viva.
    pub name: Option<String>,
    /// `idle`, `busy` ou `waiting`, como o Claude Code grava.
    pub status: Option<String>,
    /// Pedidos, entregas e commits, do mais velho para o mais novo.
    pub events: Vec<PeekEvent>,
}

#[derive(Default)]
struct Parsed {
    offset: u64,
    /// Linha incompleta no fim da última leitura (o Claude ainda estava escrevendo).
    rest: String,
    last_prompt: Option<(String, Option<String>)>,
    last_reply: Option<(String, Option<String>)>,
    files: BTreeSet<String>,
    events: VecDeque<PeekEvent>,
    /// `git commit` pedidos ao shell que ainda esperam o resultado: id da ferramenta → comando.
    commits: HashMap<String, String>,
}

fn cache() -> &'static Mutex<HashMap<PathBuf, Parsed>> {
    static CACHE: OnceLock<Mutex<HashMap<PathBuf, Parsed>>> = OnceLock::new();
    CACHE.get_or_init(Default::default)
}

fn claude_dir() -> Option<PathBuf> {
    dirs::home_dir().map(|h| h.join(".claude"))
}

/// Pasta da conversa: o Claude Code troca tudo o que não é letra ou número por `-` (`D:\a\b` → `D--a-b`).
pub fn project_slug(cwd: &str) -> String {
    cwd.chars().map(|c| if c.is_ascii_alphanumeric() { c } else { '-' }).collect()
}

/// Id de sessão aceito: só letras, números e hífens (o valor vira nome de arquivo).
fn valid_id(id: &str) -> bool {
    !id.is_empty() && id.len() <= 64 && id.chars().all(|c| c.is_ascii_alphanumeric() || c == '-')
}

fn transcript(root: &Path, id: &str, cwd: Option<&str>) -> Option<PathBuf> {
    let projects = root.join("projects");
    if let Some(cwd) = cwd {
        let f = projects.join(project_slug(cwd)).join(format!("{id}.jsonl"));
        if f.is_file() {
            return Some(f);
        }
    }
    // A pasta da aba pode não ser a pasta em que o claude começou: procura em todos os projetos.
    fs::read_dir(&projects)
        .ok()?
        .flatten()
        .map(|d| d.path().join(format!("{id}.jsonl")))
        .find(|f| f.is_file())
}

fn clip(text: &str) -> String {
    let t = text.trim();
    if t.len() <= MAX_TEXT {
        return t.to_string();
    }
    let mut end = MAX_TEXT;
    while !t.is_char_boundary(end) {
        end -= 1;
    }
    format!("{}…", &t[..end])
}

fn short(text: &str) -> String {
    let t = text.split_whitespace().collect::<Vec<_>>().join(" ");
    if t.chars().count() <= MAX_EVENT_TEXT {
        return t;
    }
    format!("{}…", t.chars().take(MAX_EVENT_TEXT).collect::<String>())
}

/// `git commit` de verdade num comando do shell: um dos comandos da linha (separados por `&&`, `;`, `|`...) é
/// `git [-C pasta] [-c chave=valor] commit`, sem `--dry-run`. Um `grep "git commit"` não conta.
fn is_commit(command: &str) -> bool {
    command.split(['&', ';', '|', '\n', '(', ')']).any(|part| {
        let mut words = part.split_whitespace();
        if words.next() != Some("git") {
            return false;
        }
        while let Some(w) = words.next() {
            match w {
                "-C" | "-c" => {
                    words.next();
                }
                w if w.starts_with('-') => {}
                "commit" => return !part.contains("--dry-run"),
                _ => return false,
            }
        }
        false
    })
}

/// Commit criado, pela saída do git: `[master 1a2b3c4] mensagem` vira `1a2b3c4 mensagem`.
fn commit_line(output: &str) -> Option<String> {
    output.lines().find_map(|line| {
        let inner = line.trim().strip_prefix('[')?;
        let (head, msg) = inner.split_once("] ")?;
        let hash = head.split_whitespace().last()?;
        (hash.len() >= 7 && hash.chars().all(|c| c.is_ascii_hexdigit())).then(|| format!("{hash} {}", msg.trim()))
    })
}

/// Primeira linha no formato do `git log --oneline` (`1a2b3c4 mensagem`), para commits com `-q`.
fn oneline(output: &str) -> Option<String> {
    output.lines().find_map(|line| {
        let (hash, msg) = line.trim().split_once(' ')?;
        (hash.len() >= 7 && hash.len() <= 40 && hash.chars().all(|c| c.is_ascii_hexdigit()))
            .then(|| format!("{hash} {}", msg.trim()))
    })
}

/// Mensagem do `-m "..."` do comando, quando a saída não diz o hash.
fn commit_message(command: &str) -> Option<String> {
    let rest = &command[command.find("git commit")?..];
    let at = rest.find(" -m ").map(|i| i + 4).or_else(|| rest.find(" -am ").map(|i| i + 5))?;
    let rest = rest[at..].trim_start();
    let quote = rest.chars().next().filter(|c| *c == '"' || *c == '\'')?;
    let body = &rest[1..];
    let end = body.find(quote).unwrap_or(body.len());
    let msg = body[..end].lines().next()?.trim();
    // `-m "$(cat <<EOF ...)"` ou `$(git log ...)`: o texto é um comando, não a mensagem.
    (!msg.is_empty() && !msg.starts_with('$')).then(|| msg.to_string())
}

/// Texto de um resultado de ferramenta (string ou lista de partes de texto).
fn result_text(part: &Value) -> String {
    match part.get("content") {
        Some(Value::String(s)) => s.clone(),
        Some(Value::Array(items)) => items
            .iter()
            .filter_map(|i| i.get("text").and_then(Value::as_str))
            .collect::<Vec<_>>()
            .join("\n"),
        _ => String::new(),
    }
}

/// Texto de um pedido da pessoa; `None` para resultados de ferramenta, lembretes e comandos (começam com `<`).
fn prompt_text(entry: &Value) -> Option<String> {
    if entry.get("isMeta").and_then(Value::as_bool) == Some(true) || entry.get("toolUseResult").is_some() {
        return None;
    }
    let content = entry.get("message")?.get("content")?;
    let text = match content {
        Value::String(s) => s.clone(),
        Value::Array(parts) => parts
            .iter()
            .filter(|p| p.get("type").and_then(Value::as_str) == Some("text"))
            .filter_map(|p| p.get("text").and_then(Value::as_str))
            .collect::<Vec<_>>()
            .join("\n"),
        _ => return None,
    };
    let t = text.trim();
    (!t.is_empty() && !t.starts_with('<')).then(|| t.to_string())
}

impl Parsed {
    fn line(&mut self, line: &str) {
        // Só as linhas que interessam viram JSON: a conversa tem muitos resultados de ferramenta grandes.
        if !line.contains("\"type\":\"user\"") && !line.contains("\"type\":\"assistant\"") {
            return;
        }
        let Ok(entry) = serde_json::from_str::<Value>(line) else { return };
        if entry.get("isSidechain").and_then(Value::as_bool) == Some(true) {
            return;
        }
        let at = entry.get("timestamp").and_then(Value::as_str).map(str::to_string);
        match entry.get("type").and_then(Value::as_str) {
            Some("user") => {
                if let Some(text) = prompt_text(&entry) {
                    if let Some(at) = &at {
                        self.push("prompt", at, short(&text));
                    }
                    self.last_prompt = Some((text, at));
                    return;
                }
                if self.commits.is_empty() {
                    return;
                }
                let parts = entry.get("message").and_then(|m| m.get("content")).and_then(Value::as_array);
                for part in parts.into_iter().flatten() {
                    let Some(id) = part.get("tool_use_id").and_then(Value::as_str) else { continue };
                    let Some(command) = self.commits.remove(id) else { continue };
                    if part.get("is_error").and_then(Value::as_bool) == Some(true) {
                        continue;
                    }
                    let output = result_text(part);
                    let text = commit_line(&output)
                        .or_else(|| oneline(&output))
                        .or_else(|| commit_message(&command))
                        .unwrap_or_else(|| "commit".to_string());
                    if let Some(at) = &at {
                        self.push("commit", at, short(&text));
                    }
                }
            }
            Some("assistant") => {
                let Some(parts) = entry.get("message").and_then(|m| m.get("content")).and_then(Value::as_array) else {
                    return;
                };
                let mut text = Vec::new();
                for p in parts {
                    match p.get("type").and_then(Value::as_str) {
                        Some("text") => text.extend(p.get("text").and_then(Value::as_str)),
                        Some("tool_use") => {
                            let name = p.get("name").and_then(Value::as_str).unwrap_or("");
                            if matches!(name, "Edit" | "Write" | "MultiEdit" | "NotebookEdit") {
                                let input = p.get("input");
                                let path = input
                                    .and_then(|i| i.get("file_path").or_else(|| i.get("notebook_path")))
                                    .and_then(Value::as_str);
                                if let Some(path) = path {
                                    self.files.insert(path.to_string());
                                }
                            }
                            if matches!(name, "Bash" | "PowerShell") {
                                let command = p.get("input").and_then(|i| i.get("command")).and_then(Value::as_str);
                                if let (Some(command), Some(id)) = (command, p.get("id").and_then(Value::as_str)) {
                                    if is_commit(command) {
                                        self.commits.insert(id.to_string(), command.to_string());
                                    }
                                }
                            }
                        }
                        _ => {}
                    }
                }
                let text = text.join("\n");
                if !text.trim().is_empty() {
                    if let Some(at) = &at {
                        // Várias respostas no mesmo turno: a entrega é a última.
                        if self.events.back().is_some_and(|e| e.kind == "reply") {
                            self.events.pop_back();
                        }
                        self.push("reply", at, short(&text));
                    }
                    self.last_reply = Some((text, at));
                }
            }
            _ => {}
        }
    }

    fn push(&mut self, kind: &'static str, at: &str, text: String) {
        if self.events.len() == MAX_EVENTS {
            self.events.pop_front();
        }
        self.events.push_back(PeekEvent { kind, at: at.to_string(), text });
    }

    /// Junta um pedaço novo da conversa; a última linha sem `\n` espera a próxima leitura.
    fn feed(&mut self, chunk: &str) {
        let mut buf = std::mem::take(&mut self.rest);
        buf.push_str(chunk);
        let complete = buf.rfind('\n').map_or(0, |i| i + 1);
        for line in buf[..complete].lines() {
            self.line(line);
        }
        self.rest = buf[complete..].to_string();
    }

    fn peek(&self) -> SessionPeek {
        SessionPeek {
            last_prompt: self.last_prompt.as_ref().map(|(t, _)| clip(t)),
            last_prompt_at: self.last_prompt.as_ref().and_then(|(_, at)| at.clone()),
            last_reply: self.last_reply.as_ref().map(|(t, _)| clip(t)),
            last_reply_at: self.last_reply.as_ref().and_then(|(_, at)| at.clone()),
            files: self.files.iter().cloned().collect(),
            name: None,
            status: None,
            events: self.events.iter().cloned().collect(),
        }
    }
}

/// Última resposta da conversa e quando veio, para levar o resumo de uma sessão a outra conta (claude_account.rs).
pub fn last_reply(path: &Path) -> Option<(String, Option<String>)> {
    let p = read_transcript(path)?;
    Some((p.last_reply?, p.last_reply_at))
}

/// Lê o que a conversa ganhou desde a última vez (ou do começo, se o arquivo encolheu).
fn read_transcript(path: &Path) -> Option<SessionPeek> {
    let mut file = fs::File::open(path).ok()?;
    let len = file.metadata().ok()?.len();
    let mut map = cache().lock().ok()?;
    let parsed = map.entry(path.to_path_buf()).or_default();
    if len < parsed.offset {
        *parsed = Parsed::default();
    }
    if len > parsed.offset {
        file.seek(SeekFrom::Start(parsed.offset)).ok()?;
        let mut bytes = Vec::with_capacity((len - parsed.offset) as usize);
        file.by_ref().take(len - parsed.offset).read_to_end(&mut bytes).ok()?;
        parsed.offset += bytes.len() as u64;
        parsed.feed(&String::from_utf8_lossy(&bytes));
    }
    Some(parsed.peek())
}

/// Nome de recado e situação da sessão viva com esse id (arquivos `~/.claude/sessions/<pid>.json`).
fn live_info(root: &Path, id: &str) -> Option<(Option<String>, Option<String>)> {
    for entry in fs::read_dir(root.join("sessions")).ok()?.flatten() {
        let path = entry.path();
        if path.extension().and_then(|e| e.to_str()) != Some("json") {
            continue;
        }
        let Ok(text) = fs::read_to_string(&path) else { continue };
        let Ok(v) = serde_json::from_str::<Value>(&text) else { continue };
        if v.get("sessionId").and_then(Value::as_str) == Some(id) {
            let get = |k: &str| v.get(k).and_then(Value::as_str).map(str::to_string);
            return Some((get("name"), get("status")));
        }
    }
    None
}

/// Sessão viva do Claude Code, como o Claude Code grava em `~/.claude/sessions/<pid>.json`.
#[derive(Debug, Clone, PartialEq, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct LiveSession {
    pub session_id: String,
    /// Nome de recado (ex.: `termo-48`).
    pub name: Option<String>,
    pub status: Option<String>,
    pub cwd: Option<String>,
}

fn parse_live(text: &str) -> Option<LiveSession> {
    let v: Value = serde_json::from_str(text).ok()?;
    let get = |k: &str| v.get(k).and_then(Value::as_str).map(str::to_string);
    let session_id = get("sessionId").filter(|id| valid_id(id))?;
    Some(LiveSession { session_id, name: get("name"), status: get("status"), cwd: get("cwd") })
}

/// Sessões vivas, para os links de sessão (id curto e nome de recado viram links para a aba).
pub fn live_sessions() -> Vec<LiveSession> {
    let Some(root) = claude_dir() else { return Vec::new() };
    let Ok(dir) = fs::read_dir(root.join("sessions")) else { return Vec::new() };
    dir.flatten()
        .map(|e| e.path())
        .filter(|p| p.extension().and_then(|e| e.to_str()) == Some("json"))
        .filter_map(|p| fs::read_to_string(p).ok())
        .filter_map(|t| parse_live(&t))
        .collect()
}

pub fn peek(id: &str, cwd: Option<&str>) -> Option<SessionPeek> {
    if !valid_id(id) {
        return None;
    }
    let root = claude_dir()?;
    let mut out = transcript(&root, id, cwd).and_then(|p| read_transcript(&p)).unwrap_or_default();
    if let Some((name, status)) = live_info(&root, id) {
        out.name = name;
        out.status = status;
    }
    Some(out)
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn slug_matches_claude_code() {
        assert_eq!(project_slug(r"D:\estudos\termo"), "D--estudos-termo");
        assert_eq!(project_slug(r"C:\a b\c.d"), "C--a-b-c-d");
    }

    #[test]
    fn rejects_ids_that_are_paths() {
        assert!(valid_id("2dc64448-de6c-4f06-a650-dd2605b2602c"));
        assert!(!valid_id("../x"));
        assert!(!valid_id(""));
    }

    #[test]
    fn keeps_last_prompt_reply_and_edited_files() {
        let mut p = Parsed::default();
        p.feed(concat!(
            r#"{"type":"user","message":{"content":"arruma a barra"},"timestamp":"2026-11-30T10:00:00Z"}"#,
            "\n",
            r#"{"type":"assistant","message":{"content":[{"type":"tool_use","name":"Edit","input":{"file_path":"D:\\p\\a.ts"}}]}}"#,
            "\n",
            r#"{"type":"user","message":{"content":[{"type":"tool_result","content":"ok"}]},"toolUseResult":{}}"#,
            "\n",
            r#"{"type":"user","isMeta":true,"message":{"content":"lembrete"}}"#,
            "\n",
            r#"{"type":"user","message":{"content":"<command-name>/commit</command-name>"}}"#,
            "\n",
            r#"{"type":"assistant","message":{"content":[{"type":"text","text":"Pronto. Não testei na tela."}]},"timestamp":"2026-11-30T10:05:00Z"}"#,
            "\n",
            r#"{"type":"assistant","isSidechain":true,"message":{"content":[{"type":"text","text":"subagente"}]}}"#,
            "\n",
        ));
        let out = p.peek();
        assert_eq!(out.last_prompt.as_deref(), Some("arruma a barra"));
        assert_eq!(out.last_prompt_at.as_deref(), Some("2026-11-30T10:00:00Z"));
        assert_eq!(out.last_reply.as_deref(), Some("Pronto. Não testei na tela."));
        assert_eq!(out.files, vec![r"D:\p\a.ts".to_string()]);
    }

    #[test]
    fn timeline_has_prompts_last_reply_of_the_turn_and_commits() {
        let mut p = Parsed::default();
        p.feed(concat!(
            r#"{"type":"user","message":{"content":"commita"},"timestamp":"2026-11-30T10:00:00Z"}"#,
            "\n",
            r#"{"type":"assistant","message":{"content":[{"type":"text","text":"Vou commitar."},{"type":"tool_use","id":"t1","name":"Bash","input":{"command":"git add a && git commit -m x"}}]},"timestamp":"2026-11-30T10:01:00Z"}"#,
            "\n",
            r#"{"type":"user","message":{"content":[{"type":"tool_result","tool_use_id":"t1","content":"[master 1a2b3c4] feat: barra\n 1 file changed"}]},"toolUseResult":{},"timestamp":"2026-11-30T10:02:00Z"}"#,
            "\n",
            r#"{"type":"assistant","message":{"content":[{"type":"tool_use","id":"t2","name":"Bash","input":{"command":"git commit -m y"}}]},"timestamp":"2026-11-30T10:03:00Z"}"#,
            "\n",
            r#"{"type":"user","message":{"content":[{"type":"tool_result","tool_use_id":"t2","is_error":true,"content":"recusado"}]},"toolUseResult":{},"timestamp":"2026-11-30T10:03:30Z"}"#,
            "\n",
            r#"{"type":"assistant","message":{"content":[{"type":"text","text":"Commitado."}]},"timestamp":"2026-11-30T10:04:00Z"}"#,
            "\n",
            r#"{"type":"assistant","message":{"content":[{"type":"text","text":"Pronto."}]},"timestamp":"2026-11-30T10:05:00Z"}"#,
            "\n",
        ));
        let events: Vec<_> = p.peek().events.into_iter().map(|e| (e.kind, e.text)).collect();
        assert_eq!(
            events,
            vec![
                ("prompt", "commita".to_string()),
                ("reply", "Vou commitar.".to_string()),
                ("commit", "1a2b3c4 feat: barra".to_string()),
                ("reply", "Pronto.".to_string()),
            ]
        );
    }

    #[test]
    fn reads_commit_line_from_git_output() {
        assert_eq!(commit_line("[master (root-commit) abc1234] init").as_deref(), Some("abc1234 init"));
        assert_eq!(commit_line("nothing to commit"), None);
        assert_eq!(commit_line("[aviso] nada"), None);
        assert_eq!(oneline("199aef6 feat: painel
5896a8a chore").as_deref(), Some("199aef6 feat: painel"));
        assert_eq!(oneline("ok tudo certo"), None);
        assert_eq!(
            commit_message(r#"git add a && git commit -q -m "feat: barra" && git log"#).as_deref(),
            Some("feat: barra")
        );
        assert_eq!(commit_message("git commit -F msg.txt"), None);
        assert_eq!(commit_message(r#"git commit --amend -m "$(git log -1 --format=%B)""#), None);
    }

    #[test]
    fn only_real_git_commits_count() {
        assert!(is_commit("cd /d/p && git add a b && git commit -q -m x"));
        assert!(is_commit("git -C D:/p commit -m x"));
        assert!(!is_commit(r#"grep -c "git commit" log.jsonl"#));
        assert!(!is_commit("git commit --dry-run"));
        assert!(!is_commit("git log --grep commit"));
    }

    #[test]
    fn waits_for_the_rest_of_a_cut_line() {
        let mut p = Parsed::default();
        let line = r#"{"type":"user","message":{"content":"oi"}}"#;
        p.feed(&line[..20]);
        assert_eq!(p.peek().last_prompt, None);
        p.feed(&format!("{}\n", &line[20..]));
        assert_eq!(p.peek().last_prompt.as_deref(), Some("oi"));
    }

    #[test]
    fn parses_live_session_file() {
        let s = parse_live(r#"{"pid":1,"sessionId":"2dc64448-de6c","cwd":"D:\t","name":"termo-9d","status":"busy"}"#).unwrap();
        assert_eq!(s.name.as_deref(), Some("termo-9d"));
        assert_eq!(s.cwd.as_deref(), Some(r"D:	"));
        assert!(parse_live(r#"{"sessionId":"../x"}"#).is_none());
        assert!(parse_live("lixo").is_none());
    }

    #[test]
    fn clip_respects_char_boundaries() {
        let long = "é".repeat(MAX_TEXT);
        assert!(clip(&long).ends_with('…'));
    }
}
