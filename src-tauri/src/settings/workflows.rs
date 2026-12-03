//! Comandos salvos com parâmetros.

use serde::{Deserialize, Serialize};

#[derive(Clone, Debug, Serialize, Deserialize, PartialEq, Default)]
#[serde(rename_all = "camelCase", default)]
pub struct Workflow {
    /// 1 a 60 caracteres.
    pub name: String,
    /// 1 a 2000 caracteres; `{{param}}` vira um campo para preencher antes de rodar.
    pub command: String,
    /// Até 200 caracteres.
    pub description: String,
}

pub const MAX_WORKFLOWS: usize = 50;

pub(super) fn sanitize_workflows(list: Vec<Workflow>) -> Vec<Workflow> {
    list.into_iter()
        .map(|w| Workflow {
            name: w.name.trim().to_string(),
            command: w.command.trim().to_string(),
            description: w.description.trim().to_string(),
        })
        .filter(|w| {
            let n = w.name.chars().count();
            (1..=60).contains(&n)
                && !w.command.is_empty()
                && w.command.chars().count() <= 2000
                && w.description.chars().count() <= 200
        })
        .take(MAX_WORKFLOWS)
        .collect()
}
