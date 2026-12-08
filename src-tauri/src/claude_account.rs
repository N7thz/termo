//! Contas do Claude Code: cada uma é uma pasta de configuração (`~/.claude` é a padrão; outras, como
//! `~/.claude-conta2`, entram pelo `CLAUDE_CONFIG_DIR`). A conta escolhida fica num arquivo de texto com a pasta
//! (vazio = padrão); o `claude` digitado nas abas lê esse arquivo ao abrir (shell::PWSH_CLAUDE_HOOKS e o
//! equivalente do Git Bash), então trocar vale para todas as abas sem reabrir nada.

use std::fs;
use std::path::{Path, PathBuf};

use serde::Serialize;

/// Variável com o caminho do arquivo da conta escolhida, posta em todo terminal.
pub const ENV_VAR: &str = "TERMO_CLAUDE_ACCOUNT";

#[derive(Debug, Clone, Serialize, PartialEq)]
#[serde(rename_all = "camelCase")]
pub struct Account {
    /// Pasta de configuração. A padrão (`~/.claude`) também vem com o caminho completo.
    pub dir: String,
    pub default: bool,
    /// E-mail do login (`oauthAccount.emailAddress`); vazio sem login.
    pub email: String,
    /// Nome mostrado (`oauthAccount.displayName`) ou, sem ele, o nome da pasta.
    pub name: String,
}

#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct Accounts {
    pub accounts: Vec<Account>,
    /// Pasta da conta escolhida (sempre uma das `accounts`).
    pub active: String,
}

/// Arquivo da conta escolhida (`%APPDATA%\dev.termo.app\claude-account.txt`, a pasta de configuração do app).
pub fn file() -> Option<PathBuf> {
    Some(dirs::config_dir()?.join("dev.termo.app").join("claude-account.txt"))
}

/// Garante que o arquivo existe (vazio = conta padrão) e devolve o caminho para o [`ENV_VAR`].
pub fn env_file() -> Option<PathBuf> {
    let f = file()?;
    if !f.exists() {
        fs::create_dir_all(f.parent()?).ok()?;
        fs::write(&f, "").ok()?;
    }
    Some(f)
}

/// `(email, nome)` do `.claude.json` de uma conta.
fn login(json: &Path) -> Option<(String, String)> {
    let v: serde_json::Value = serde_json::from_str(&fs::read_to_string(json).ok()?).ok()?;
    let a = v.get("oauthAccount")?;
    let get = |k: &str| a.get(k).and_then(|s| s.as_str()).map(str::trim).unwrap_or("").to_string();
    Some((get("emailAddress"), get("displayName")))
}

/// Onde fica o `.claude.json` da conta: a padrão o guarda na pasta do usuário; as outras, dentro da própria pasta.
fn json_of(home: &Path, dir: &Path, default: bool) -> PathBuf {
    if default { home.join(".claude.json") } else { dir.join(".claude.json") }
}

fn account(home: &Path, dir: &Path, default: bool) -> Account {
    let (email, name) = login(&json_of(home, dir, default)).unwrap_or_default();
    let folder = dir.file_name().map(|n| n.to_string_lossy().into_owned()).unwrap_or_default();
    let name = if !name.is_empty() {
        name
    } else if default {
        "Padrão".to_string()
    } else {
        folder
    };
    Account { dir: dir.to_string_lossy().into_owned(), default, email, name }
}

/// Contas achadas na pasta do usuário: `~/.claude` e as pastas `.claude-*` / `.claude_*` com um `.claude.json`
/// (o Claude Code cria esse arquivo no primeiro uso com `CLAUDE_CONFIG_DIR`). A padrão vem primeiro.
pub fn list_in(home: &Path) -> Vec<Account> {
    let mut out = vec![account(home, &home.join(".claude"), true)];
    let mut others: Vec<PathBuf> = fs::read_dir(home)
        .into_iter()
        .flatten()
        .flatten()
        .filter(|e| e.file_type().is_ok_and(|t| t.is_dir()))
        .filter(|e| {
            let n = e.file_name().to_string_lossy().to_lowercase();
            n.starts_with(".claude-") || n.starts_with(".claude_")
        })
        .map(|e| e.path())
        .filter(|p| p.join(".claude.json").is_file())
        .collect();
    others.sort();
    out.extend(others.iter().map(|d| account(home, d, false)));
    out
}

fn same_dir(a: &str, b: &str) -> bool {
    let norm = |s: &str| s.trim().trim_end_matches(['\\', '/']).replace('/', "\\").to_lowercase();
    norm(a) == norm(b)
}

/// A conta de `dir` na lista (`None` quando a pasta não é de nenhuma). Vazio é a padrão.
pub fn find<'a>(accounts: &'a [Account], dir: &str) -> Option<&'a Account> {
    if dir.trim().is_empty() {
        return accounts.iter().find(|a| a.default);
    }
    accounts.iter().find(|a| same_dir(&a.dir, dir))
}

/// Escolhe a conta pelo que se digitou no `termo conta`: número da lista (1 = primeira), e-mail, nome, pasta
/// (`.claude-conta2` ou o caminho) ou o fim do nome da pasta (`conta2`). Sem diferenciar maiúsculas.
pub fn pick<'a>(accounts: &'a [Account], query: &str) -> Option<&'a Account> {
    let q = query.trim().to_lowercase();
    if q.is_empty() {
        return None;
    }
    if let Ok(n) = q.parse::<usize>() {
        return n.checked_sub(1).and_then(|i| accounts.get(i));
    }
    let folder = |a: &Account| Path::new(&a.dir).file_name().map(|n| n.to_string_lossy().to_lowercase()).unwrap_or_default();
    let exact = |a: &&Account| {
        a.email.to_lowercase() == q
            || a.name.to_lowercase() == q
            || same_dir(&a.dir, &q)
            || folder(a) == q
            || folder(a).trim_start_matches(".claude").trim_start_matches(['-', '_']) == q
            || (a.default && (q == "padrao" || q == "padrão"))
    };
    if let Some(a) = accounts.iter().find(exact) {
        return Some(a);
    }
    // Pedaço de e-mail ou nome, se só uma conta combinar.
    let partial: Vec<&Account> =
        accounts.iter().filter(|a| a.email.to_lowercase().contains(&q) || a.name.to_lowercase().contains(&q)).collect();
    (partial.len() == 1).then(|| partial[0])
}

/// Contas e a escolhida. Uma pasta escolhida que sumiu (ou ficou sem login) volta para a padrão.
pub fn read() -> Accounts {
    let home = dirs::home_dir().unwrap_or_else(|| PathBuf::from("."));
    let accounts = list_in(&home);
    let saved = file().and_then(|f| fs::read_to_string(f).ok()).unwrap_or_default();
    let active = find(&accounts, &saved).or_else(|| accounts.first()).map(|a| a.dir.clone()).unwrap_or_default();
    Accounts { accounts, active }
}

/// Grava a conta escolhida. A padrão grava vazio, para o `claude` não receber `CLAUDE_CONFIG_DIR`.
pub fn set(dir: &str) -> Result<Accounts, String> {
    let home = dirs::home_dir().ok_or("pasta do usuário não encontrada")?;
    let accounts = list_in(&home);
    let acc = find(&accounts, dir).ok_or_else(|| format!("\"{dir}\" não é uma conta do Claude"))?;
    let f = file().ok_or("pasta de configuração não encontrada")?;
    if let Some(parent) = f.parent() {
        fs::create_dir_all(parent).map_err(|e| e.to_string())?;
    }
    let value = if acc.default { String::new() } else { acc.dir.clone() };
    fs::write(&f, value).map_err(|e| format!("não foi possível gravar a conta: {e}"))?;
    Ok(read())
}

/// O que é preciso para continuar a sessão do Claude de uma aba em outra conta.
#[derive(Debug, Clone, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct Handoff {
    /// Conversa (`.jsonl`) da sessão da aba.
    pub transcript: String,
    /// Pasta da conta em que ela roda.
    pub account_dir: String,
    /// Pasta em que a conversa começou.
    pub cwd: Option<String>,
    /// Estado do último hook (`thinking`, `working`, `done`, `idle`...).
    pub state: Option<String>,
    pub last_reply: Option<String>,
    pub last_reply_at: Option<String>,
}

/// Dados da sessão do Claude da aba `id`, ou `None` sem sessão. O caminho vem do hook, mas só passa se for uma
/// conversa (`.jsonl`) local dentro de `<conta>\projects`, de uma das contas achadas.
pub fn handoff(id: u32) -> Option<Handoff> {
    let transcript = crate::agent_status::session_transcript(id)?;
    let account_dir = dir_of_transcript(&transcript)?;
    if crate::paths::is_network_path(&transcript) || !transcript.to_lowercase().ends_with(".jsonl") {
        return None;
    }
    let home = dirs::home_dir()?;
    find(&list_in(&home), &account_dir)?;
    let path = Path::new(&transcript);
    if !path.is_file() {
        return None;
    }
    let (last_reply, last_reply_at) = match crate::peek::last_reply(path) {
        Some((r, at)) => (Some(r), at),
        None => (None, None),
    };
    Some(Handoff {
        transcript: transcript.replace('/', "\\"),
        account_dir,
        cwd: crate::agent_status::session_cwd(id).filter(|c| Path::new(c).is_dir()),
        state: crate::agent_status::raw_state(id),
        last_reply,
        last_reply_at,
    })
}

/// Pasta de configuração tirada do `transcript_path` do hook (`<pasta>\projects\<projeto>\<id>.jsonl`).
pub fn dir_of_transcript(path: &str) -> Option<String> {
    let p = path.replace('/', "\\");
    let i = p.to_lowercase().rfind("\\projects\\")?;
    (i > 0).then(|| p[..i].to_string())
}

#[cfg(test)]
mod tests {
    use super::*;

    fn temp_home(name: &str) -> PathBuf {
        let d = std::env::temp_dir().join(format!("termo-contas-{name}-{}", std::process::id()));
        let _ = fs::remove_dir_all(&d);
        fs::create_dir_all(d.join(".claude")).unwrap();
        d
    }

    fn login_json(email: &str, name: &str) -> String {
        format!(r#"{{"oauthAccount":{{"emailAddress":"{email}","displayName":"{name}"}}}}"#)
    }

    #[test]
    fn lists_default_and_extra_dirs() {
        let home = temp_home("lista");
        fs::write(home.join(".claude.json"), login_json("a@x.com", "Ana")).unwrap();
        fs::create_dir_all(home.join(".claude-conta2")).unwrap();
        fs::write(home.join(".claude-conta2").join(".claude.json"), login_json("b@x.com", "")).unwrap();
        // Pasta sem .claude.json não é conta.
        fs::create_dir_all(home.join(".claude-velha")).unwrap();
        let list = list_in(&home);
        assert_eq!(list.len(), 2);
        assert!(list[0].default);
        assert_eq!((list[0].email.as_str(), list[0].name.as_str()), ("a@x.com", "Ana"));
        assert_eq!((list[1].email.as_str(), list[1].name.as_str()), ("b@x.com", ".claude-conta2"));
        let _ = fs::remove_dir_all(&home);
    }

    fn sample() -> Vec<Account> {
        let acc = |dir: &str, default, email: &str, name: &str| Account {
            dir: dir.into(),
            default,
            email: email.into(),
            name: name.into(),
        };
        vec![
            acc(r"C:\Users\u\.claude", true, "suporte@empresa.com", "Empresa"),
            acc(r"C:\Users\u\.claude-conta2", false, "eu@gmail.com", "Fulano Silva"),
        ]
    }

    #[test]
    fn picks_by_number_email_name_and_folder() {
        let s = sample();
        assert_eq!(pick(&s, "2").unwrap().email, "eu@gmail.com");
        assert_eq!(pick(&s, "1").unwrap().email, "suporte@empresa.com");
        assert!(pick(&s, "3").is_none());
        assert!(pick(&s, "0").is_none());
        assert_eq!(pick(&s, "EU@gmail.com").unwrap().email, "eu@gmail.com");
        assert_eq!(pick(&s, "conta2").unwrap().email, "eu@gmail.com");
        assert_eq!(pick(&s, ".claude-conta2").unwrap().email, "eu@gmail.com");
        assert_eq!(pick(&s, "padrão").unwrap().email, "suporte@empresa.com");
        assert_eq!(pick(&s, "fulano").unwrap().email, "eu@gmail.com");
        assert_eq!(pick(&s, "empresa").unwrap().email, "suporte@empresa.com");
        // "com" está nas duas: ambíguo.
        assert!(pick(&s, "com").is_none());
    }

    #[test]
    fn finds_by_dir_ignoring_case_and_slashes() {
        let s = sample();
        assert!(find(&s, "").unwrap().default);
        assert_eq!(find(&s, "c:/users/u/.claude-conta2/").unwrap().email, "eu@gmail.com");
        assert!(find(&s, r"C:\outra").is_none());
    }

    #[test]
    fn dir_from_transcript_path() {
        assert_eq!(
            dir_of_transcript(r"C:\Users\u\.claude-conta2\projects\D--x\abc.jsonl").as_deref(),
            Some(r"C:\Users\u\.claude-conta2")
        );
        assert_eq!(dir_of_transcript("C:/Users/u/.claude/projects/p/a.jsonl").as_deref(), Some(r"C:\Users\u\.claude"));
        assert_eq!(dir_of_transcript("abc.jsonl"), None);
    }
}
