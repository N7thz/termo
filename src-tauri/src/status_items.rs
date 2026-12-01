//! Itens próprios da barra de status: roda o comando do item (guardado nas configurações) no PowerShell,
//! sem perfil e sem janela, com tempo limite, e devolve a primeira linha da saída.

use std::io::Read;
use std::path::Path;
use std::process::{Command, Stdio};
use std::sync::mpsc;
use std::time::{Duration, Instant};

pub const TIMEOUT: Duration = Duration::from_secs(10);
/// Quanto da saída é guardado (só a primeira linha interessa) e quanto da linha vai para a barra.
const MAX_OUTPUT: u64 = 8 * 1024;
const MAX_LINE: usize = 80;

/// Primeira linha com texto, sem sequências ANSI nem caracteres de controle, cortada em `MAX_LINE`.
pub fn first_line(output: &str) -> String {
    let mut clean = String::new();
    let mut chars = output.trim_start_matches('\u{feff}').chars().peekable();
    while let Some(c) = chars.next() {
        if c == '\u{1b}' {
            // CSI (`ESC [ ... letra`); outras sequências perdem só o ESC.
            if chars.next_if_eq(&'[').is_some() {
                for next in chars.by_ref() {
                    if ('\u{40}'..='\u{7e}').contains(&next) {
                        break;
                    }
                }
            }
        } else if c == '\n' || c == '\t' || !c.is_control() {
            clean.push(c);
        }
    }
    let line = clean.lines().map(str::trim).find(|l| !l.is_empty()).unwrap_or_default();
    if line.chars().count() > MAX_LINE {
        format!("{}…", line.chars().take(MAX_LINE - 1).collect::<String>())
    } else {
        line.to_string()
    }
}

fn kill_tree(pid: u32) {
    let mut cmd = Command::new("taskkill");
    cmd.args(["/F", "/T", "/PID", &pid.to_string()]);
    hide(&mut cmd);
    let _ = cmd.output();
}

fn hide(cmd: &mut Command) {
    #[cfg(windows)]
    {
        use std::os::windows::process::CommandExt;
        cmd.creation_flags(0x0800_0000); // CREATE_NO_WINDOW
    }
    #[cfg(not(windows))]
    let _ = cmd;
}

fn read_in_background(pipe: impl Read + Send + 'static) -> mpsc::Receiver<String> {
    let (tx, rx) = mpsc::channel();
    std::thread::spawn(move || {
        let mut pipe = pipe;
        let mut kept = Vec::new();
        let _ = (&mut pipe).take(MAX_OUTPUT).read_to_end(&mut kept);
        // O resto é descartado, para o processo não travar com o pipe cheio.
        let _ = std::io::copy(&mut pipe, &mut std::io::sink());
        let _ = tx.send(String::from_utf8_lossy(&kept).into_owned());
    });
    rx
}

/// Roda `command` no PowerShell `shell`, na pasta `cwd`. Erro: a primeira linha do stderr, o código de saída
/// ou o tempo esgotado.
pub fn run(shell: &Path, command: &str, cwd: &Path, timeout: Duration) -> Result<String, String> {
    let script = format!("[Console]::OutputEncoding = [Text.Encoding]::UTF8; $ProgressPreference = 'SilentlyContinue'; {command}");
    let mut cmd = Command::new(shell);
    cmd.args(["-NoLogo", "-NoProfile", "-NonInteractive", "-Command", &script])
        .current_dir(cwd)
        .stdin(Stdio::null())
        .stdout(Stdio::piped())
        .stderr(Stdio::piped());
    for (key, _) in std::env::vars_os() {
        if crate::shell::is_internal_env(&key.to_string_lossy()) {
            cmd.env_remove(key);
        }
    }
    hide(&mut cmd);
    let mut child = cmd.spawn().map_err(|e| format!("não deu para rodar: {e}"))?;
    let stdout = read_in_background(child.stdout.take().ok_or("sem saída")?);
    let stderr = read_in_background(child.stderr.take().ok_or("sem saída")?);
    let started = Instant::now();
    let status = loop {
        if let Some(status) = child.try_wait().map_err(|e| e.to_string())? {
            break status;
        }
        if started.elapsed() >= timeout {
            kill_tree(child.id());
            let _ = child.kill();
            let _ = child.wait();
            return Err(format!("passou de {} s", timeout.as_secs()));
        }
        std::thread::sleep(Duration::from_millis(25));
    };
    // Um processo deixado em segundo plano pode segurar o pipe: não espera para sempre.
    let wait = Duration::from_secs(1);
    let out = first_line(&stdout.recv_timeout(wait).unwrap_or_default());
    if status.success() {
        return Ok(out);
    }
    let err = first_line(&stderr.recv_timeout(wait).unwrap_or_default());
    Err(match (err.is_empty(), out.is_empty()) {
        (false, _) => err,
        (true, false) => out,
        (true, true) => format!("saiu com código {}", status.code().unwrap_or(-1)),
    })
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn takes_the_first_line_without_ansi() {
        assert_eq!(first_line("\n  \u{1b}[32mprod-cluster\u{1b}[0m  \r\nsegunda"), "prod-cluster");
        assert_eq!(first_line(""), "");
        let long = first_line(&"x".repeat(200));
        assert_eq!(long.chars().count(), MAX_LINE);
        assert!(long.ends_with('…'));
    }

    #[cfg(windows)]
    #[test]
    fn runs_with_errors_and_timeout() {
        let shell = crate::shell::detect_shell();
        let here = std::env::temp_dir();
        assert_eq!(run(&shell, "'olá'; 'dois'", &here, TIMEOUT).unwrap(), "olá");
        assert!(run(&shell, "exit 3", &here, TIMEOUT).unwrap_err().contains('3'));
        assert!(run(&shell, "Start-Sleep 30", &here, Duration::from_secs(2)).unwrap_err().contains("passou"));
    }
}
