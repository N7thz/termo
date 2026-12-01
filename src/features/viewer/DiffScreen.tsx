/** `termo diff a b`: o diff de dois arquivos quaisquer, com o mesmo desenho da revisão de código. */
import { Button } from '@ui-sdk/react/button'
import { ExternalLink, FileDiff as FileDiffIcon, RefreshCw, WrapText } from 'lucide-react'
import { type CSSProperties, useCallback, useEffect, useState } from 'react'
import { ipc } from '../../lib/ipc'
import { Scroller } from '../../lib/Scroller'
import { SkeletonRows } from '../../lib/Skeleton'
import { DiffView } from '../code-review/DiffView'
import { iconButton, textButton } from '../code-review/styles'
import { Frame, Notice } from './Frame'
import { fileName } from './files'
import type { Screen } from './store'
import type { Comparison } from './types'

interface Props {
  screen: Extract<Screen, { kind: 'diff' }>
  visible: boolean
  fontFamily: string
  colors: { added?: string; removed?: string }
  onClose: () => void
}

export function DiffScreen({ screen, visible, fontFamily, colors, onClose }: Props) {
  const { left, right } = screen
  const [result, setResult] = useState<Comparison | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [wrap, setWrap] = useState(true)

  const load = useCallback(() => {
    setError(null)
    setResult(null)
    ipc
      .compareFiles(left, right)
      .then(setResult)
      .catch((err) => setError(String(err)))
  }, [left, right])

  useEffect(load, [load])

  const message = !result
    ? null
    : result.identical
      ? 'Os dois arquivos são iguais.'
      : result.binary
        ? 'Os arquivos são diferentes, mas pelo menos um é binário: sem diff de texto.'
        : !result.diff.includes('\n@@')
          ? 'Só os fins de linha (CRLF e LF) são diferentes.'
          : null

  return (
    <Frame
      label={`Comparar ${fileName(left)} e ${fileName(right)}`}
      icon={<FileDiffIcon size={14} />}
      title={`${fileName(left)} ↔ ${fileName(right)}`}
      visible={visible}
      onClose={onClose}
      actions={
        <>
          <Button
            className={iconButton}
            aria-label="Quebrar as linhas longas"
            aria-pressed={wrap}
            title="Quebrar as linhas longas"
            onClick={() => setWrap(!wrap)}
          >
            <WrapText aria-hidden size={14} />
          </Button>
          <Button className={iconButton} aria-label="Comparar de novo" title="Comparar de novo" onClick={load}>
            <RefreshCw aria-hidden size={13} />
          </Button>
          <Button
            className={textButton}
            title={`Abre ${right} no VS Code`}
            onClick={() => void ipc.openInEditor(right).catch((err) => setError(String(err)))}
          >
            <ExternalLink aria-hidden size={13} /> Abrir no VS Code
          </Button>
        </>
      }
    >
      <div className="flex-none border-b border-hairline px-3 py-1.5 text-[11.5px] text-muted">
        <div className="truncate" title={left}>
          − {left}
        </div>
        <div className="truncate" title={right}>
          + {right}
        </div>
      </div>
      {error ? (
        <Notice>
          <p className="m-0" role="alert">
            {error}
          </p>
          <Button className={textButton} onClick={load}>
            Tentar de novo
          </Button>
        </Notice>
      ) : !result ? (
        <SkeletonRows rows={8} label="Comparando" rowClassName="h-5 px-4" className="pt-3" />
      ) : message ? (
        <Notice>{message}</Notice>
      ) : (
        <Scroller className="min-h-0 flex-1">
          <div
            style={
              {
                '--diff-add': colors.added ?? 'var(--accent)',
                '--diff-del': colors.removed ?? 'var(--claude)',
              } as CSSProperties
            }
          >
            <DiffView
              path={right}
              diff={{ diff: result.diff, binary: false, truncated: result.truncated }}
              wrap={wrap}
              fontFamily={fontFamily}
            />
          </div>
        </Scroller>
      )}
    </Frame>
  )
}
