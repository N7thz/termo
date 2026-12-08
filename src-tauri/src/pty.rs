//! Sessões de PTY (ConPTY no Windows) com saída em lotes e controle de vazão.
//!
//! Fluxo de uma sessão:
//! - leitor: lê o PTY e manda os pedaços num canal limitado (se encher, o leitor para e o
//!   processo filho fica bloqueado na escrita: é o backpressure);
//! - emissor: junta os pedaços por alguns ms, decodifica UTF-8 sem partir caracteres e envia
//!   ao frontend. Se o frontend tiver mais de `HIGH_WATERMARK` bytes sem confirmar (`ack`),
//!   o emissor espera;
//! - vigia: espera o processo terminar, guarda o código de saída e fecha o PTY, o que encerra
//!   o leitor e faz o emissor mandar o evento `exit`.

use std::collections::HashMap;
use std::io::{Read, Write};
use std::path::{Path, PathBuf};
use std::sync::atomic::{AtomicBool, AtomicU32, Ordering};
use std::sync::mpsc::{self, RecvTimeoutError};
use std::sync::{Arc, Condvar, Mutex};
use std::thread;
use std::time::{Duration, Instant};

use portable_pty::{native_pty_system, ChildKiller, CommandBuilder, MasterPty, PtySize};
use serde::Serialize;

use crate::agent_status::{self, AgentState};
use crate::shell::is_internal_env;

const READ_BUF: usize = 64 * 1024;
const BATCH_WINDOW: Duration = Duration::from_millis(6);
const BATCH_MAX: usize = 256 * 1024;
const HIGH_WATERMARK: usize = 1024 * 1024;
const LOW_WATERMARK: usize = 256 * 1024;
/// Se o frontend parar de confirmar (bug ou aba travada), não congela a saída para sempre.
const ACK_TIMEOUT: Duration = Duration::from_secs(2);

#[derive(Clone, Serialize)]
#[serde(tag = "kind", rename_all = "camelCase")]
pub enum PtyEvent {
    /// `bytes` é o valor que o frontend devolve no `ack` depois de desenhar.
    Data { data: String, bytes: usize },
    Exit { code: Option<u32> },
    /// Estado do Claude Code da aba, vindo dos hooks (ver `agent_status`).
    Agent { state: AgentState },
}

pub struct SpawnSpec<'a> {
    pub shell: &'a Path,
    pub args: Vec<String>,
    pub cwd: PathBuf,
    pub cols: u16,
    pub rows: u16,
}

struct Flow {
    unacked: Mutex<usize>,
    cv: Condvar,
    closed: AtomicBool,
}

impl Flow {
    fn wait_for_room(&self) {
        let guard = self.unacked.lock().unwrap();
        if *guard <= HIGH_WATERMARK {
            return;
        }
        let _ = self
            .cv
            .wait_timeout_while(guard, ACK_TIMEOUT, |n| *n > LOW_WATERMARK && !self.closed.load(Ordering::Relaxed));
    }

    fn add(&self, n: usize) {
        *self.unacked.lock().unwrap() += n;
    }

    fn ack(&self, n: usize) {
        let mut g = self.unacked.lock().unwrap();
        *g = g.saturating_sub(n);
        self.cv.notify_all();
    }

    fn close(&self) {
        self.closed.store(true, Ordering::Relaxed);
        self.cv.notify_all();
    }
}

struct Session {
    owner: String,
    master: Mutex<Box<dyn MasterPty + Send>>,
    writer: Mutex<Box<dyn Write + Send>>,
    killer: Mutex<Box<dyn ChildKiller + Send + Sync>>,
    flow: Arc<Flow>,
    /// Pid do shell, para encerrar o que ele abriu ("Forçar parada" da barra do servidor).
    pid: Option<u32>,
}

#[derive(Default)]
pub struct PtyManager {
    sessions: Mutex<HashMap<u32, Arc<Session>>>,
    next_id: AtomicU32,
}

impl PtyManager {
    /// Abre o processo e começa a enviar eventos por `emit`. `emit` devolve `false` quando
    /// o destino sumiu (aba fechada), e aí a sessão é encerrada.
    pub fn spawn<F>(self: &Arc<Self>, owner: &str, spec: SpawnSpec, emit: F) -> Result<u32, String>
    where
        F: Fn(PtyEvent) -> bool + Send + Sync + 'static,
    {
        let emit = Arc::new(emit);
        let pair = native_pty_system()
            .openpty(PtySize { rows: spec.rows.max(1), cols: spec.cols.max(1), pixel_width: 0, pixel_height: 0 })
            .map_err(|e| format!("não foi possível abrir o pseudoterminal: {e}"))?;

        let mut cmd = CommandBuilder::new(spec.shell);
        cmd.args(&spec.args);
        cmd.cwd(&spec.cwd);
        for (key, _) in std::env::vars_os() {
            if is_internal_env(&key.to_string_lossy()) {
                cmd.env_remove(key);
            }
        }
        cmd.env("TERM", "xterm-256color");
        cmd.env("COLORTERM", "truecolor");
        cmd.env("TERM_PROGRAM", "termo");
        cmd.env("TERM_PROGRAM_VERSION", env!("CARGO_PKG_VERSION"));
        // O id sai antes do processo para os hooks do Claude saberem o arquivo de estado da aba.
        let id = self.next_id.fetch_add(1, Ordering::Relaxed) + 1;
        cmd.env(agent_status::ENV_VAR, agent_status::env_value(id));
        // O `claude` digitado no shell usa o mesmo arquivo de hooks da aba do Claude (shell::PWSH_CLAUDE_HOOKS).
        if let Some(hooks) = agent_status::settings_file() {
            cmd.env(crate::shell::CLAUDE_SETTINGS_ENV, hooks);
        }
        // A conta do Claude escolhida no Termo: o `claude` das abas lê este arquivo ao abrir (claude_account.rs).
        if let Some(account) = crate::claude_account::env_file() {
            cmd.env(crate::claude_account::ENV_VAR, account);
        }
        for (key, value) in crate::control::pty_env(id) {
            cmd.env(key, value);
        }

        let mut child = pair
            .slave
            .spawn_command(cmd)
            .map_err(|e| format!("não foi possível iniciar {}: {e}", spec.shell.display()))?;
        drop(pair.slave);

        let mut reader = pair.master.try_clone_reader().map_err(|e| e.to_string())?;
        let writer = pair.master.take_writer().map_err(|e| e.to_string())?;
        let flow = Arc::new(Flow { unacked: Mutex::new(0), cv: Condvar::new(), closed: AtomicBool::new(false) });

        self.sessions.lock().unwrap().insert(
            id,
            Arc::new(Session {
                owner: owner.to_string(),
                master: Mutex::new(pair.master),
                writer: Mutex::new(writer),
                killer: Mutex::new(child.clone_killer()),
                flow: flow.clone(),
                pid: child.process_id(),
            }),
        );

        let (tx, rx) = mpsc::sync_channel::<Vec<u8>>(64);
        thread::Builder::new()
            .name(format!("pty-{id}-read"))
            .spawn(move || {
                let mut buf = vec![0u8; READ_BUF];
                loop {
                    match reader.read(&mut buf) {
                        Ok(0) | Err(_) => break,
                        Ok(n) => {
                            if tx.send(buf[..n].to_vec()).is_err() {
                                break;
                            }
                        }
                    }
                }
            })
            .map_err(|e| e.to_string())?;

        let (closed, agent_emit) = (flow.clone(), emit.clone());
        let watched = agent_status::watch(
            id,
            move || closed.closed.load(Ordering::Relaxed),
            move |state| {
                agent_emit(PtyEvent::Agent { state });
            },
        );
        if let Err(e) = watched {
            log::warn!("sem vigia de estado do Claude na sessão {id}: {e}");
        }

        let exit_code = Arc::new(Mutex::new(None::<u32>));

        let code_slot = exit_code.clone();
        let mgr = Arc::clone(self);
        thread::Builder::new()
            .name(format!("pty-{id}-wait"))
            .spawn(move || {
                let code = child.wait().ok().map(|s| s.exit_code());
                *code_slot.lock().unwrap() = code;
                // Fecha o pseudoconsole: no Windows o leitor só recebe EOF depois disso.
                mgr.remove(id);
            })
            .map_err(|e| e.to_string())?;

        let mgr = Arc::clone(self);
        thread::Builder::new()
            .name(format!("pty-{id}-emit"))
            .spawn(move || {
                let mut carry = Vec::new();
                'outer: while let Ok(first) = rx.recv() {
                    let mut batch = first;
                    let deadline = Instant::now() + BATCH_WINDOW;
                    while batch.len() < BATCH_MAX {
                        let left = deadline.saturating_duration_since(Instant::now());
                        match rx.recv_timeout(left) {
                            Ok(more) => batch.extend_from_slice(&more),
                            Err(RecvTimeoutError::Timeout) => break,
                            Err(RecvTimeoutError::Disconnected) => break,
                        }
                    }
                    carry.extend_from_slice(&batch);
                    let text = take_utf8(&mut carry, false);
                    if text.is_empty() {
                        continue;
                    }
                    flow.wait_for_room();
                    let bytes = text.len();
                    flow.add(bytes);
                    if !emit(PtyEvent::Data { data: text, bytes }) {
                        mgr.kill(id);
                        break 'outer;
                    }
                }
                let rest = take_utf8(&mut carry, true);
                if !rest.is_empty() {
                    let bytes = rest.len();
                    emit(PtyEvent::Data { data: rest, bytes });
                }
                // O vigia grava o código antes de fechar o PTY; espera um pouco por garantia.
                let started = Instant::now();
                let code = loop {
                    if let Some(c) = *exit_code.lock().unwrap() {
                        break Some(c);
                    }
                    if started.elapsed() > Duration::from_millis(500) {
                        break None;
                    }
                    thread::sleep(Duration::from_millis(10));
                };
                emit(PtyEvent::Exit { code });
            })
            .map_err(|e| e.to_string())?;

        Ok(id)
    }

    fn get(&self, id: u32) -> Option<Arc<Session>> {
        self.sessions.lock().unwrap().get(&id).cloned()
    }

    fn remove(&self, id: u32) {
        if let Some(s) = self.sessions.lock().unwrap().remove(&id) {
            s.flow.close();
        }
    }

    pub fn write(&self, id: u32, data: &str) -> Result<(), String> {
        let s = self.get(id).ok_or("sessão encerrada")?;
        let mut w = s.writer.lock().unwrap();
        w.write_all(data.as_bytes()).and_then(|_| w.flush()).map_err(|e| e.to_string())
    }

    pub fn resize(&self, id: u32, cols: u16, rows: u16) -> Result<(), String> {
        if cols == 0 || rows == 0 {
            return Ok(());
        }
        let s = self.get(id).ok_or("sessão encerrada")?;
        let m = s.master.lock().unwrap();
        m.resize(PtySize { rows, cols, pixel_width: 0, pixel_height: 0 }).map_err(|e| e.to_string())
    }

    pub fn ack(&self, id: u32, bytes: usize) {
        if let Some(s) = self.get(id) {
            s.flow.ack(bytes);
        }
    }

    /// Mata o processo; o vigia remove a sessão quando ele terminar.
    pub fn kill(&self, id: u32) {
        if let Some(s) = self.get(id) {
            s.flow.close();
            let _ = s.killer.lock().unwrap().kill();
        }
    }

    /// Encerra à força o que o shell da sessão abriu (e os filhos deles), sem fechar o shell: é o
    /// "Forçar parada" de um servidor que ignorou o Ctrl+C. Devolve quantos processos foram encerrados.
    pub fn kill_children(&self, id: u32) -> usize {
        let Some(pid) = self.get(id).and_then(|s| s.pid) else { return 0 };
        let kids = crate::memory::children(pid);
        for kid in &kids {
            let mut cmd = std::process::Command::new("taskkill");
            cmd.args(["/F", "/T", "/PID", &kid.to_string()]);
            #[cfg(windows)]
            {
                use std::os::windows::process::CommandExt;
                cmd.creation_flags(0x0800_0000); // CREATE_NO_WINDOW
            }
            let _ = cmd.output();
        }
        kids.len()
    }

    /// Shells abertos (id, janela dona e pid), para o painel de portas achar a aba de cada processo.
    pub fn shells(&self) -> Vec<crate::ports::TabShell> {
        self.sessions
            .lock()
            .unwrap()
            .iter()
            .filter_map(|(id, s)| s.pid.map(|pid| crate::ports::TabShell { id: *id, owner: s.owner.clone(), pid }))
            .collect()
    }

    /// Mata as sessões de uma janela (recarregou, travou ou fechou).
    pub fn kill_owner(&self, owner: &str) {
        let ids: Vec<u32> = self.sessions.lock().unwrap().iter().filter(|(_, s)| s.owner == owner).map(|(id, _)| *id).collect();
        for id in ids {
            self.kill(id);
        }
    }

    pub fn kill_all(&self) {
        let ids: Vec<u32> = self.sessions.lock().unwrap().keys().copied().collect();
        for id in ids {
            self.kill(id);
        }
    }
}

/// Tira de `buf` o maior trecho UTF-8 completo. Um caractere partido no fim do lote fica
/// guardado para o próximo; bytes inválidos viram U+FFFD. Com `flush`, esvazia tudo.
pub fn take_utf8(buf: &mut Vec<u8>, flush: bool) -> String {
    match std::str::from_utf8(buf) {
        Ok(s) => {
            let out = s.to_owned();
            buf.clear();
            out
        }
        Err(e) => {
            let cut = if e.error_len().is_none() && !flush { e.valid_up_to() } else { buf.len() };
            let out = String::from_utf8_lossy(&buf[..cut]).into_owned();
            buf.drain(..cut);
            out
        }
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn keeps_split_char_for_next_batch() {
        let bytes = "ação".as_bytes();
        let mut buf = bytes[..2].to_vec(); // "a" + primeiro byte de "ç"
        assert_eq!(take_utf8(&mut buf, false), "a");
        assert_eq!(buf.len(), 1);
        buf.extend_from_slice(&bytes[2..]);
        assert_eq!(take_utf8(&mut buf, false), "ção");
        assert!(buf.is_empty());
    }

    #[test]
    fn replaces_invalid_bytes() {
        let mut buf = vec![b'a', 0xff, b'b'];
        assert_eq!(take_utf8(&mut buf, false), "a\u{fffd}b");
    }

    #[test]
    fn flush_drains_incomplete_tail() {
        let mut buf = vec![b'x', 0xc3];
        assert_eq!(take_utf8(&mut buf, true), "x\u{fffd}");
        assert!(buf.is_empty());
    }

    #[test]
    fn flow_ack_unblocks() {
        let flow = Arc::new(Flow { unacked: Mutex::new(0), cv: Condvar::new(), closed: AtomicBool::new(false) });
        flow.add(HIGH_WATERMARK + 10);
        let f = flow.clone();
        let t = thread::spawn(move || {
            thread::sleep(Duration::from_millis(50));
            f.ack(HIGH_WATERMARK);
        });
        let start = Instant::now();
        flow.wait_for_room();
        assert!(start.elapsed() < ACK_TIMEOUT);
        t.join().unwrap();
    }

    /// Ciclo de vida com o ConPTY de verdade; o `spawn` só precisa de um destino para os eventos.
    #[cfg(windows)]
    mod ciclo_de_vida {
        use super::*;
        use std::sync::mpsc::Receiver;

        /// Folga para máquina de CI lenta; os testes terminam bem antes.
        const DEADLINE: Duration = Duration::from_secs(30);

        struct Tab {
            id: u32,
            events: Receiver<PtyEvent>,
            output: String,
        }

        fn open(mgr: &Arc<PtyManager>, owner: &str, args: &[&str]) -> Tab {
            let (tx, events) = mpsc::channel();
            let spec = SpawnSpec {
                shell: Path::new("cmd.exe"),
                // `/d`: sem o AutoRun de quem roda os testes (o Clink, por exemplo, muda o prompt e a edição).
                args: ["/d"].iter().chain(args).map(|a| a.to_string()).collect(),
                cwd: std::env::temp_dir(),
                cols: 80,
                rows: 24,
            };
            let id = mgr.spawn(owner, spec, move |ev| tx.send(ev).is_ok()).unwrap();
            Tab { id, events, output: String::new() }
        }

        impl Tab {
            /// Faz o papel do frontend (confirma a saída e responde a posição do cursor, que o
            /// ConPTY pergunta ao abrir) até `stop` aceitar o que chegou ou a sessão sair.
            /// Devolve o código quando saiu.
            fn pump(&mut self, mgr: &PtyManager, stop: impl Fn(&str) -> bool) -> Option<Option<u32>> {
                let end = Instant::now() + DEADLINE;
                while !stop(&self.output) {
                    let left = end.saturating_duration_since(Instant::now());
                    match self.events.recv_timeout(left) {
                        Ok(PtyEvent::Data { data, bytes }) => {
                            assert_eq!(bytes, data.len());
                            mgr.ack(self.id, bytes);
                            if data.contains("\x1b[6n") {
                                let _ = mgr.write(self.id, "\x1b[1;1R");
                            }
                            self.output.push_str(&data);
                        }
                        Ok(PtyEvent::Exit { code }) => return Some(code),
                        Ok(PtyEvent::Agent { .. }) => {}
                        Err(e) => panic!("sessão {} sem resposta ({e}); saída: {:?}", self.id, self.output),
                    }
                }
                None
            }

            fn wait_exit(&mut self, mgr: &PtyManager) -> Option<u32> {
                self.pump(mgr, |_| false).expect("a sessão devia ter saído")
            }
        }

        #[test]
        fn echo_manda_a_saida_e_sai_com_codigo_zero() {
            let mgr = Arc::new(PtyManager::default());
            let mut tab = open(&mgr, "main", &["/c", "echo oi"]);
            assert_eq!(tab.wait_exit(&mgr), Some(0));
            assert!(tab.output.contains("oi"), "{:?}", tab.output);
            assert!(mgr.get(tab.id).is_none());
            assert!(mgr.write(tab.id, "x").is_err());
        }

        #[test]
        fn codigo_de_saida_chega_no_evento() {
            let mgr = Arc::new(PtyManager::default());
            let mut tab = open(&mgr, "main", &["/c", "exit 3"]);
            assert_eq!(tab.wait_exit(&mgr), Some(3));
        }

        #[test]
        fn kill_encerra_o_shell_e_remove_a_sessao() {
            let mgr = Arc::new(PtyManager::default());
            let mut tab = open(&mgr, "main", &["/k", "echo pronto"]);
            assert_eq!(tab.pump(&mgr, |out| out.contains("pronto")), None);
            assert!(mgr.get(tab.id).is_some());
            mgr.kill(tab.id);
            tab.wait_exit(&mgr);
            assert!(mgr.get(tab.id).is_none());
        }

        #[test]
        fn kill_owner_so_mata_as_sessoes_da_janela() {
            let mgr = Arc::new(PtyManager::default());
            let mut mine = [open(&mgr, "a", &["/k", "echo pronto"]), open(&mgr, "a", &["/k", "echo pronto"])];
            let mut other = open(&mgr, "b", &["/k", "echo pronto"]);
            for tab in mine.iter_mut().chain([&mut other]) {
                assert_eq!(tab.pump(&mgr, |out| out.contains("pronto")), None);
            }
            mgr.kill_owner("a");
            for tab in &mut mine {
                tab.wait_exit(&mgr);
                assert!(mgr.get(tab.id).is_none());
            }
            // A da outra janela continua viva e respondendo.
            assert!(mgr.get(other.id).is_some());
            mgr.write(other.id, "exit 7\r").unwrap();
            assert_eq!(other.wait_exit(&mgr), Some(7));
        }
    }
}
