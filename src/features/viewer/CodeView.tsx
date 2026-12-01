/** Código só de leitura: números de linha, cores de sintaxe quando há, e a linha pedida em destaque. */
import { Button } from '@ui-sdk/react/button'
import { useEffect, useMemo, useRef, useState } from 'react'
import type { ThemedToken } from 'shiki/core'
import { textButton } from '../code-review/styles'
import { languageOf, windowOf } from './files'
import { tokenize } from './highlight'

/** Linhas desenhadas de uma vez; o resto aparece em "Mostrar tudo". */
const MAX_LINES = 5000

interface Props {
  path: string
  text: string
  line?: number
  wrap: boolean
  fontFamily: string
}

export function CodeView({ path, text, line, wrap, fontFamily }: Props) {
  const lines = useMemo(() => text.replace(/\n$/, '').split('\n'), [text])
  const [tokens, setTokens] = useState<ThemedToken[][] | null>(null)
  const [all, setAll] = useState(false)
  const target = useRef<HTMLDivElement>(null)

  useEffect(() => {
    let alive = true
    setTokens(null)
    // Sem cores (linguagem desconhecida ou falha), o texto já está na tela.
    tokenize(text, languageOf(path))
      .then((t) => alive && setTokens(t))
      .catch((err) => console.warn('[termo] destaque de sintaxe', err))
    return () => {
      alive = false
    }
  }, [path, text])

  // biome-ignore lint/correctness/useExhaustiveDependencies: rola de novo quando muda o arquivo ou a linha
  useEffect(() => {
    target.current?.scrollIntoView({ block: 'center' })
  }, [path, line])

  const { start, end } = all ? { start: 0, end: lines.length } : windowOf(lines.length, line, MAX_LINES)
  const digits = String(lines.length).length

  return (
    <div className="termo-code py-2 text-[12.5px]/[1.6]" style={{ fontFamily }}>
      {end - start < lines.length && (
        <div className="flex items-center gap-2 px-3 pb-2 font-sans text-[12px] text-muted">
          Mostrando as linhas {start + 1} a {end} de {lines.length}.
          <Button className={textButton} onClick={() => setAll(true)}>
            Mostrar tudo
          </Button>
        </div>
      )}
      <div className={wrap ? '' : 'w-max min-w-full'}>
        {lines.slice(start, end).map((content, i) => {
          const n = start + i + 1
          return (
            <div
              key={n}
              ref={n === line ? target : undefined}
              className={`flex ${n === line ? 'bg-accent/15' : ''}`}
              aria-current={n === line ? 'true' : undefined}
            >
              <span
                aria-hidden
                className="flex-none px-3 text-right text-muted/70 tabular-nums select-none"
                style={{ minWidth: `calc(${digits}ch + 1.5rem)` }}
              >
                {n}
              </span>
              <span
                className={`min-w-0 flex-1 pr-4 ${wrap ? 'whitespace-pre-wrap [overflow-wrap:anywhere]' : 'whitespace-pre'}`}
              >
                {tokens?.[n - 1]
                  ? tokens[n - 1].map((t) => (
                      <span
                        key={t.offset}
                        style={{
                          color: t.color,
                          fontStyle: (t.fontStyle ?? 0) & 1 ? 'italic' : undefined,
                          fontWeight: (t.fontStyle ?? 0) & 2 ? 600 : undefined,
                        }}
                      >
                        {t.content}
                      </span>
                    ))
                  : content}
                {content === '' && ' '}
              </span>
            </div>
          )
        })}
      </div>
    </div>
  )
}
