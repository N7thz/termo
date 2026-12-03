/** Visualizador rápido: o arquivo só para ler, com cores de sintaxe, prévia de Markdown e de imagem. */
import { Button } from '@ui-sdk/react/button'
import { Code, Copy, ExternalLink, Eye, FileText, WrapText } from 'lucide-react'
import { lazy, Suspense, useCallback, useEffect, useState } from 'react'
import { copyText } from '../../lib/clipboard'
import { ipc } from '../../lib/ipc'
import { Scroller } from '../../lib/Scroller'
import { SkeletonRows } from '../../lib/Skeleton'
import { iconButton, textButton } from '../code-review/styles'
import { CodeView } from './CodeView'
import { Frame, Notice } from './Frame'
import { fileName, folderOf, formatSize, isImage, isMarkdown } from './files'
import type { Screen } from './store'
import type { FileContent } from './types'

const Markdown = lazy(() => import('./Markdown'))

interface Props {
  screen: Extract<Screen, { kind: 'view' }>
  visible: boolean
  fontFamily: string
  onClose: () => void
}

export function FileViewer({ screen, visible, fontFamily, onClose }: Props) {
  const { path, cwd, line, column } = screen
  const [file, setFile] = useState<FileContent | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [image, setImage] = useState<string | null>(null)
  const [wrap, setWrap] = useState(true)
  // Um link com linha abre no código; sem linha, o Markdown abre na prévia.
  const [preview, setPreview] = useState(line == null)
  const [copied, setCopied] = useState(false)

  const load = useCallback(() => {
    setError(null)
    ipc
      .viewerRead(path, cwd)
      .then((f) => {
        setFile(f)
        if (f.binary && isImage(f.path)) {
          ipc
            .imagePreview(f.path)
            .then((p) => setImage(p.dataUrl))
            .catch((err) => console.warn('[termo]', err))
        }
      })
      .catch((err) => setError(String(err)))
  }, [path, cwd])

  useEffect(load, [load])

  const full = file?.path ?? path
  const markdown = isMarkdown(full)
  const readable = file && !file.binary && !file.tooBig
  const showPreview = markdown && preview
  const openOutside = () => void ipc.openInEditor(full, line, column, cwd).catch((err) => setError(String(err)))

  const outside = (
    <Button className={textButton} onClick={openOutside}>
      <ExternalLink aria-hidden size={13} /> Abrir no VS Code
    </Button>
  )

  return (
    <Frame
      label={`Visualizador: ${fileName(full)}`}
      icon={<FileText size={14} />}
      title={fileName(full)}
      detail={[folderOf(full), file ? formatSize(file.size) : null, 'só leitura'].filter(Boolean).join(' · ')}
      visible={visible}
      onClose={onClose}
      actions={
        <>
          {readable && markdown && (
            <Button
              className={textButton}
              onClick={() => setPreview(!preview)}
              title={preview ? 'Mostrar o texto do arquivo' : 'Mostrar o Markdown formatado'}
            >
              {preview ? <Code aria-hidden size={13} /> : <Eye aria-hidden size={13} />}
              {preview ? 'Código' : 'Prévia'}
            </Button>
          )}
          {readable && !showPreview && (
            <Button
              className={iconButton}
              aria-label="Quebrar as linhas longas"
              aria-pressed={wrap}
              title="Quebrar as linhas longas"
              onClick={() => setWrap(!wrap)}
            >
              <WrapText aria-hidden size={14} />
            </Button>
          )}
          <Button
            className={iconButton}
            aria-label="Copiar o caminho"
            title={copied ? 'Caminho copiado' : 'Copiar o caminho'}
            onClick={() => void copyText(full).then((ok) => ok && setCopied(true))}
          >
            <Copy aria-hidden size={13} />
          </Button>
          {outside}
        </>
      }
    >
      {error ? (
        <Notice>
          <p className="m-0" role="alert">
            {error}
          </p>
          <Button className={textButton} onClick={load}>
            Tentar de novo
          </Button>
        </Notice>
      ) : !file ? (
        <SkeletonRows rows={12} label="Abrindo o arquivo" rowClassName="h-5 px-4" className="pt-3" />
      ) : file.tooBig ? (
        <Notice>
          <p className="m-0">Arquivo grande demais para mostrar aqui ({formatSize(file.size)}; o limite é 2 MB).</p>
          {outside}
        </Notice>
      ) : file.binary ? (
        image ? (
          <div className="grid min-h-0 flex-1 place-items-center overflow-auto p-4">
            <img src={image} alt={fileName(full)} className="max-h-full max-w-full object-contain" />
          </div>
        ) : (
          <Notice>
            <p className="m-0">Arquivo binário: não há texto para mostrar.</p>
            {outside}
          </Notice>
        )
      ) : (
        <>
          {file.lossy && (
            <p className="m-0 flex-none border-b border-hairline px-3 py-1.5 text-[12px] text-muted" role="status">
              O arquivo não é UTF-8: alguns caracteres podem aparecer trocados.
            </p>
          )}
          {file.text === '' ? (
            <Notice>Arquivo vazio.</Notice>
          ) : (
            <Scroller className="min-h-0 flex-1">
              {showPreview ? (
                <Suspense fallback={<SkeletonRows rows={8} label="Montando a prévia" rowClassName="h-5 px-6" />}>
                  <Markdown path={full} text={file.text} />
                </Suspense>
              ) : (
                <CodeView path={full} text={file.text} line={line} wrap={wrap} fontFamily={fontFamily} />
              )}
            </Scroller>
          )}
        </>
      )}
    </Frame>
  )
}
