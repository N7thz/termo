import {
  Eye,
  File,
  FileArchive,
  FileBraces,
  FileCode,
  FileCog,
  FileImage,
  FileMusic,
  FileSpreadsheet,
  FileTerminal,
  FileText,
  FileVideoCamera,
  FolderOpen,
  type LucideIcon,
  Presentation,
  SquareArrowOutUpRight,
} from 'lucide-react'
import { useEffect, useState } from 'react'
import { ipc } from '../../lib/ipc'
import { toast } from '../../lib/toast'
import { formatSize } from '../viewer/files'
import { openViewer } from '../viewer/store'
import { type FileIcon, type FileInfo, type FileTone, fileType, formatModified } from './fileTypes'

/** Arquivo sob o mouse e onde mostrar o card, em px dentro da área do terminal. */
export interface FileCardTarget {
  path: string
  line?: number
  column?: number
  cwd: string | null
  /** Coluna do mouse e topo/fundo da linha do caminho. */
  x: number
  lineTop: number
  lineBottom: number
  /** Tamanho da área do terminal (para o card não sair dela). */
  width: number
  height: number
}

const ICONS: Record<FileIcon, LucideIcon> = {
  text: FileText,
  sheet: FileSpreadsheet,
  slides: Presentation,
  image: FileImage,
  video: FileVideoCamera,
  audio: FileMusic,
  archive: FileArchive,
  json: FileBraces,
  code: FileCode,
  config: FileCog,
  run: FileTerminal,
  file: File,
}

const TONES: Record<FileTone, string> = {
  red: 'var(--tone-red, var(--muted))',
  blue: 'var(--tone-blue, var(--muted))',
  green: 'var(--tone-green, var(--muted))',
  yellow: 'var(--tone-yellow, var(--muted))',
  magenta: 'var(--tone-magenta, var(--muted))',
  cyan: 'var(--tone-cyan, var(--muted))',
  accent: 'var(--accent)',
  muted: 'var(--muted)',
}

const WIDTH = 296
/** Altura com os botões, só para saber se cabe embaixo da linha. */
const HEIGHT = 98
const GAP = 4

type State = { state: 'loading' } | { state: 'ok'; info: FileInfo } | { state: 'error'; message: string }

/** Mensagem curta para o que o backend recusou ou não achou. */
function errorText(raw: string): string {
  if (raw.startsWith('arquivo não encontrado')) return 'Não encontrado'
  if (raw.startsWith('caminhos de rede')) return 'Caminho de rede: não é aberto'
  return raw
}

const BUTTON =
  'inline-flex h-7.5 flex-1 cursor-pointer items-center justify-center gap-1.5 rounded-md text-[12px] text-muted transition-colors duration-100 hover:bg-surface-hover hover:text-text focus-visible:outline-2 focus-visible:outline-accent active:bg-border motion-reduce:transition-none'
const PRIMARY =
  'bg-[color-mix(in_srgb,var(--accent)_14%,transparent)] text-accent hover:bg-[color-mix(in_srgb,var(--accent)_22%,transparent)] hover:text-accent'

/**
 * Card de um arquivo citado na saída (ao parar o mouse no caminho): ícone e rótulo pelo tipo, tamanho, data
 * e as ações Visualizar (no Termo), Abrir (app padrão, só o que não roda nada) e Pasta.
 */
export function FileCard({
  target,
  onClose,
  onPointerEnter,
  onPointerLeave,
}: {
  target: FileCardTarget
  onClose: () => void
  onPointerEnter: () => void
  onPointerLeave: () => void
}) {
  const [data, setData] = useState<State>({ state: 'loading' })
  const { path, cwd, line, column } = target
  const type = fileType(path)
  const Icon = ICONS[type.icon]
  const tone = TONES[type.tone]
  const name = path.split(/[\\/]/).pop() || path

  useEffect(() => {
    let alive = true
    setData({ state: 'loading' })
    ipc.fileInfo(path, cwd).then(
      (info) => alive && setData({ state: 'ok', info }),
      (err) => alive && setData({ state: 'error', message: errorText(String(err)) }),
    )
    return () => {
      alive = false
    }
  }, [path, cwd])

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => e.key === 'Escape' && onClose()
    window.addEventListener('keydown', onKey, true)
    return () => window.removeEventListener('keydown', onKey, true)
  }, [onClose])

  // Embaixo da linha; sem espaço, em cima. Sempre dentro da área do terminal.
  const below = target.lineBottom + GAP + HEIGHT <= target.height
  // Em cima, preso pela base: sem os botões (erro, carregando) o card é mais baixo e ainda assim encosta na linha.
  const place = below ? { top: target.lineBottom + GAP } : { bottom: target.height - target.lineTop + GAP }
  const left = Math.min(Math.max(GAP, target.x - 24), Math.max(GAP, target.width - WIDTH - GAP))

  const run = (action: () => Promise<void>, fail: string) => {
    onClose()
    void action().catch((err) => toast.error(fail, { description: String(err) }))
  }
  const info = data.state === 'ok' ? data.info : null
  const meta =
    data.state === 'loading'
      ? type.label
      : data.state === 'error'
        ? data.message
        : [type.label, formatSize(data.info.size), data.info.modified ? formatModified(data.info.modified) : '']
            .filter(Boolean)
            .join(' · ')
  const primary = type.viewable ? 'view' : info?.openable ? 'open' : 'folder'

  return (
    <div
      role="dialog"
      aria-label={`Arquivo ${name}`}
      // O `before` cobre o vão até a linha: o mouse passa do caminho ao card sem sair dos dois.
      className="absolute z-30 flex before:absolute before:inset-x-0 before:-inset-y-1.5 before:-z-1 animate-fade-in flex-col gap-2 rounded-[10px] border border-hairline bg-material-thick p-2.5 font-sans text-[12px] text-text shadow-pop backdrop-blur-[28px] motion-reduce:animate-none reduced-transparency:bg-surface reduced-transparency:backdrop-blur-none"
      style={{ left, ...place, width: WIDTH }}
      onPointerEnter={onPointerEnter}
      onPointerLeave={onPointerLeave}
      onMouseDown={(e) => e.stopPropagation()}
    >
      <div className="flex min-w-0 items-center gap-2.5">
        <span
          aria-hidden
          className="grid size-9 flex-none place-items-center rounded-lg"
          style={{ color: tone, background: `color-mix(in srgb, ${tone} 14%, transparent)` }}
        >
          <Icon size={18} strokeWidth={1.75} />
        </span>
        <div className="min-w-0 flex-1">
          <div className="truncate font-semibold" title={info?.path ?? path}>
            {name}
            {line ? <span className="font-normal text-muted">:{line}</span> : null}
          </div>
          <div
            className={`truncate text-[11.5px] ${data.state === 'error' ? 'text-(--tone-red,var(--muted))' : 'text-muted'}`}
            aria-live="polite"
          >
            {meta}
            {data.state === 'loading' && <span className="text-muted"> · …</span>}
          </div>
        </div>
      </div>
      {info && (
        <div className="flex gap-1">
          {type.viewable && (
            <button
              type="button"
              className={`${BUTTON} ${primary === 'view' ? PRIMARY : ''}`}
              onClick={() => {
                onClose()
                openViewer({ path: info.path, line, column, cwd })
              }}
            >
              <Eye size={13} aria-hidden />
              Visualizar
            </button>
          )}
          {info.openable && (
            <button
              type="button"
              className={`${BUTTON} ${primary === 'open' ? PRIMARY : ''}`}
              title="Abrir no app padrão do Windows"
              onClick={() => run(() => ipc.fileOpen(info.path, cwd), 'Não deu para abrir o arquivo')}
            >
              <SquareArrowOutUpRight size={13} aria-hidden />
              Abrir
            </button>
          )}
          <button
            type="button"
            className={`${BUTTON} ${primary === 'folder' ? PRIMARY : ''}`}
            title="Mostrar na pasta, com o arquivo selecionado"
            onClick={() => run(() => ipc.fileReveal(info.path, cwd), 'Não deu para abrir a pasta')}
          >
            <FolderOpen size={13} aria-hidden />
            Pasta
          </button>
        </div>
      )}
    </div>
  )
}
