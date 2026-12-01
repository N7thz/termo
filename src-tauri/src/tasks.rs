//! Tarefas do `.vscode/tasks.json` do projeto: acha o arquivo a partir da pasta da aba, lê o JSONC
//! (comentários e vírgula sobrando) e devolve as tarefas já com os padrões do arquivo e as trocas do
//! Windows aplicadas. Quem monta o comando é o frontend (features/tasks), conforme o shell da aba.

use std::collections::BTreeMap;
use std::path::{Path, PathBuf};

use serde::Serialize;
use serde_json::{Map, Value};

const MAX_BYTES: u64 = 1024 * 1024;
const MAX_TASKS: usize = 100;

#[derive(Debug, Clone, PartialEq, Serialize)]
pub struct TaskArg {
    pub value: String,
    /// `escape`, `strong` ou `weak` do VS Code; ausente = só cita se precisar.
    pub quoting: Option<String>,
}

#[derive(Debug, Clone, PartialEq, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct Task {
    pub label: String,
    /// `shell`, `process` ou outro tipo (de extensão), que a interface mostra como não suportado.
    pub kind: String,
    pub command: Option<TaskArg>,
    pub args: Vec<TaskArg>,
    /// `options.cwd`, como está escrito.
    pub cwd: Option<String>,
    pub depends_on: Vec<String>,
    /// `build`, `test`...
    pub group: Option<String>,
    pub is_default: bool,
    pub detail: Option<String>,
    pub hide: bool,
    pub background: bool,
    /// Tem `options.env`, que o Termo não aplica (a interface avisa).
    pub has_env: bool,
}

#[derive(Debug, Clone, PartialEq, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct TasksFile {
    /// Pasta que contém o `.vscode` (o `${workspaceFolder}`).
    pub root: String,
    pub tasks: Vec<Task>,
    /// Valores dos `${env:NOME}` citados no arquivo.
    pub env: BTreeMap<String, String>,
    pub home: String,
    /// O arquivo existe mas não deu para ler.
    pub error: Option<String>,
}

/// Tira comentários (`//`, `/* */`) e vírgulas antes de `}` ou `]`, sem mexer no que está entre aspas.
pub fn strip_jsonc(text: &str) -> String {
    let mut out = String::with_capacity(text.len());
    let mut chars = text.trim_start_matches('\u{feff}').chars().peekable();
    let mut in_string = false;
    // Posição, em `out`, de uma vírgula que ainda pode estar sobrando.
    let mut comma: Option<usize> = None;
    while let Some(c) = chars.next() {
        if in_string {
            out.push(c);
            if c == '\\' {
                if let Some(next) = chars.next() {
                    out.push(next);
                }
            } else if c == '"' {
                in_string = false;
            }
            continue;
        }
        match c {
            '/' if chars.peek() == Some(&'/') => {
                for next in chars.by_ref() {
                    if next == '\n' {
                        out.push('\n');
                        break;
                    }
                }
            }
            '/' if chars.peek() == Some(&'*') => {
                chars.next();
                let mut star = false;
                for next in chars.by_ref() {
                    if star && next == '/' {
                        break;
                    }
                    star = next == '*';
                }
                out.push(' ');
            }
            '}' | ']' => {
                if let Some(at) = comma.take() {
                    out.replace_range(at..=at, " ");
                }
                out.push(c);
            }
            ',' => {
                comma = Some(out.len());
                out.push(c);
            }
            _ => {
                if !c.is_whitespace() {
                    comma = None;
                }
                in_string = c == '"';
                out.push(c);
            }
        }
    }
    out
}

/// `command`/`args` podem ser texto, `{ value, quoting }` ou (no comando) uma lista de linhas.
fn arg(v: &Value) -> Option<TaskArg> {
    let text = |v: &Value| match v {
        Value::String(s) => Some(s.clone()),
        Value::Array(parts) => {
            let parts: Vec<&str> = parts.iter().filter_map(Value::as_str).collect();
            (!parts.is_empty()).then(|| parts.join(" "))
        }
        Value::Number(n) => Some(n.to_string()),
        _ => None,
    };
    match v {
        Value::Object(o) => Some(TaskArg {
            value: text(o.get("value")?)?,
            quoting: o.get("quoting").and_then(Value::as_str).map(str::to_string),
        }),
        _ => Some(TaskArg { value: text(v)?, quoting: None }),
    }
}

/// `base` com as chaves de `over` por cima; `options` junta chave a chave.
fn overlay(base: &Map<String, Value>, over: &Map<String, Value>) -> Map<String, Value> {
    let mut out = base.clone();
    for (k, v) in over {
        match (k.as_str(), out.get(k), v) {
            ("options", Some(Value::Object(a)), Value::Object(b)) => {
                let mut merged = a.clone();
                merged.extend(b.clone());
                out.insert(k.clone(), Value::Object(merged));
            }
            _ => {
                out.insert(k.clone(), v.clone());
            }
        }
    }
    out
}

fn platform(obj: &Map<String, Value>) -> Map<String, Value> {
    match obj.get("windows") {
        Some(Value::Object(w)) => overlay(obj, w),
        _ => obj.clone(),
    }
}

/// As tarefas do texto do arquivo.
pub fn parse(text: &str) -> Result<Vec<Task>, String> {
    let value: Value = serde_json::from_str(&strip_jsonc(text)).map_err(|e| format!("tasks.json inválido: {e}"))?;
    let Value::Object(file) = value else { return Err("tasks.json inválido".into()) };
    let file = platform(&file);
    // Padrões do arquivo, que valem para as tarefas que não os trazem.
    let mut defaults = Map::new();
    for key in ["type", "options", "command", "args"] {
        if let Some(v) = file.get(key) {
            defaults.insert(key.into(), v.clone());
        }
    }
    let mut out: Vec<Task> = Vec::new();
    for raw in file.get("tasks").and_then(Value::as_array).into_iter().flatten() {
        let Value::Object(own) = raw else { continue };
        let t = overlay(&defaults, &platform(own));
        let str_of = |k: &str| t.get(k).and_then(Value::as_str).map(str::to_string);
        // Tarefas antigas usam `taskName`; as de extensão podem vir só com o script.
        let label = str_of("label")
            .or_else(|| str_of("taskName"))
            .or_else(|| str_of("script").map(|s| format!("{}: {s}", str_of("type").unwrap_or_default())));
        let Some(label) = label.map(|l| l.trim().chars().take(120).collect::<String>()).filter(|l| !l.is_empty()) else {
            continue;
        };
        if out.iter().any(|o| o.label == label) {
            continue;
        }
        let depends_on = match t.get("dependsOn") {
            Some(Value::String(s)) => vec![s.clone()],
            Some(Value::Array(a)) => a.iter().filter_map(Value::as_str).map(str::to_string).collect(),
            _ => Vec::new(),
        };
        let (group, is_default) = match t.get("group") {
            Some(Value::String(s)) => (Some(s.clone()), false),
            Some(Value::Object(g)) => (
                g.get("kind").and_then(Value::as_str).map(str::to_string),
                g.get("isDefault").and_then(Value::as_bool).unwrap_or(false),
            ),
            _ => (None, false),
        };
        let options = t.get("options").and_then(Value::as_object);
        out.push(Task {
            kind: str_of("type").unwrap_or_else(|| "process".into()),
            command: t.get("command").and_then(arg),
            args: t.get("args").and_then(Value::as_array).into_iter().flatten().filter_map(arg).collect(),
            cwd: options.and_then(|o| o.get("cwd")).and_then(Value::as_str).map(str::to_string),
            depends_on,
            group,
            is_default,
            detail: str_of("detail"),
            hide: t.get("hide").and_then(Value::as_bool).unwrap_or(false),
            background: t.get("isBackground").and_then(Value::as_bool).unwrap_or(false),
            has_env: options.and_then(|o| o.get("env")).and_then(Value::as_object).is_some_and(|e| !e.is_empty()),
            label,
        });
        if out.len() == MAX_TASKS {
            break;
        }
    }
    Ok(out)
}

/// Nomes dos `${env:NOME}` citados.
fn env_names(text: &str) -> Vec<&str> {
    text.split("${env:").skip(1).filter_map(|rest| rest.split_once('}').map(|(name, _)| name)).collect()
}

fn find_root(cwd: &Path) -> Option<PathBuf> {
    cwd.ancestors().find(|d| d.join(".vscode").join("tasks.json").is_file()).map(Path::to_path_buf)
}

/// O `tasks.json` do projeto da pasta; `None` quando não há.
pub fn load(cwd: &Path) -> Option<TasksFile> {
    let root = find_root(cwd)?;
    let path = root.join(".vscode").join("tasks.json");
    let small = std::fs::metadata(&path).is_ok_and(|m| m.len() <= MAX_BYTES);
    let text = small.then(|| std::fs::read_to_string(&path).ok()).flatten();
    let (tasks, error) = match text.as_deref().map(parse) {
        Some(Ok(tasks)) => (tasks, None),
        Some(Err(e)) => (Vec::new(), Some(e)),
        None => (Vec::new(), Some("não deu para ler o tasks.json".into())),
    };
    let env = text
        .as_deref()
        .map(env_names)
        .unwrap_or_default()
        .into_iter()
        .filter_map(|n| std::env::var(n).ok().map(|v| (n.to_string(), v)))
        .collect();
    Some(TasksFile {
        root: root.to_string_lossy().into_owned(),
        tasks,
        env,
        home: dirs::home_dir().map(|h| h.to_string_lossy().into_owned()).unwrap_or_default(),
        error,
    })
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn strips_comments_and_trailing_commas_outside_strings() {
        let text = "\u{feff}{\n // um\n \"a\": \"http://x/*não*/,}\", /* dois\n linhas */\n \"b\": [1, 2, // fim\n ],\n \"c\": \"\\\"//\",\n}";
        let v: Value = serde_json::from_str(&strip_jsonc(text)).unwrap();
        assert_eq!(v["a"], "http://x/*não*/,}");
        assert_eq!(v["b"], serde_json::json!([1, 2]));
        assert_eq!(v["c"], "\"//");
    }

    #[test]
    fn reads_tasks_with_defaults_and_windows_overrides() {
        let tasks = parse(
            r#"{
              "version": "2.0.0",
              "type": "shell",
              "options": { "cwd": "${workspaceFolder}/web" },
              "tasks": [
                { "label": "build", "command": "make", "args": ["-j", 4, { "value": "a b", "quoting": "strong" }],
                  "windows": { "command": "nmake" }, "group": { "kind": "build", "isDefault": true }, },
                { "label": "test", "type": "process", "command": "cargo", "args": ["test"], "group": "test",
                  "dependsOn": "build", "options": { "env": { "X": "1" } } },
                { "label": "tudo", "dependsOn": ["build", "test"], "hide": true, "isBackground": true },
                { "command": "sem nome" }
              ]
            }"#,
        )
        .unwrap();
        assert_eq!(tasks.len(), 3);
        assert_eq!(tasks[0].command.as_ref().unwrap().value, "nmake");
        assert_eq!(tasks[0].kind, "shell");
        assert_eq!(tasks[0].args[1].value, "4");
        assert_eq!(tasks[0].args[2].quoting.as_deref(), Some("strong"));
        assert!(tasks[0].is_default);
        assert_eq!(tasks[0].cwd.as_deref(), Some("${workspaceFolder}/web"));
        assert_eq!(tasks[1].kind, "process");
        assert_eq!(tasks[1].group.as_deref(), Some("test"));
        assert_eq!(tasks[1].depends_on, ["build"]);
        assert!(tasks[1].has_env);
        // options.env na tarefa não apaga o cwd padrão.
        assert_eq!(tasks[1].cwd.as_deref(), Some("${workspaceFolder}/web"));
        assert_eq!(tasks[2].depends_on, ["build", "test"]);
        assert!(tasks[2].hide && tasks[2].background && tasks[2].command.is_none());
    }

    #[test]
    fn finds_the_file_above_and_reports_errors() {
        let root = std::env::temp_dir().join(format!("termo-tasks-{}", std::process::id()));
        let sub = root.join("src").join("x");
        std::fs::create_dir_all(&sub).unwrap();
        std::fs::create_dir_all(root.join(".vscode")).unwrap();
        std::fs::write(root.join(".vscode").join("tasks.json"), "{ quebrado").unwrap();
        let file = load(&sub).unwrap();
        assert_eq!(file.root, root.to_string_lossy());
        assert!(file.error.unwrap().contains("inválido"));
        std::fs::write(root.join(".vscode").join("tasks.json"), r#"{"tasks":[{"label":"a","command":"${env:PATH}"}]}"#).unwrap();
        let file = load(&sub).unwrap();
        assert_eq!(file.tasks.len(), 1);
        assert!(file.env.contains_key("PATH"));
        std::fs::remove_dir_all(&root).ok();
    }
}
