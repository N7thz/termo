//! Histórico do git para o painel de revisão: commits em páginas (com os pais, para o grafo), os
//! arquivos e o diff de um commit, e os stashes (ver, aplicar e apagar).
//!
//! Da interface só vêm hashes (conferidos com `rev-parse`), o número do stash (conferido contra o hash
//! que a tela mostrava) e caminhos que precisam estar na lista de arquivos daquele commit.

use std::path::{Path, PathBuf};

use serde::Serialize;

use crate::review::{ok, root_of, run, safe_relative, truncate, FileDiff, FileStatus};

/// Commits por página (a interface pede de menos ou de mais dentro deste teto).
pub const MAX_PAGE: usize = 200;
/// Arquivos listados de um commit; o resto é só contado.
const MAX_FILES: usize = 500;
/// `%x1f` separa os campos e `%x1e` os registros: não aparecem em autor, ref nem assunto.
const LOG_FORMAT: &str = "--format=%H%x1f%P%x1f%an%x1f%at%x1f%D%x1f%s%x1e";
const STASH_FORMAT: &str = "--format=%gd%x1f%H%x1f%at%x1f%gs%x1e";
/// `log.showSignature` faria o git chamar o gpg que o `.git/config` apontar.
const NO_SIGNATURE: &str = "--no-show-signature";
const DIFF_FLAGS: [&str; 4] = ["--no-renames", "--no-color", "--no-ext-diff", "--no-textconv"];

#[derive(Debug, Clone, PartialEq, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct Commit {
    pub hash: String,
    pub parents: Vec<String>,
    pub author: String,
    /// Data do autor, em segundos desde 1970.
    pub date: i64,
    /// Refs que apontam para o commit, completas (`HEAD -> refs/heads/main`, `tag: refs/tags/v1`).
    pub refs: Vec<String>,
    pub subject: String,
}

#[derive(Debug, Clone, PartialEq, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct LogPage {
    pub root: String,
    pub branch: Option<String>,
    pub commits: Vec<Commit>,
    pub has_more: bool,
}

#[derive(Debug, Clone, PartialEq, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct CommitFile {
    pub path: String,
    pub status: FileStatus,
    pub added: u32,
    pub removed: u32,
    pub binary: bool,
}

#[derive(Debug, Clone, PartialEq, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct CommitDetail {
    /// Mensagem inteira (assunto e corpo).
    pub message: String,
    pub files: Vec<CommitFile>,
    /// Quantos arquivos ficaram de fora da lista.
    pub omitted: usize,
}

#[derive(Debug, Clone, PartialEq, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct Stash {
    pub index: u32,
    pub hash: String,
    pub date: i64,
    pub message: String,
}

fn repo(cwd: &Path) -> Result<PathBuf, String> {
    root_of(cwd).ok_or_else(|| "a pasta não é um repositório git".to_string())
}

pub fn parse_log(text: &str) -> Vec<Commit> {
    text.split('\x1e')
        .filter_map(|record| {
            let mut f = record.trim_start_matches(['\r', '\n']).splitn(6, '\x1f');
            let hash = f.next().filter(|h| !h.is_empty())?.to_string();
            let parents = f.next()?.split_whitespace().map(str::to_string).collect();
            let author = f.next()?.to_string();
            let date = f.next()?.parse().unwrap_or(0);
            let refs = f.next()?.split(", ").filter(|r| !r.is_empty()).map(str::to_string).collect();
            let subject = f.next()?.to_string();
            Some(Commit { hash, parents, author, date, refs, subject })
        })
        .collect()
}

/// Uma página do histórico: do HEAD, ou (`all`) de todas as branches e tags. `None` fora de repositório.
pub fn log(cwd: &Path, skip: usize, limit: usize, all: bool) -> Result<Option<LogPage>, String> {
    let Some(root) = root_of(cwd) else { return Ok(None) };
    let branch = ok(&root, &["branch", "--show-current"]).ok().map(|b| b.trim().to_string()).filter(|b| !b.is_empty());
    let root_text = root.to_string_lossy().replace('\\', "/");
    let limit = limit.clamp(1, MAX_PAGE);
    let has_head = run(&root, &["rev-parse", "--verify", "-q", "HEAD"])?.0;
    let mut commits = Vec::new();
    if has_head || all {
        // Um a mais que a página, só para saber se há próxima.
        let count = format!("--max-count={}", limit + 1);
        let skip = format!("--skip={skip}");
        let mut args = vec!["log", NO_SIGNATURE, "--topo-order", "--decorate=full", LOG_FORMAT, &count, &skip];
        if all {
            args.extend(["--branches", "--remotes", "--tags"]);
        }
        if has_head {
            args.push("HEAD");
        }
        args.push("--");
        commits = parse_log(&ok(&root, &args)?);
    }
    let has_more = commits.len() > limit;
    commits.truncate(limit);
    Ok(Some(LogPage { root: root_text, branch, commits, has_more }))
}

/// Só hash (hexadecimal): nada de ref, intervalo ou opção vinda da interface. Devolve o hash completo.
fn resolve_commit(root: &Path, hash: &str) -> Result<String, String> {
    if !(4..=64).contains(&hash.len()) || !hash.bytes().all(|b| b.is_ascii_hexdigit()) {
        return Err(format!("commit inválido: {hash}"));
    }
    let spec = format!("{hash}^{{commit}}");
    let full = ok(root, &["rev-parse", "--verify", "-q", &spec]).map_err(|_| format!("commit não encontrado: {hash}"))?;
    Ok(full.trim().to_string())
}

/// `--name-status -z`: pares (letra, caminho).
pub fn parse_name_status(text: &str) -> Vec<(char, String)> {
    let mut parts = text.split('\0').filter(|p| !p.is_empty());
    let mut out = Vec::new();
    while let (Some(code), Some(path)) = (parts.next(), parts.next()) {
        out.push((code.trim().chars().next().unwrap_or('M'), path.to_string()));
    }
    out
}

fn status_of(code: char) -> FileStatus {
    match code {
        'A' => FileStatus::Added,
        'D' => FileStatus::Deleted,
        'U' => FileStatus::Conflict,
        _ => FileStatus::Modified,
    }
}

/// `git show` do commit contra o primeiro pai (um merge mostra o que ele trouxe; o primeiro commit, tudo).
fn show(root: &Path, hash: &str, extra: &[&str]) -> Result<String, String> {
    let mut args = vec!["--literal-pathspecs", "show", NO_SIGNATURE, "--format=", "--diff-merges=first-parent"];
    args.extend(DIFF_FLAGS);
    args.push(hash);
    args.extend_from_slice(extra);
    ok(root, &args)
}

fn files_of(root: &Path, hash: &str) -> Result<Vec<CommitFile>, String> {
    let names = parse_name_status(&show(root, hash, &["--name-status", "-z", "--"])?);
    let counts = crate::review::parse_numstat(&show(root, hash, &["--numstat", "--"])?);
    Ok(names
        .into_iter()
        .map(|(code, path)| {
            let (added, removed, binary) = counts.get(path.trim_start_matches('\n')).copied().unwrap_or((0, 0, false));
            CommitFile { path: path.trim_start_matches('\n').to_string(), status: status_of(code), added, removed, binary }
        })
        .collect())
}

/// O commit dos arquivos novos de um stash (`git stash -u`): o terceiro pai.
fn untracked_commit(root: &Path, stash: &str) -> Option<String> {
    let spec = format!("{stash}^3");
    ok(root, &["rev-parse", "--verify", "-q", &spec]).ok().map(|h| h.trim().to_string()).filter(|h| !h.is_empty())
}

fn is_stash(root: &Path, hash: &str) -> bool {
    stashes_in(root).is_ok_and(|list| list.iter().any(|s| s.hash == hash))
}

/// Mensagem e arquivos de um commit (ou de um stash, com os arquivos novos dele).
pub fn commit_detail(cwd: &Path, hash: &str) -> Result<CommitDetail, String> {
    let root = repo(cwd)?;
    let hash = resolve_commit(&root, hash)?;
    let message = ok(&root, &["log", NO_SIGNATURE, "-1", "--format=%B", &hash, "--"])?.trim_end().to_string();
    let mut files = files_of(&root, &hash)?;
    if is_stash(&root, &hash) {
        if let Some(extra) = untracked_commit(&root, &hash) {
            files.extend(files_of(&root, &extra)?);
        }
    }
    let omitted = files.len().saturating_sub(MAX_FILES);
    files.truncate(MAX_FILES);
    Ok(CommitDetail { message, files, omitted })
}

/// Diff de um arquivo do commit contra o primeiro pai.
pub fn commit_diff(cwd: &Path, hash: &str, path: &str) -> Result<FileDiff, String> {
    safe_relative(path)?;
    let root = repo(cwd)?;
    let hash = resolve_commit(&root, hash)?;
    let mut source = hash.clone();
    let mut file = files_of(&root, &hash)?.into_iter().find(|f| f.path == path);
    if file.is_none() && is_stash(&root, &hash) {
        if let Some(extra) = untracked_commit(&root, &hash) {
            file = files_of(&root, &extra)?.into_iter().find(|f| f.path == path);
            source = extra;
        }
    }
    let file = file.ok_or_else(|| format!("{path} não faz parte desse commit"))?;
    if file.binary {
        return Ok(FileDiff { diff: String::new(), binary: true, truncated: false });
    }
    let (diff, truncated) = truncate(show(&root, &source, &["--patch", "--", path])?);
    Ok(FileDiff { diff, binary: false, truncated })
}

pub fn parse_stashes(text: &str) -> Vec<Stash> {
    text.split('\x1e')
        .filter_map(|record| {
            let mut f = record.trim_start_matches(['\r', '\n']).splitn(4, '\x1f');
            let index = f.next()?.strip_prefix("stash@{")?.strip_suffix('}')?.parse().ok()?;
            let hash = f.next()?.to_string();
            let date = f.next()?.parse().unwrap_or(0);
            let message = f.next()?.to_string();
            Some(Stash { index, hash, date, message })
        })
        .collect()
}

fn stashes_in(root: &Path) -> Result<Vec<Stash>, String> {
    Ok(parse_stashes(&ok(root, &["stash", "list", NO_SIGNATURE, STASH_FORMAT])?))
}

/// Stashes do repositório, o mais novo primeiro; vazio fora de repositório.
pub fn stashes(cwd: &Path) -> Result<Vec<Stash>, String> {
    match root_of(cwd) {
        Some(root) => stashes_in(&root),
        None => Ok(Vec::new()),
    }
}

/// O número de um stash muda quando outro é criado ou apagado: só age se `stash@{index}` ainda for
/// o commit que a tela mostrava.
fn check_stash(root: &Path, index: u32, hash: &str) -> Result<String, String> {
    if !stashes_in(root)?.iter().any(|s| s.index == index && s.hash == hash) {
        return Err("a lista de stashes mudou; confira de novo antes de continuar".into());
    }
    Ok(format!("stash@{{{index}}}"))
}

/// `git stash apply`: o stash continua na lista, inclusive quando dá conflito.
pub fn stash_apply(cwd: &Path, index: u32, hash: &str) -> Result<(), String> {
    let root = repo(cwd)?;
    let name = check_stash(&root, index, hash)?;
    match run(&root, &["stash", "apply", &name])? {
        (true, _, _) => Ok(()),
        (false, out, err) => {
            // Os conflitos saem pela saída normal; o motivo de uma recusa, pelo erro.
            let conflicts: Vec<&str> = out.lines().filter(|l| l.starts_with("CONFLICT")).collect();
            Err(if conflicts.is_empty() {
                if err.is_empty() { "git stash apply falhou".into() } else { err }
            } else {
                format!("aplicado com conflito (o stash continua guardado):\n{}", conflicts.join("\n"))
            })
        }
    }
}

pub fn stash_drop(cwd: &Path, index: u32, hash: &str) -> Result<(), String> {
    let root = repo(cwd)?;
    let name = check_stash(&root, index, hash)?;
    ok(&root, &["stash", "drop", "-q", &name])?;
    Ok(())
}

#[cfg(test)]
mod tests {
    use super::*;

    fn git(dir: &Path, args: &[&str]) {
        ok(dir, args).unwrap();
    }

    fn new_repo(name: &str) -> PathBuf {
        let dir = std::env::temp_dir().join(format!("termo-gitlog-{name}-{}", std::process::id()));
        let _ = std::fs::remove_dir_all(&dir);
        std::fs::create_dir_all(&dir).unwrap();
        git(&dir, &["init", "-q", "-b", "main"]);
        git(&dir, &["config", "user.email", "t@t"]);
        git(&dir, &["config", "user.name", "Teste"]);
        git(&dir, &["config", "core.autocrlf", "false"]);
        dir
    }

    fn write_commit(dir: &Path, file: &str, text: &str, message: &str) {
        std::fs::write(dir.join(file), text).unwrap();
        git(dir, &["add", "-A"]);
        git(dir, &["commit", "-q", "-m", message]);
    }

    #[test]
    fn parses_records() {
        let text = "abc\x1fp1 p2\x1fAna\x1f10\x1fHEAD -> refs/heads/main, tag: refs/tags/v1\x1fMerge, com vírgula\x1e\nd\x1f\x1fBia\x1f5\x1f\x1f\x1e\n";
        let list = parse_log(text);
        assert_eq!(list.len(), 2);
        assert_eq!(list[0].parents, ["p1", "p2"]);
        assert_eq!(list[0].refs, ["HEAD -> refs/heads/main", "tag: refs/tags/v1"]);
        assert_eq!(list[0].subject, "Merge, com vírgula");
        assert!(list[1].parents.is_empty() && list[1].refs.is_empty());
        let stashes = parse_stashes("stash@{0}\x1fabc\x1f9\x1fWIP on main: x\x1e\n");
        assert_eq!((stashes[0].index, stashes[0].message.as_str()), (0, "WIP on main: x"));
        assert_eq!(parse_name_status("M\0a b.txt\0A\0n.rs\0"), [('M', "a b.txt".to_string()), ('A', "n.rs".to_string())]);
    }

    #[test]
    fn pages_details_and_merges() {
        let dir = new_repo("log");
        assert!(log(&dir, 0, 10, false).unwrap().unwrap().commits.is_empty(), "sem commits");
        write_commit(&dir, "a.txt", "1\n", "primeiro");
        git(&dir, &["switch", "-q", "-c", "lado"]);
        write_commit(&dir, "b.txt", "b\n", "no lado\n\ncorpo");
        git(&dir, &["switch", "-q", "main"]);
        write_commit(&dir, "a.txt", "2\n", "segundo");
        git(&dir, &["merge", "-q", "--no-ff", "-m", "junta o lado", "lado"]);

        let page = log(&dir, 0, 3, false).unwrap().unwrap();
        assert!(page.has_more);
        assert_eq!(page.commits[0].subject, "junta o lado");
        assert_eq!(page.commits[0].parents.len(), 2);
        assert!(page.commits[0].refs.iter().any(|r| r.ends_with("refs/heads/main")));
        let rest = log(&dir, 3, 3, false).unwrap().unwrap();
        assert!(!rest.has_more);
        assert_eq!(rest.commits.last().unwrap().subject, "primeiro");

        // O merge mostra o que veio da outra branch; o primeiro commit, o arquivo inteiro.
        let merge = commit_detail(&dir, &page.commits[0].hash).unwrap();
        assert_eq!(merge.files.len(), 1);
        assert_eq!((merge.files[0].path.as_str(), merge.files[0].status), ("b.txt", FileStatus::Added));
        let first = &rest.commits.last().unwrap().hash;
        assert!(commit_diff(&dir, first, "a.txt").unwrap().diff.contains("+1"));
        assert!(commit_diff(&dir, first, "b.txt").is_err(), "arquivo de fora do commit");
        assert!(commit_diff(&dir, first, "../x").is_err());
        assert!(commit_detail(&dir, "HEAD").is_err(), "só hash");
        assert!(commit_detail(&dir, "--all").is_err());
        let _ = std::fs::remove_dir_all(&dir);
    }

    #[test]
    fn stash_view_apply_and_drop() {
        let dir = new_repo("stash");
        write_commit(&dir, "a.txt", "1\n", "x");
        std::fs::write(dir.join("a.txt"), "mudado\n").unwrap();
        std::fs::write(dir.join("novo.txt"), "n\n").unwrap();
        git(&dir, &["stash", "push", "-q", "-u", "-m", "guardado"]);

        let list = stashes(&dir).unwrap();
        assert_eq!(list.len(), 1);
        assert!(list[0].message.contains("guardado"));
        let detail = commit_detail(&dir, &list[0].hash).unwrap();
        let paths: Vec<&str> = detail.files.iter().map(|f| f.path.as_str()).collect();
        assert_eq!(paths, ["a.txt", "novo.txt"]);
        assert!(commit_diff(&dir, &list[0].hash, "a.txt").unwrap().diff.contains("+mudado"));
        assert!(commit_diff(&dir, &list[0].hash, "novo.txt").unwrap().diff.contains("+n"));

        assert!(stash_drop(&dir, 0, "0000000").is_err(), "hash diferente do da tela");
        // Conflito: o stash fica.
        std::fs::write(dir.join("a.txt"), "outro\n").unwrap();
        git(&dir, &["commit", "-q", "-am", "y"]);
        assert!(stash_apply(&dir, 0, &list[0].hash).unwrap_err().contains("conflito"));
        assert_eq!(stashes(&dir).unwrap().len(), 1);
        stash_drop(&dir, 0, &list[0].hash).unwrap();
        assert!(stashes(&dir).unwrap().is_empty());
        let _ = std::fs::remove_dir_all(&dir);
    }
}
