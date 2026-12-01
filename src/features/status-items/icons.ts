import { Activity, Box, Cloud, Database, GitBranch, Globe, type LucideIcon, Server, Terminal } from 'lucide-react'

/** Ícones dos itens (os mesmos ids de `STATUS_ICONS` no Rust); `''` = sem ícone. */
export const ICONS: Record<string, { label: string; icon: LucideIcon | null }> = {
  '': { label: 'Sem ícone', icon: null },
  terminal: { label: 'Terminal', icon: Terminal },
  cloud: { label: 'Nuvem', icon: Cloud },
  box: { label: 'Caixa', icon: Box },
  database: { label: 'Banco de dados', icon: Database },
  git: { label: 'Git', icon: GitBranch },
  server: { label: 'Servidor', icon: Server },
  activity: { label: 'Atividade', icon: Activity },
  globe: { label: 'Globo', icon: Globe },
}
