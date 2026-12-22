import type { Settings } from './types'

/** Mesmos limites do Rust (src-tauri/src/settings/). */
export const FONT_MIN = 9
export const FONT_MAX = 32

export const DEFAULT_SETTINGS: Settings = {
  startWithClaude: false,
  fontFamily: "'JetBrains Mono', 'Cascadia Code', 'Fira Code', Consolas, monospace",
  fontSize: 14,
  defaultCwd: '',
  shellPredictions: true,
  theme: 'system',
  highlights: {
    fileLinks: true,
    severity: true,
    gitHashes: true,
    network: true,
    logLevels: true,
    diffs: true,
    timestamps: true,
    uuids: true,
    stackTraces: true,
    fileNames: true,
    rules: [{ pattern: String.raw`\b(TODO|FIXME|HACK)\b`, color: '#e0af68', notify: false, mark: false }],
  },
  layout: { sidebar: true, sidebarCollapsed: false, statusBar: true, diffBadge: true },
  profiles: [
    { id: 'trabalho', name: 'Trabalho', color: 'green', cwd: '', pinned: [], agent: '' },
    { id: 'pessoal', name: 'Pessoal', color: 'yellow', cwd: '', pinned: [], agent: '' },
  ],
  linkTarget: 'panel',
  interfaceSize: 'medium',
  restoreSession: true,
  inputEditor: false,
  notifications: { enabled: true, claude: true, commands: true, commandSecs: 30 },
  usage: { mode: 'session', weekAlert: 25, notify: true },
  workflows: [],
  globalHotkey: '',
  autoUpdate: true,
  restoreOutput: true,
  defaultShell: 'auto',
  historySearch: true,
  tray: {
    enabled: false,
    closeToTray: false,
    minimizeToTray: false,
    launchAtLogin: false,
    startHidden: false,
    lightBackground: true,
  },
  background: {
    enabled: false,
    images: [],
    target: 'terminal',
    opacity: 20,
    blur: 0,
    fit: 'cover',
    changeSecs: 0,
    shuffle: false,
    glow: true,
    glowStrength: 50,
  },
  layouts: [],
  dimInactivePane: true,
  minimumContrast: 1,
  oscClipboard: true,
  oscNotifications: true,
  keybindings: {},
  stickyCommand: true,
  autoOpenJson: true,
  dimOldBlocks: true,
  customThemes: [],
  statusItems: [],
  potatoMode: false,
  setupDone: false,
}

/** Mesmos níveis do Rust (CONTRAST_LEVELS em src-tauri/src/settings/). */
export const CONTRAST_LEVELS = [
  { value: 1, label: 'Desligado' },
  { value: 3, label: 'Leve' },
  { value: 4.5, label: 'Forte (WCAG AA)' },
  { value: 7, label: 'Máximo (WCAG AAA)' },
] as const

/** Mesmos limites do Rust (MAX_PROFILES / MAX_PINNED em src-tauri/src/settings/). */
export const MAX_PROFILES = 9
export const MAX_PINNED = 12

/** Mesmos limites do Rust (MAX_RULES / MAX_PATTERN em src-tauri/src/settings/). */
export const MAX_RULES = 20
export const MAX_PATTERN = 200

export function clampFontSize(n: number): number {
  if (!Number.isFinite(n)) return DEFAULT_SETTINGS.fontSize
  return Math.min(FONT_MAX, Math.max(FONT_MIN, Math.round(n)))
}
