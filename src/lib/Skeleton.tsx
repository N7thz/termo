// Esqueleto de carregamento: barras na forma do conteúdo que vai chegar, para a lista não pular quando chega.
// A cor sai do texto do tema (8%), então funciona em menu translúcido, cartão e tema claro ou escuro.

const BAR = 'block animate-pulse rounded-[4px] bg-text/[0.08] motion-reduce:animate-none'

/** Larguras fixas e variadas: parecem texto de verdade e não mudam a cada render. */
const WIDTHS = ['72%', '48%', '86%', '58%', '66%', '40%', '78%', '54%']

type BarProps = { className?: string; width?: string }

/** Uma barra solta, com a altura de uma linha de texto (ajuste por `className`). */
export function SkeletonBar({ className = 'h-2.5', width }: BarProps) {
  return <span aria-hidden className={`${BAR} ${className}`} style={width ? { width } : undefined} />
}

type RowsProps = {
  /** Quantas linhas desenhar: o número típico de itens, não o máximo. */
  rows?: number
  /** Texto para leitor de tela ("Carregando branches"). */
  label: string
  /** Desenha um quadradinho no lugar do ícone de cada linha. */
  icon?: boolean
  /** Segunda barra curta à direita (caminho, versão, contagem). */
  trailing?: boolean
  /** Segunda linha menor embaixo do texto (item de duas linhas: nome + detalhe). */
  sub?: boolean
  /** Classes de cada linha: use as mesmas do item real para a altura bater. */
  rowClassName?: string
  className?: string
}

/** Linhas de lista em carregamento. Cada linha tem o espaçamento do item real, então nada pula quando ele chega. */
export function SkeletonRows({
  rows = 3,
  label,
  icon = false,
  trailing = false,
  sub = false,
  rowClassName = 'px-2.5 py-[5px]',
  className = '',
}: RowsProps) {
  return (
    <div role="status" aria-label={label} aria-busy="true" className={`flex flex-col ${className}`}>
      {Array.from({ length: rows }, (_, i) => (
        // biome-ignore lint/suspicious/noArrayIndexKey: linhas fixas, sem identidade própria
        <div key={i} className={`flex items-center gap-3 ${rowClassName}`}>
          {icon && <SkeletonBar className="size-3.5 flex-none" />}
          {/* Altura de uma linha de 13px: a barra fica no meio dela, como o texto. */}
          {sub ? (
            <span className="flex min-w-0 flex-1 flex-col gap-1.5 py-[3px]">
              <SkeletonBar className="h-2.5" width={WIDTHS[i % WIDTHS.length]} />
              <SkeletonBar className="h-2" width={WIDTHS[(i + 3) % WIDTHS.length]} />
            </span>
          ) : (
            <span className="flex h-[1.25em] min-w-0 flex-1 items-center">
              <SkeletonBar className="h-2.5" width={WIDTHS[i % WIDTHS.length]} />
            </span>
          )}
          {trailing && <SkeletonBar className="h-2 w-12 flex-none" />}
        </div>
      ))}
    </div>
  )
}
