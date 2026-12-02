//! `termo find <texto> [pasta]`: varredura geral de uma pasta, em qualquer nível. Procura o texto nos nomes
//! de pastas, nos nomes de arquivos e no conteúdo dos arquivos. Roda aqui mesmo: não precisa do Termo aberto.

use std::collections::VecDeque;
use std::fs;
use std::io::Read;
use std::path::{Path, PathBuf};

/// Pastas pesadas ou geradas, puladas sem `--all` (as mesmas da busca geral do app).
const SKIP_DIRS: &[&str] = &[".git", "node_modules", "target", "dist", "build", "out", ".next", ".turbo", ".cache"];
const MAX_FILE: u64 = 2 * 1024 * 1024;
const DEFAULT_MAX: usize = 50;
const MAX_LINE: usize = 160;
const USAGE: &str = "uso: termo find <texto> [pasta] [--only pastas,arquivos,conteudo] [--max N] [--all]";

#[derive(Debug, PartialEq)]
struct Options {
    text: String,
    folder: PathBuf,
    folders: bool,
    files: bool,
    content: bool,
    max: usize,
    all: bool,
}

#[derive(Debug, Default)]
struct Group {
    hits: Vec<String>,
    /// Passou do limite: há mais resultados.
    more: bool,
}

impl Group {
    fn push(&mut self, hit: String, max: usize) {
        if self.hits.len() < max {
            self.hits.push(hit);
        } else {
            self.more = true;
        }
    }
}

#[derive(Debug, Default)]
struct Found {
    folders: Group,
    files: Group,
    content: Group,
    /// Pastas e arquivos que não deu para ler.
    unreadable: usize,
    /// Arquivos acima de `MAX_FILE`, com o conteúdo fora da busca.
    large: usize,
}

/// `args`: o que vem depois de `find`.
pub fn run(args: &[String], cwd: &Path) -> Result<String, String> {
    let options = parse(args, cwd)?;
    if !options.folder.is_dir() {
        return Err(format!("pasta não encontrada: {}", options.folder.display()));
    }
    Ok(render(&scan(&options), &options))
}

fn parse(args: &[String], cwd: &Path) -> Result<Options, String> {
    let (mut text, mut folder, mut only) = (None, None, None);
    let (mut max, mut all, mut literal) = (DEFAULT_MAX, false, false);
    let mut it = args.iter();
    while let Some(arg) = it.next() {
        match arg.as_str() {
            "--" if !literal => literal = true,
            "--all" | "-a" if !literal => all = true,
            "--max" | "-n" if !literal => {
                let n = it.next().and_then(|n| n.parse().ok()).filter(|n| *n > 0);
                max = n.ok_or("--max precisa de um número maior que zero")?;
            }
            "--only" if !literal => {
                only = Some(it.next().ok_or("--only precisa de pastas, arquivos ou conteudo")?.as_str());
            }
            s if !literal && s.starts_with('-') => return Err(format!("opção desconhecida: {s} ({USAGE})")),
            s if text.is_none() => text = Some(s.to_string()),
            s if folder.is_none() => folder = Some(cwd.join(s)),
            s => return Err(format!("argumento a mais: {s} (texto com espaço vai entre aspas)")),
        }
    }
    let text = text.filter(|t| !t.trim().is_empty()).ok_or(USAGE)?;
    let mut options = Options {
        text,
        folder: folder.unwrap_or_else(|| cwd.to_path_buf()),
        folders: only.is_none(),
        files: only.is_none(),
        content: only.is_none(),
        max,
        all,
    };
    for kind in only.into_iter().flat_map(|o| o.split(',')) {
        match kind.trim() {
            "pastas" => options.folders = true,
            "arquivos" => options.files = true,
            "conteudo" | "conteúdo" => options.content = true,
            k => return Err(format!("--only não conhece {k}: use pastas, arquivos ou conteudo")),
        }
    }
    Ok(options)
}

/// Em largura: o que está mais perto da pasta aparece primeiro. Não segue links nem junções.
fn scan(o: &Options) -> Found {
    let needle = o.text.to_lowercase();
    let mut found = Found::default();
    let mut queue = VecDeque::from([o.folder.clone()]);
    while let Some(dir) = queue.pop_front() {
        let done = (!o.folders || found.folders.more)
            && (!o.files || found.files.more)
            && (!o.content || found.content.more);
        if done {
            break;
        }
        let Ok(entries) = fs::read_dir(&dir) else {
            found.unreadable += 1;
            continue;
        };
        let mut entries: Vec<_> = entries.flatten().collect();
        entries.sort_by_key(|e| e.file_name().to_string_lossy().to_lowercase());
        for entry in entries {
            let Ok(kind) = entry.file_type() else { continue };
            let path = entry.path();
            let name = entry.file_name().to_string_lossy().into_owned();
            let hit = name.to_lowercase().contains(&needle);
            if kind.is_dir() {
                // CACHEDIR.TAG: pasta de cache ou compilação com outro nome (o `target-test` do cargo).
                if !o.all && (SKIP_DIRS.contains(&name.as_str()) || path.join("CACHEDIR.TAG").is_file()) {
                    continue;
                }
                if o.folders && hit {
                    found.folders.push(relative(&path, &o.folder), o.max);
                }
                queue.push_back(path);
            } else if kind.is_file() {
                if o.files && hit {
                    found.files.push(relative(&path, &o.folder), o.max);
                }
                if o.content && !found.content.more {
                    search_content(&path, &needle, o, &mut found);
                }
            }
        }
    }
    found
}

fn search_content(path: &Path, needle: &str, o: &Options, found: &mut Found) {
    match fs::metadata(path) {
        Ok(m) if m.len() > MAX_FILE => {
            found.large += 1;
            return;
        }
        Ok(_) => {}
        Err(_) => {
            found.unreadable += 1;
            return;
        }
    }
    let Ok(bytes) = read_text(path) else {
        found.unreadable += 1;
        return;
    };
    let Some(bytes) = bytes else { return };
    for (i, line) in String::from_utf8_lossy(&bytes).lines().enumerate() {
        if line.to_lowercase().contains(needle) {
            let at = format!("{}:{}: {}", relative(path, &o.folder), i + 1, excerpt(line, needle));
            found.content.push(at, o.max);
            if found.content.more {
                return;
            }
        }
    }
}

/// Os bytes do arquivo; `None` num binário (imagem, executável: um NUL no começo), sem ler o resto dele.
fn read_text(path: &Path) -> std::io::Result<Option<Vec<u8>>> {
    let mut file = fs::File::open(path)?;
    let mut bytes = Vec::new();
    file.by_ref().take(8192).read_to_end(&mut bytes)?;
    if bytes.contains(&0) {
        return Ok(None);
    }
    file.read_to_end(&mut bytes)?;
    Ok(Some(bytes))
}

/// Trecho da linha em volta do texto achado (linhas de arquivo minificado são enormes).
fn excerpt(line: &str, needle: &str) -> String {
    let line = line.trim();
    let chars: Vec<char> = line.chars().collect();
    if chars.len() <= MAX_LINE {
        return clean(line);
    }
    let lower = line.to_lowercase();
    let at = lower.find(needle).map_or(0, |b| lower[..b].chars().count());
    let start = at.saturating_sub(MAX_LINE / 4).min(chars.len() - MAX_LINE);
    let end = start + MAX_LINE;
    let text: String = chars[start..end].iter().collect();
    let (before, after) = (if start > 0 { "…" } else { "" }, if end < chars.len() { "…" } else { "" });
    format!("{before}{}{after}", clean(&text))
}

/// Sem caracteres de controle: um arquivo com sequências de escape não mexe no terminal.
fn clean(s: &str) -> String {
    s.chars().map(|c| if c.is_control() { ' ' } else { c }).collect()
}

fn relative(path: &Path, root: &Path) -> String {
    clean(&path.strip_prefix(root).unwrap_or(path).to_string_lossy().replace('\\', "/"))
}

fn render(found: &Found, o: &Options) -> String {
    let mut out = Vec::new();
    for (title, group) in [("Pastas", &found.folders), ("Arquivos", &found.files), ("Conteúdo", &found.content)] {
        if group.hits.is_empty() {
            continue;
        }
        let plus = if group.more { "+" } else { "" };
        out.push(format!("{title} ({}{plus})", group.hits.len()));
        out.extend(group.hits.iter().map(|h| format!("  {h}")));
        if group.more {
            out.push("  … há mais (--max N mostra mais)".into());
        }
        out.push(String::new());
    }
    if out.is_empty() {
        out.push(format!("nada encontrado para \"{}\" em {}", clean(&o.text), o.folder.display()));
    }
    if found.large > 0 {
        out.push(format!("{} arquivo(s) acima de 2 MB ficaram fora da busca no conteúdo", found.large));
    }
    if found.unreadable > 0 {
        out.push(format!("{} item(ns) não puderam ser lidos", found.unreadable));
    }
    out.join("\n").trim_end().to_string()
}

#[cfg(test)]
mod tests {
    use super::*;

    fn v(args: &[&str]) -> Vec<String> {
        args.iter().map(|a| a.to_string()).collect()
    }

    /// raiz/ com a/b/Alvo/, alvo.txt, notas.md (cita o alvo), bin.dat, node_modules/alvo/ e cache/alvo/
    fn fixture(name: &str) -> PathBuf {
        let root = std::env::temp_dir().join(format!("termo-find-{name}-{}", std::process::id()));
        let _ = fs::remove_dir_all(&root);
        fs::create_dir_all(root.join("a/b/Alvo")).unwrap();
        fs::create_dir_all(root.join("node_modules/alvo")).unwrap();
        fs::create_dir_all(root.join("cache/alvo")).unwrap();
        fs::write(root.join("cache/CACHEDIR.TAG"), "").unwrap();
        fs::write(root.join("a/alvo.txt"), "nada").unwrap();
        fs::write(root.join("a/notas.md"), "um\nachei o ALVO\x1b[31m\n").unwrap();
        fs::write(root.join("bin.dat"), b"\0alvo").unwrap();
        root
    }

    #[test]
    fn finds_folders_files_and_content() {
        let root = fixture("geral");
        let found = scan(&parse(&v(&["alvo"]), &root).unwrap());
        assert_eq!(found.folders.hits, ["a/b/Alvo"]);
        assert_eq!(found.files.hits, ["a/alvo.txt"]);
        assert_eq!(found.content.hits, ["a/notas.md:2: achei o ALVO [31m"]);
        fs::remove_dir_all(&root).unwrap();
    }

    #[test]
    fn all_only_and_max() {
        let root = fixture("opcoes");
        let found = scan(&parse(&v(&["alvo", "--all", "--only", "pastas"]), &root).unwrap());
        assert_eq!(found.folders.hits, ["cache/alvo", "node_modules/alvo", "a/b/Alvo"]);
        assert!(found.files.hits.is_empty() && found.content.hits.is_empty());
        let found = scan(&parse(&v(&["a", "--only", "arquivos", "--max", "1"]), &root).unwrap());
        assert_eq!(found.files.hits.len(), 1);
        assert!(found.files.more);
        fs::remove_dir_all(&root).unwrap();
    }

    #[test]
    fn parses_and_refuses() {
        let cwd = Path::new("x");
        assert_eq!(parse(&v(&["t", "sub"]), cwd).unwrap().folder, cwd.join("sub"));
        assert_eq!(parse(&v(&["--", "--all"]), cwd).unwrap().text, "--all");
        for bad in [&[][..], &[" "], &["t", "a", "b"], &["t", "--x"], &["t", "--max", "0"], &["t", "--only", "y"]] {
            assert!(parse(&v(bad), cwd).is_err(), "{bad:?}");
        }
    }

    #[test]
    fn long_line_keeps_the_match() {
        let line = format!("{}alvo{}", "x".repeat(500), "y".repeat(500));
        let cut = excerpt(&line, "alvo");
        assert!(cut.contains("alvo") && cut.starts_with('…') && cut.ends_with('…'));
        assert!(cut.chars().count() <= MAX_LINE + 2);
    }
}
