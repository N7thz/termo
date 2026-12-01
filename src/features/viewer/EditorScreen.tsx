/**
 * Editor simples do `termo edit`: um campo de texto com salvar e fechar. Com `--wait` (mensagem de commit,
 * `git rebase`), o comando no terminal só termina quando esta tela fecha.
 */
import { Button } from '@ui-sdk/react/button'
import { FilePen, LoaderCircle } from 'lucide-react'
import { type KeyboardEvent, useCallback, useEffect, useState } from 'react'
import { ipc } from '../../lib/ipc'
import { SkeletonRows } from '../../lib/Skeleton'
import { primaryButton, textButton } from '../code-review/styles'
import { Frame, Notice } from './Frame'
import { fileName, folderOf, formatSize } from './files'
import type { Screen } from './store'
import type { FileContent } from './types'

/** Mensagem do Rust quando o arquivo mudou no disco desde a leitura (viewer.rs). */
const CHANGED = 'o arquivo mudou no disco'

interface Props {
  screen: Extract<Screen, { kind: 'edit' }>
  visible: boolean
  fontFamily: string
  onClose: () => void
}

/** Pergunta aberta na barra de baixo. */
type Question = 'discard' | 'overwrite' | null

export function EditorScreen({ screen, visible, fontFamily, onClose }: Props) {
  const { path, done } = screen
  const [file, setFile] = useState<FileContent | null>(null)
  const [text, setText] = useState('')
  const [saved, setSaved] = useState('')
  const [error, setError] = useState<string | null>(null)
  const [saving, setSaving] = useState(false)
  const [question, setQuestion] = useState<Question>(null)
  /** Fechar depois de resolver a pergunta de sobrescrever. */
  const [closeAfter, setCloseAfter] = useState(false)
  const [cursor, setCursor] = useState({ line: 1, column: 1 })

  const load = useCallback(() => {
    setError(null)
    setQuestion(null)
    ipc
      .editorOpen(path)
      .then((f) => {
        setFile(f)
        setText(f.text)
        setSaved(f.text)
      })
      .catch((err) => setError(String(err)))
  }, [path])

  useEffect(load, [load])

  /** Por que não dá para editar; o `--wait` falha com isso. */
  const refusal =
    file == null
      ? null
      : file.tooBig
        ? `Arquivo grande demais para editar aqui (${formatSize(file.size)}; o limite é 2 MB).`
        : file.binary
          ? 'Arquivo binário: não dá para editar como texto.'
          : file.lossy
            ? 'O arquivo não é UTF-8: salvar aqui estragaria os caracteres.'
            : null
  const dirty = file != null && !refusal && text !== saved

  const finish = () => {
    done?.(refusal ?? (file == null ? (error ?? undefined) : undefined))
    onClose()
  }

  const save = async (andClose: boolean, force = false) => {
    if (!file || refusal || saving) return
    setSaving(true)
    setCloseAfter(andClose)
    try {
      const stamp = await ipc.editorSave(path, text, file.crlf, file.bom, force ? null : file.stamp)
      setFile({ ...file, stamp })
      setSaved(text)
      setError(null)
      setQuestion(null)
      if (andClose) {
        done?.()
        onClose()
      }
    } catch (err) {
      if (String(err) === CHANGED) setQuestion('overwrite')
      else setError(String(err))
    } finally {
      setSaving(false)
    }
  }

  const askClose = () => (dirty ? setQuestion('discard') : finish())

  const onKeyDown = (e: KeyboardEvent<HTMLElement>) => {
    const mod = e.ctrlKey || e.metaKey
    if (mod && !e.shiftKey && !e.altKey && e.key.toLowerCase() === 's') {
      e.preventDefault()
      e.stopPropagation()
      void save(false)
    } else if (mod && e.key === 'Enter') {
      e.preventDefault()
      e.stopPropagation()
      void save(true)
    } else if (e.key === 'Escape' && question) {
      e.preventDefault()
      e.stopPropagation()
      setQuestion(null)
    }
  }

  const updateCursor = (area: HTMLTextAreaElement) => {
    const before = area.value.slice(0, area.selectionStart).split('\n')
    setCursor({ line: before.length, column: before[before.length - 1].length + 1 })
  }

  return (
    <Frame
      label={`Editor: ${fileName(path)}`}
      icon={<FilePen size={14} />}
      title={
        <>
          {fileName(path)}
          {dirty && (
            <span className="pl-1.5 text-accent" title="Mudanças não salvas">
              ●
            </span>
          )}
        </>
      }
      detail={[folderOf(path), file && !file.stamp ? 'arquivo novo' : null].filter(Boolean).join(' · ')}
      visible={visible}
      onClose={askClose}
      onKeyDown={onKeyDown}
      actions={
        <>
          <Button
            className={textButton}
            disabled={!dirty || saving}
            title="Salvar (Ctrl+S)"
            onClick={() => void save(false)}
          >
            Salvar
          </Button>
          <Button
            className={`${primaryButton} relative`}
            disabled={!file || !!refusal || saving}
            title="Salvar e fechar (Ctrl+Enter)"
            onClick={() => void save(true)}
          >
            <span className={saving ? 'invisible' : ''}>Salvar e fechar</span>
            {saving && <LoaderCircle aria-hidden size={14} className="absolute animate-spin" />}
          </Button>
        </>
      }
    >
      {done && (
        <p className="m-0 flex-none border-b border-hairline bg-accent/10 px-3 py-1.5 text-[12px]" role="status">
          O comando no terminal está esperando: ele continua quando você fechar esta tela.
        </p>
      )}
      {error && file && (
        <p
          className="m-0 flex-none border-b border-hairline px-3 py-1.5 text-[12px] text-(--tone-red,var(--claude))"
          role="alert"
        >
          {error}
        </p>
      )}
      {refusal ? (
        <Notice>{refusal}</Notice>
      ) : !file && error ? (
        <Notice>
          <p className="m-0" role="alert">
            {error}
          </p>
          <Button className={textButton} onClick={load}>
            Tentar de novo
          </Button>
        </Notice>
      ) : !file ? (
        <SkeletonRows rows={10} label="Abrindo o arquivo" rowClassName="h-5 px-4" className="pt-3" />
      ) : (
        <textarea
          data-autofocus
          aria-label={`Conteúdo de ${fileName(path)}`}
          className="min-h-0 w-full flex-1 resize-none border-0 bg-transparent px-4 py-3 text-[13px]/[1.6] whitespace-pre text-text outline-none [tab-size:4]"
          style={{ fontFamily }}
          spellCheck={false}
          autoCapitalize="off"
          autoComplete="off"
          wrap="off"
          value={text}
          onChange={(e) => {
            setText(e.target.value)
            updateCursor(e.target)
          }}
          onSelect={(e) => updateCursor(e.currentTarget)}
          onKeyDown={(e) => {
            if (e.key === 'Tab' && !e.ctrlKey && !e.altKey && !e.shiftKey) {
              e.preventDefault()
              // insertText mantém o desfazer do campo.
              document.execCommand('insertText', false, '\t')
            }
          }}
        />
      )}
      <footer className="flex h-9 flex-none items-center gap-1 border-t border-hairline pr-1.5 pl-3 text-[11.5px] text-muted">
        {question === 'discard' ? (
          <div role="alertdialog" aria-label="Fechar sem salvar?" className="flex flex-1 items-center gap-1">
            <span className="mr-auto text-text">Há mudanças não salvas.</span>
            <Button className={`${textButton} text-text`} autoFocus onClick={() => void save(true)}>
              Salvar e fechar
            </Button>
            <Button className={textButton} onClick={finish}>
              Fechar sem salvar
            </Button>
            <Button className={textButton} onClick={() => setQuestion(null)}>
              Continuar editando
            </Button>
          </div>
        ) : question === 'overwrite' ? (
          <div role="alertdialog" aria-label="O arquivo mudou no disco" className="flex flex-1 items-center gap-1">
            <span className="mr-auto text-text">O arquivo mudou no disco desde que foi aberto.</span>
            <Button className={`${textButton} text-text`} autoFocus onClick={() => void save(closeAfter, true)}>
              Sobrescrever
            </Button>
            <Button className={textButton} title="Perde o que você digitou" onClick={load}>
              Recarregar do disco
            </Button>
            <Button className={textButton} onClick={() => setQuestion(null)}>
              Cancelar
            </Button>
          </div>
        ) : (
          <>
            <span className="truncate">Ctrl+S salva · Ctrl+Enter salva e fecha · Esc fecha</span>
            <span className="ml-auto flex-none pr-1.5 tabular-nums">
              Linha {cursor.line}, coluna {cursor.column}
              {file?.crlf ? ' · CRLF' : ' · LF'}
            </span>
          </>
        )}
      </footer>
    </Frame>
  )
}
