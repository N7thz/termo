//! Portas TCP em escuta na máquina (painel de Portas), com o processo de cada uma e, quando ele descende do
//! shell de uma aba, qual aba. Lê a tabela do Windows (`GetExtendedTcpTable`), sem chamar o `netstat`.

use std::collections::HashMap;
use std::net::IpAddr;

use serde::Serialize;

/// Uma porta em escuta de um processo (IPv4 e IPv6 juntos).
#[derive(Debug, Clone, PartialEq, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct PortInfo {
    pub port: u16,
    pub pid: u32,
    /// Nome do executável (`node.exe`); vazio se o processo já saiu.
    pub process: String,
    /// Endereços em que escuta (`0.0.0.0`, `127.0.0.1`, `::`...).
    pub addresses: Vec<String>,
    /// Terminal (o `TERMO_PTY`) de cuja árvore o processo faz parte, nesta janela.
    pub pty_id: Option<u32>,
    /// Faz parte de uma aba de outra janela do Termo.
    pub other_window: bool,
    /// Do próprio Windows (serviços): a lista esconde por padrão.
    pub system: bool,
    /// Não dá para encerrar daqui: o Windows ou o próprio Termo.
    pub protected: bool,
}

/// Processo do instantâneo: pid do pai e nome do executável.
#[derive(Debug, Clone)]
pub struct Proc {
    pub parent: u32,
    pub name: String,
}

/// Shell de uma aba: id do terminal, rótulo da janela dona e pid.
#[derive(Debug, Clone)]
pub struct TabShell {
    pub id: u32,
    pub owner: String,
    pub pid: u32,
}

/// Processos do Windows que escutam portas e não são de quem programa.
const SYSTEM: &[&str] = &["system", "svchost.exe", "lsass.exe", "wininit.exe", "services.exe", "spoolsv.exe"];

/// `pid` e os pais dele, do mais próximo ao mais distante (sem ciclos: pid reaproveitado).
fn lineage(pid: u32, procs: &HashMap<u32, Proc>) -> Vec<u32> {
    let mut out = vec![pid];
    let mut at = pid;
    while let Some(p) = procs.get(&at) {
        if p.parent == 0 || out.contains(&p.parent) {
            break;
        }
        out.push(p.parent);
        at = p.parent;
    }
    out
}

/// Junta as linhas da tabela (porta, pid, endereço) em uma por porta e processo, com a aba de cada uma.
/// `window` é a janela que pergunta e `me` o pid do Termo.
pub fn assemble(
    rows: &[(u16, u32, IpAddr)],
    procs: &HashMap<u32, Proc>,
    shells: &[TabShell],
    window: &str,
    me: u32,
) -> Vec<PortInfo> {
    let mut out: Vec<PortInfo> = Vec::new();
    // Quem está acima do Termo: encerrar um deles (com os filhos) levaria o Termo junto.
    let ancestors = lineage(me, procs);
    for &(port, pid, addr) in rows {
        let addr = addr.to_string();
        if let Some(found) = out.iter_mut().find(|p| p.port == port && p.pid == pid) {
            if !found.addresses.contains(&addr) {
                found.addresses.push(addr);
            }
            continue;
        }
        let process = procs.get(&pid).map(|p| p.name.clone()).unwrap_or_default();
        let line = lineage(pid, procs);
        // O shell mais próximo na linha de pais é o da aba.
        let shell = line.iter().find_map(|p| shells.iter().find(|s| s.pid == *p));
        let system = pid <= 4 || SYSTEM.contains(&process.to_ascii_lowercase().as_str());
        // O Termo e o que é dele (WebView2, o controle pela linha de comando), fora das abas.
        let own = ancestors.contains(&pid) || (shell.is_none() && line.contains(&me));
        out.push(PortInfo {
            port,
            pid,
            process,
            addresses: vec![addr],
            pty_id: shell.filter(|s| s.owner == window).map(|s| s.id),
            other_window: shell.is_some_and(|s| s.owner != window),
            system,
            protected: pid <= 4 || own,
        });
    }
    out.sort_by_key(|p| (p.port, p.pid));
    out
}

/// Processo que roda dentro de uma aba (descende do shell dela), para a árvore das Sessões.
#[derive(Debug, Clone, PartialEq, Serialize)]
#[serde(rename_all = "camelCase")]
pub struct TabProcess {
    /// Terminal (o `TERMO_PTY`) da aba.
    pub pty_id: u32,
    pub pid: u32,
    /// Pid do pai: o shell da aba (nível 1) ou outro processo desta lista.
    pub parent: u32,
    /// Nome do executável (`node.exe`).
    pub name: String,
    /// Nível na árvore: 1 = aberto direto pelo shell.
    pub depth: u32,
    /// Memória física em uso (working set), em bytes; 0 quando o Windows não deixa ler.
    pub memory: u64,
}

/// Processos de apoio do console que não são de quem programa.
const CONSOLE: &[&str] = &["conhost.exe", "openconsole.exe"];

/// Os processos de cada aba desta janela (`window`), em pré-ordem (pai antes dos filhos, irmãos por pid).
pub fn tab_tree(shells: &[TabShell], procs: &HashMap<u32, Proc>, window: &str) -> Vec<TabProcess> {
    let mut kids: HashMap<u32, Vec<u32>> = HashMap::new();
    for (&pid, p) in procs {
        if pid != 0 && pid != p.parent {
            kids.entry(p.parent).or_default().push(pid);
        }
    }
    for list in kids.values_mut() {
        list.sort_unstable();
    }
    let mut out = Vec::new();
    for shell in shells.iter().filter(|s| s.owner == window) {
        // Pilha de (pid, pai, nível); `seen` corta ciclos de pid reaproveitado.
        let mut seen = vec![shell.pid];
        let mut stack: Vec<(u32, u32, u32)> =
            kids.get(&shell.pid).into_iter().flatten().rev().map(|&c| (c, shell.pid, 1)).collect();
        while let Some((pid, parent, depth)) = stack.pop() {
            if seen.contains(&pid) {
                continue;
            }
            seen.push(pid);
            let name = procs.get(&pid).map(|p| p.name.clone()).unwrap_or_default();
            if CONSOLE.contains(&name.to_ascii_lowercase().as_str()) {
                continue;
            }
            out.push(TabProcess { pty_id: shell.id, pid, parent, name, depth, memory: 0 });
            if let Some(children) = kids.get(&pid) {
                stack.extend(children.iter().rev().map(|&c| (c, pid, depth + 1)));
            }
        }
    }
    out
}

/// Processos das abas desta janela agora, com a memória de cada um.
pub fn tab_processes(shells: &[TabShell], window: &str) -> Result<Vec<TabProcess>, String> {
    #[cfg(windows)]
    {
        let mut list = tab_tree(shells, &win::processes(), window);
        for p in &mut list {
            p.memory = crate::memory::working_set(p.pid);
        }
        Ok(list)
    }
    #[cfg(not(windows))]
    {
        let _ = (shells, window);
        Err("os processos só são listados no Windows".into())
    }
}

#[cfg(windows)]
mod win {
    use std::collections::HashMap;
    use std::ffi::c_void;
    use std::net::{IpAddr, Ipv4Addr, Ipv6Addr};

    use windows::Win32::Foundation::{CloseHandle, ERROR_INSUFFICIENT_BUFFER, NO_ERROR};
    use windows::Win32::NetworkManagement::IpHelper::{
        GetExtendedTcpTable, MIB_TCP6ROW_OWNER_PID, MIB_TCP6TABLE_OWNER_PID, MIB_TCPROW_OWNER_PID,
        MIB_TCPTABLE_OWNER_PID, TCP_TABLE_OWNER_PID_LISTENER,
    };
    use windows::Win32::Networking::WinSock::{AF_INET, AF_INET6};
    use windows::Win32::System::Diagnostics::ToolHelp::{
        CreateToolhelp32Snapshot, Process32FirstW, Process32NextW, PROCESSENTRY32W, TH32CS_SNAPPROCESS,
    };

    use super::Proc;

    /// A tabela crua das portas em escuta de uma família. `u32` para o alinhamento das linhas.
    fn table(family: u16) -> Result<Vec<u32>, String> {
        let mut size = 0u32;
        let mut buf: Vec<u32> = Vec::new();
        // A tabela pode crescer entre pedir o tamanho e ler: tenta de novo.
        for _ in 0..5 {
            let ptr = (!buf.is_empty()).then_some(buf.as_mut_ptr() as *mut c_void);
            // SAFETY: `ptr` aponta para um buffer de pelo menos `size` bytes (ou é nulo, para pedir o tamanho).
            let code = unsafe {
                GetExtendedTcpTable(ptr, &mut size, false, u32::from(family), TCP_TABLE_OWNER_PID_LISTENER, 0)
            };
            if code == NO_ERROR.0 && !buf.is_empty() {
                return Ok(buf);
            }
            if code != NO_ERROR.0 && code != ERROR_INSUFFICIENT_BUFFER.0 {
                return Err(format!("o Windows não listou as portas (erro {code})"));
            }
            buf = vec![0u32; (size as usize).div_ceil(4).max(1)];
        }
        Err("o Windows não listou as portas".into())
    }

    /// A porta vem em ordem de rede nos 16 bits de baixo.
    fn port_of(raw: u32) -> u16 {
        u16::from_be(raw as u16)
    }

    /// (porta, pid, endereço) de tudo que está em escuta.
    pub fn listeners() -> Result<Vec<(u16, u32, IpAddr)>, String> {
        let mut out = Vec::new();
        let v4 = table(AF_INET.0)?;
        // SAFETY: o buffer foi preenchido pelo Windows no formato MIB_TCPTABLE_OWNER_PID, com `dwNumEntries` linhas.
        unsafe {
            let t = v4.as_ptr() as *const MIB_TCPTABLE_OWNER_PID;
            let first = std::ptr::addr_of!((*t).table) as *const MIB_TCPROW_OWNER_PID;
            for i in 0..(*t).dwNumEntries as usize {
                let row = &*first.add(i);
                let addr = Ipv4Addr::from(row.dwLocalAddr.to_ne_bytes());
                out.push((port_of(row.dwLocalPort), row.dwOwningPid, IpAddr::V4(addr)));
            }
        }
        let v6 = table(AF_INET6.0)?;
        // SAFETY: idem, no formato MIB_TCP6TABLE_OWNER_PID.
        unsafe {
            let t = v6.as_ptr() as *const MIB_TCP6TABLE_OWNER_PID;
            let first = std::ptr::addr_of!((*t).table) as *const MIB_TCP6ROW_OWNER_PID;
            for i in 0..(*t).dwNumEntries as usize {
                let row = &*first.add(i);
                let addr = Ipv6Addr::from(row.ucLocalAddr);
                out.push((port_of(row.dwLocalPort), row.dwOwningPid, IpAddr::V6(addr)));
            }
        }
        Ok(out)
    }

    /// Pai e nome de todos os processos.
    pub fn processes() -> HashMap<u32, Proc> {
        let mut out = HashMap::new();
        // SAFETY: instantâneo de processos lido com a estrutura do tamanho informado e fechado no fim.
        unsafe {
            let Ok(snap) = CreateToolhelp32Snapshot(TH32CS_SNAPPROCESS, 0) else { return out };
            let mut e = PROCESSENTRY32W { dwSize: std::mem::size_of::<PROCESSENTRY32W>() as u32, ..Default::default() };
            if Process32FirstW(snap, &mut e).is_ok() {
                loop {
                    let len = e.szExeFile.iter().position(|c| *c == 0).unwrap_or(e.szExeFile.len());
                    let name = String::from_utf16_lossy(&e.szExeFile[..len]);
                    out.insert(e.th32ProcessID, Proc { parent: e.th32ParentProcessID, name });
                    if Process32NextW(snap, &mut e).is_err() {
                        break;
                    }
                }
            }
            let _ = CloseHandle(snap);
        }
        out
    }
}

/// Portas em escuta agora, vistas pela janela `window`.
pub fn list(shells: &[TabShell], window: &str) -> Result<Vec<PortInfo>, String> {
    #[cfg(windows)]
    {
        Ok(assemble(&win::listeners()?, &win::processes(), shells, window, std::process::id()))
    }
    #[cfg(not(windows))]
    {
        let _ = (shells, window);
        Err("as portas só são listadas no Windows".into())
    }
}

/// Encerra o processo `pid` (e os filhos dele). Só se ele ainda escuta em `port`: entre a lista e o clique o
/// processo pode ter saído e o pid ter sido reaproveitado.
pub fn kill(port: u16, pid: u32, shells: &[TabShell], window: &str) -> Result<(), String> {
    let found = list(shells, window)?.into_iter().find(|p| p.port == port && p.pid == pid);
    let Some(found) = found else { return Err(format!("a porta {port} não é mais do processo {pid}")) };
    if found.protected {
        return Err("esse processo é do Windows ou do próprio Termo".into());
    }
    let mut cmd = std::process::Command::new("taskkill");
    cmd.args(["/F", "/T", "/PID", &pid.to_string()]);
    #[cfg(windows)]
    {
        use std::os::windows::process::CommandExt;
        cmd.creation_flags(0x0800_0000); // CREATE_NO_WINDOW
    }
    let out = cmd.output().map_err(|e| format!("não deu para chamar o taskkill: {e}"))?;
    if out.status.success() {
        Ok(())
    } else {
        Err(format!("o Windows não deixou encerrar o processo {pid} (pode precisar de administrador)"))
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    fn proc(parent: u32, name: &str) -> Proc {
        Proc { parent, name: name.into() }
    }

    #[test]
    fn joins_addresses_and_finds_the_tab() {
        let procs = HashMap::from([
            (100, proc(1, "termo.exe")),
            (200, proc(100, "pwsh.exe")),
            (210, proc(200, "bun.exe")),
            (220, proc(210, "node.exe")),
            (300, proc(100, "msedgewebview2.exe")),
            (400, proc(100, "cmd.exe")),
            (410, proc(400, "python.exe")),
            (900, proc(1, "svchost.exe")),
        ]);
        let shells = [
            TabShell { id: 7, owner: "main".into(), pid: 200 },
            TabShell { id: 8, owner: "termo-2".into(), pid: 400 },
        ];
        let v4: IpAddr = "0.0.0.0".parse().unwrap();
        let v6: IpAddr = "::".parse().unwrap();
        let rows = [(5173, 220, v4), (5173, 220, v6), (9000, 300, v4), (8000, 410, v4), (135, 900, v4), (445, 4, v4)];
        let list = assemble(&rows, &procs, &shells, "main", 100);
        let by = |port: u16| list.iter().find(|p| p.port == port).unwrap();
        assert_eq!(list.iter().map(|p| p.port).collect::<Vec<_>>(), [135, 445, 5173, 8000, 9000]);
        assert_eq!(by(5173).addresses, ["0.0.0.0", "::"]);
        assert_eq!((by(5173).pty_id, by(5173).protected, by(5173).process.as_str()), (Some(7), false, "node.exe"));
        // Aba de outra janela: não há aba para ir daqui, mas continua dando para encerrar.
        assert_eq!((by(8000).pty_id, by(8000).other_window, by(8000).protected), (None, true, false));
        // Filho do Termo fora das abas (WebView2) não se encerra.
        assert!(by(9000).protected && !by(9000).system);
        assert!(by(135).system && !by(135).protected);
        assert!(by(445).system && by(445).protected);
    }

    #[test]
    fn ancestors_of_termo_are_protected_and_cycles_stop() {
        let procs = HashMap::from([(10, proc(11, "node.exe")), (11, proc(10, "a.exe")), (100, proc(50, "termo.exe")), (50, proc(1, "node.exe"))]);
        let ip: IpAddr = "127.0.0.1".parse().unwrap();
        let list = assemble(&[(1, 10, ip), (2, 50, ip)], &procs, &[], "main", 100);
        assert!(!list[0].protected);
        assert!(list[1].protected);
    }

    #[test]
    fn tab_tree_lists_descendants_in_order_without_console_or_other_windows() {
        let procs = HashMap::from([
            (200, proc(100, "pwsh.exe")),
            (205, proc(200, "conhost.exe")),
            (230, proc(200, "cargo.exe")),
            (210, proc(200, "bun.exe")),
            (220, proc(210, "node.exe")),
            (400, proc(100, "cmd.exe")),
            (410, proc(400, "python.exe")),
            (500, proc(501, "a.exe")),
            (501, proc(500, "b.exe")),
        ]);
        let shells = [
            TabShell { id: 7, owner: "main".into(), pid: 200 },
            TabShell { id: 8, owner: "termo-2".into(), pid: 400 },
            TabShell { id: 9, owner: "main".into(), pid: 500 },
        ];
        let tree = tab_tree(&shells, &procs, "main");
        let rows: Vec<_> = tree.iter().map(|p| (p.pty_id, p.pid, p.parent, p.depth)).collect();
        assert_eq!(rows, [(7, 210, 200, 1), (7, 220, 210, 2), (7, 230, 200, 1), (9, 501, 500, 1)]);
    }

    #[cfg(windows)]
    #[test]
    fn lists_a_port_opened_here() {
        let socket = std::net::TcpListener::bind("127.0.0.1:0").unwrap();
        let port = socket.local_addr().unwrap().port();
        let found = list(&[], "main").unwrap().into_iter().find(|p| p.port == port).unwrap();
        assert_eq!(found.pid, std::process::id());
        assert_eq!(found.addresses, ["127.0.0.1"]);
        // É o próprio processo: não se encerra.
        assert!(found.protected);
        assert!(kill(port, found.pid, &[], "main").is_err());
    }
}
