//! Arquivos abertos dentro do Termo: leitura para o visualizador, gravação do editor do `termo edit` e
//! a comparação do `termo diff`.
//!
//! Os caminhos podem vir de links da saída do terminal: rede não é aberta (`editor::resolve_file`).
//! Gravar só vale para o arquivo que alguém pediu pela linha de comando ([`EditGrants`]), que é o
//! `termo edit`; a interface não escolhe onde escrever.

use std::collections::HashSet;
use std::io::Read;
use std::path::{Path, PathBuf};
use std::process::Command;
use std::sync::Mutex;
use std::time::UNIX_EPOCH;

use serde::Serialize;

/// Maior arquivo mostrado, editado ou comparado.
pub const MAX_TEXT: u64 = 2 * 1024 * 1024;
/// Diffs maiores que isso são cortados.
const MAX_DIFF: usize = 1024 * 1024;

/// Arquivos que o `termo edit` liberou para gravar nesta execução do app.
#[derive(Default)]
pub struct EditGrants(Mutex<HashSet<PathBuf>>);

impl EditGrants {
    pub fn grant(&self, path: &Path) {
        self.0.lock().unwrap().insert(path.to_path_buf());
    }

    pub fn allows(&self, path: &Path) -> bool {
        self.0.lock().unwrap().contains(path)
    }
}

#[derive(Debug, Clone, Default, PartialEq, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct FileContent {
    /// Caminho completo.
    pub path: String,
    pub size: u64,
    /// Texto com fins de linha `\n` (vazio para binário e grande demais).
    pub text: String,
    pub binary: bool,
    pub too_big: bool,
    /// Havia bytes que não são UTF-8: dá para ver, não para editar.
    pub lossy: bool,
    pub crlf: bool,
    pub bom: bool,
    /// Identifica a versão do disco, para o editor perceber que o arquivo mudou; vazio se não existe.
    pub stamp: String,
}

fn stamp(path: &Path) -> String {
    std::fs::metadata(path)
        .map(|m| {
            let modified = m.modified().ok().and_then(|t| t.duration_since(UNIX_EPOCH).ok()).map_or(0, |d| d.as_nanos());
            format!("{modified}-{}", m.len())
        })
        .unwrap_or_default()
}

fn is_binary(bytes: &[u8]) -> bool {
    bytes.iter().take(8000).any(|&b| b == 0)
}

/// Lê no máximo `MAX_TEXT` + 1 bytes: o arquivo pode crescer entre o `metadata` e a leitura.
fn read_limited(path: &Path) -> Result<Vec<u8>, String> {
    let file = std::fs::File::open(path).map_err(|e| format!("não foi possível abrir {}: {e}", path.display()))?;
    let mut bytes = Vec::new();
    file.take(MAX_TEXT + 1)
        .read_to_end(&mut bytes)
        .map_err(|e| format!("não foi possível ler {}: {e}", path.display()))?;
    Ok(bytes)
}

pub fn decode(bytes: &[u8]) -> (String, bool, bool, bool) {
    let bom = bytes.starts_with(&[0xEF, 0xBB, 0xBF]);
    let body = if bom { &bytes[3..] } else { bytes };
    let (text, lossy) = match std::str::from_utf8(body) {
        Ok(t) => (t.to_string(), false),
        Err(_) => (String::from_utf8_lossy(body).into_owned(), true),
    };
    let crlf = text.contains("\r\n");
    (if crlf { text.replace("\r\n", "\n") } else { text }, lossy, crlf, bom)
}

pub fn encode(text: &str, crlf: bool, bom: bool) -> Vec<u8> {
    let text = text.replace("\r\n", "\n");
    let text = if crlf { text.replace('\n', "\r\n") } else { text };
    let mut out = if bom { vec![0xEF, 0xBB, 0xBF] } else { Vec::new() };
    out.extend_from_slice(text.as_bytes());
    out
}

/// Conteúdo de um arquivo que existe.
pub fn content_of(file: &Path) -> Result<FileContent, String> {
    let size = std::fs::metadata(file).map_err(|e| e.to_string())?.len();
    let mut out = FileContent { path: file.display().to_string(), size, stamp: stamp(file), ..Default::default() };
    if size > MAX_TEXT {
        out.too_big = true;
        return Ok(out);
    }
    let bytes = read_limited(file)?;
    if bytes.len() as u64 > MAX_TEXT {
        out.too_big = true;
    } else if is_binary(&bytes) {
        out.binary = true;
    } else {
        (out.text, out.lossy, out.crlf, out.bom) = decode(&bytes);
    }
    Ok(out)
}

/// Arquivo citado (relativo a `cwd`) para o visualizador.
pub fn read(path: &str, cwd: Option<&str>) -> Result<FileContent, String> {
    content_of(&crate::editor::resolve_file(path, cwd)?)
}

/// Arquivo do `termo edit`: o que ainda não existe abre vazio (o git manda o fim de linha dele).
pub fn open_for_edit(grants: &EditGrants, path: &str) -> Result<FileContent, String> {
    let file = Path::new(path);
    if !grants.allows(file) {
        return Err("esse arquivo não foi pedido pelo termo edit".into());
    }
    if !file.exists() {
        return Ok(FileContent { path: path.to_string(), crlf: cfg!(windows), ..Default::default() });
    }
    content_of(file)
}

/// Grava o texto do editor. `expected` é o `stamp` lido: se o disco mudou, recusa com `CHANGED`
/// (a interface pergunta antes de sobrescrever, chamando de novo sem `expected`).
pub const CHANGED: &str = "o arquivo mudou no disco";

pub fn save(
    grants: &EditGrants,
    path: &str,
    text: &str,
    crlf: bool,
    bom: bool,
    expected: Option<&str>,
) -> Result<String, String> {
    let file = Path::new(path);
    if !grants.allows(file) {
        return Err("esse arquivo não foi pedido pelo termo edit".into());
    }
    if text.len() as u64 > 2 * MAX_TEXT {
        return Err("texto grande demais".into());
    }
    if expected.is_some_and(|e| e != stamp(file)) {
        return Err(CHANGED.into());
    }
    std::fs::write(file, encode(text, crlf, bom)).map_err(|e| format!("não foi possível salvar: {e}"))?;
    Ok(stamp(file))
}

#[derive(Debug, Clone, PartialEq, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct Comparison {
    /// Diff unificado; vazio quando iguais ou binários.
    pub diff: String,
    pub binary: bool,
    pub truncated: bool,
    /// Os mesmos bytes.
    pub identical: bool,
}

/// Compara dois arquivos quaisquer com o `git diff --no-index` (não precisa de repositório).
pub fn compare(left: &str, right: &str) -> Result<Comparison, String> {
    let left = crate::editor::resolve_file(left, None)?;
    let right = crate::editor::resolve_file(right, None)?;
    for file in [&left, &right] {
        if std::fs::metadata(file).map_err(|e| e.to_string())?.len() > MAX_TEXT {
            return Err(format!("arquivo grande demais para comparar (limite de 2 MB): {}", file.display()));
        }
    }
    let (a, b) = (read_limited(&left)?, read_limited(&right)?);
    let mut out = Comparison { diff: String::new(), binary: false, truncated: false, identical: a == b };
    if out.identical {
        return Ok(out);
    }
    if is_binary(&a) || is_binary(&b) {
        out.binary = true;
        return Ok(out);
    }
    let mut cmd = Command::new("git");
    // Fora de repositório (pasta temporária): nada de `.git/config` ou `.gitattributes` de quem está perto.
    cmd.current_dir(std::env::temp_dir())
        .args(["-c", "core.quotepath=off", "-c", "core.fsmonitor=false", "diff", "--no-index", "--no-color"])
        .args(["--no-ext-diff", "--no-textconv", "--ignore-cr-at-eol", "--"])
        .arg(&left)
        .arg(&right);
    #[cfg(windows)]
    {
        use std::os::windows::process::CommandExt;
        cmd.creation_flags(0x0800_0000);
    }
    let result = cmd.output().map_err(|e| format!("não foi possível rodar o git: {e}"))?;
    // 0: sem diferença; 1: com diferença; o resto é erro.
    if !matches!(result.status.code(), Some(0 | 1)) {
        return Err(String::from_utf8_lossy(&result.stderr).trim().to_string());
    }
    let mut diff = String::from_utf8_lossy(&result.stdout).into_owned();
    if diff.len() > MAX_DIFF {
        let mut cut = MAX_DIFF;
        while !diff.is_char_boundary(cut) {
            cut -= 1;
        }
        diff.truncate(diff[..cut].rfind('\n').map_or(cut, |i| i + 1));
        out.truncated = true;
    }
    out.diff = diff;
    Ok(out)
}

#[cfg(test)]
mod tests {
    use super::*;
    use std::fs;

    fn folder(name: &str) -> PathBuf {
        let dir = std::env::temp_dir().join(format!("termo-viewer-{name}-{}", std::process::id()));
        let _ = fs::remove_dir_all(&dir);
        fs::create_dir_all(&dir).unwrap();
        dir
    }

    fn text(path: &Path) -> String {
        path.to_string_lossy().into_owned()
    }

    #[test]
    fn keeps_line_endings_and_bom() {
        let bytes = b"\xEF\xBB\xBFum\r\ndois\r\n";
        let (decoded, lossy, crlf, bom) = decode(bytes);
        assert_eq!((decoded.as_str(), lossy, crlf, bom), ("um\ndois\n", false, true, true));
        assert_eq!(encode(&decoded, crlf, bom), bytes);
        assert!(decode(b"a\xFFb").1, "não é UTF-8");
    }

    #[test]
    fn binary_and_too_big() {
        let dir = folder("read");
        fs::write(dir.join("b.bin"), [1u8, 0, 2]).unwrap();
        fs::write(dir.join("grande.txt"), vec![b'a'; MAX_TEXT as usize + 1]).unwrap();
        assert!(content_of(&dir.join("b.bin")).unwrap().binary);
        let big = content_of(&dir.join("grande.txt")).unwrap();
        assert!(big.too_big && big.text.is_empty());
        assert!(read("nao-existe", Some(&text(&dir))).is_err());
        let _ = fs::remove_dir_all(dir);
    }

    #[test]
    fn saves_only_granted_and_detects_changes() {
        let dir = folder("save");
        let file = dir.join("msg.txt");
        let path = text(&file);
        let grants = EditGrants::default();
        assert!(save(&grants, &path, "x", false, false, None).is_err(), "sem liberação");
        assert!(open_for_edit(&grants, &path).is_err());
        grants.grant(&file);
        assert_eq!(open_for_edit(&grants, &path).unwrap().stamp, "", "arquivo novo");
        let first = save(&grants, &path, "um\n", false, false, Some("")).unwrap();
        fs::write(&file, "mudou por fora").unwrap();
        assert_eq!(save(&grants, &path, "dois\n", false, false, Some(&first)).unwrap_err(), CHANGED);
        save(&grants, &path, "dois\n", false, false, None).unwrap();
        assert_eq!(fs::read_to_string(&file).unwrap(), "dois\n");
        let _ = fs::remove_dir_all(dir);
    }

    #[test]
    fn compares_two_files() {
        if which::which("git").is_err() {
            return;
        }
        let dir = folder("diff");
        fs::write(dir.join("a.txt"), "1\n2\n").unwrap();
        fs::write(dir.join("b.txt"), "1\ndois\n").unwrap();
        fs::write(dir.join("c.txt"), "1\r\n2\r\n").unwrap();
        let (a, b, c) = (text(&dir.join("a.txt")), text(&dir.join("b.txt")), text(&dir.join("c.txt")));
        assert!(compare(&a, &b).unwrap().diff.contains("+dois"));
        assert!(compare(&a, &a).unwrap().identical);
        let eol = compare(&a, &c).unwrap();
        assert!(!eol.identical && !eol.diff.contains("@@"), "só o fim de linha muda");
        let _ = fs::remove_dir_all(dir);
    }
}
