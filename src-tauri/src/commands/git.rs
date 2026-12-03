//! Git: branches, cópias, histórico e stashes (git.rs, worktree.rs, gitlog.rs).

use super::blocking;
use crate::{git, gitlog, paths, review, worktree};

/// Branch e alterações do git da pasta; `None` fora de repositório.
#[tauri::command]
pub async fn git_info(cwd: String) -> Option<git::GitInfo> {
    let dir = std::path::Path::new(&cwd);
    // A pasta vem do prompt (OSC 633), que qualquer saída pode imitar: nada de pasta de rede (ver paths).
    if paths::is_network_path(&cwd) || !dir.is_dir() {
        return None;
    }
    git::git_info(dir)
}

/// Branches locais e remotas da pasta; `None` fora de repositório.
#[tauri::command]
pub async fn git_branches(cwd: String) -> Option<Vec<git::Branch>> {
    if paths::is_network_path(&cwd) {
        return None;
    }
    git::branches(std::path::Path::new(&cwd))
}

/// Troca de branch (`git switch`); devolve a mensagem do git se ele recusar.
#[tauri::command]
pub async fn git_switch(cwd: String, branch: String) -> Result<(), String> {
    git::switch_branch(std::path::Path::new(&cwd), &branch)
}

/// Cria a branch a partir do HEAD e troca para ela (`git switch -c`); devolve a mensagem do git se ele recusar.
#[tauri::command]
pub async fn git_create_branch(cwd: String, branch: String) -> Result<(), String> {
    git::create_branch(std::path::Path::new(&cwd), &branch)
}

/// Projeto de cada pasta, para agrupar as abas: o nome da raiz do repositório git que a contém, senão o da
/// própria pasta. `None` para pasta que não existe. Pastas repetidas consultam o git uma vez só.
#[tauri::command]
pub async fn project_names(cwds: Vec<String>) -> Vec<Option<String>> {
    tauri::async_runtime::spawn_blocking(move || {
        let mut seen: std::collections::HashMap<String, Option<String>> = std::collections::HashMap::new();
        cwds.into_iter()
            .take(256)
            .map(|cwd| {
                seen.entry(cwd.clone())
                    .or_insert_with(|| {
                        let dir = std::path::Path::new(&cwd);
                        if !dir.is_dir() {
                            return None;
                        }
                        let root = review::root_of(dir).unwrap_or_else(|| dir.to_path_buf());
                        root.file_name().map(|n| n.to_string_lossy().into_owned())
                    })
                    .clone()
            })
            .collect()
    })
    .await
    .unwrap_or_default()
}

/// Cópias (`git worktree`) do repositório da pasta.
#[tauri::command]
pub async fn worktree_list(cwd: String) -> Result<worktree::WorktreeList, String> {
    worktree::list(std::path::Path::new(&cwd))
}

/// Cria a cópia `<nome>` na branch `termo/<nome>`, ao lado do repositório.
#[tauri::command]
pub async fn worktree_create(cwd: String, name: String) -> Result<worktree::Worktree, String> {
    worktree::create(std::path::Path::new(&cwd), &name)
}

/// Junta a cópia na branch da pasta principal e a remove; devolve quantos commits entraram.
#[tauri::command]
pub async fn worktree_merge(cwd: String, path: String) -> Result<u32, String> {
    worktree::merge(std::path::Path::new(&cwd), &path)
}

/// Apaga a cópia, os commits e as alterações dela.
#[tauri::command]
pub async fn worktree_discard(cwd: String, path: String) -> Result<(), String> {
    worktree::discard(std::path::Path::new(&cwd), &path)
}

#[tauri::command]
pub async fn git_log(cwd: String, skip: usize, limit: usize, all: bool) -> Result<Option<gitlog::LogPage>, String> {
    blocking(move || gitlog::log(std::path::Path::new(&cwd), skip, limit, all)).await
}

#[tauri::command]
pub async fn git_commit_detail(cwd: String, hash: String) -> Result<gitlog::CommitDetail, String> {
    blocking(move || gitlog::commit_detail(std::path::Path::new(&cwd), &hash)).await
}

#[tauri::command]
pub async fn git_commit_diff(cwd: String, hash: String, path: String) -> Result<review::FileDiff, String> {
    blocking(move || gitlog::commit_diff(std::path::Path::new(&cwd), &hash, &path)).await
}

#[tauri::command]
pub async fn git_stashes(cwd: String) -> Result<Vec<gitlog::Stash>, String> {
    blocking(move || gitlog::stashes(std::path::Path::new(&cwd))).await
}

#[tauri::command]
pub async fn git_stash_apply(cwd: String, index: u32, hash: String) -> Result<(), String> {
    blocking(move || gitlog::stash_apply(std::path::Path::new(&cwd), index, &hash)).await
}

#[tauri::command]
pub async fn git_stash_drop(cwd: String, index: u32, hash: String) -> Result<(), String> {
    blocking(move || gitlog::stash_drop(std::path::Path::new(&cwd), index, &hash)).await
}
