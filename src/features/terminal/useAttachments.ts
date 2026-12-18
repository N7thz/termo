import { getCurrentWebview } from '@tauri-apps/api/webview'
import type { Terminal } from '@xterm/xterm'
import { type MutableRefObject, useRef, useState } from 'react'
import { ipc } from '../../lib/ipc'
import { type Attachment, addAttachments, type PathTarget, pathsText } from '../attachments/attachments'
import { imagePasteKey } from '../claude-bar/claude'
import type { InputEditorApi } from '../input/InputEditor'
import type { ShellFamily } from './notes'
import type { Pty } from './ptySession'
import { warn } from './theme'

interface AttachOptions {
  term: Terminal
  wrap: HTMLElement
  pty: Pty
  showEditorRef: MutableRefObject<boolean>
  editorApi: MutableRefObject<InputEditorApi | null>
  inputRef: MutableRefObject<HTMLTextAreaElement | null>
  activeRef: MutableRefObject<boolean>
  claudeRef: MutableRefObject<boolean>
  shellFamilyRef: MutableRefObject<ShellFamily>
}

/** Copiar, colar (texto e imagem) e arrastar arquivos, com a faixa de miniaturas do que entrou na linha. */
export function useAttachments() {
  const [attachments, setAttachments] = useState<Attachment[]>([])
  const [attachError, setAttachError] = useState<string | null>(null)
  const [dropping, setDropping] = useState(false)
  /** Imagens coladas ainda sendo salvas (a faixa mostra o carregando). */
  const [pasting, setPasting] = useState(0)
  const pastingRef = useRef(0)
  const insertPathsRef = useRef<(paths: string[]) => void>(() => {})
  const insertTextRef = useRef<(text: string) => void>(() => {})
  const pasteImageRef = useRef<() => void>(() => {})

  const clear = () => {
    setAttachments((l) => (l.length ? [] : l))
    setAttachError(null)
  }
  const remove = (path: string) => setAttachments((l) => l.filter((a) => a.path !== path))
  const dismissError = () => setAttachError(null)

  const attach = (o: AttachOptions) => {
    const { term, wrap, pty, showEditorRef, editorApi, inputRef, activeRef, claudeRef, shellFamilyRef } = o

    // Copiar e colar compartilhados pelo teclado (Ctrl+C/Ctrl+V) e pelo menu do botão direito.
    const copySelection = () => {
      // Sem aviso, a pessoa colaria o que já estava na área de transferência achando que é a seleção.
      void ipc.writeClipboard(term.getSelection()).catch((err) =>
        term.write(`
${warn(`não foi possível copiar: ${err}`)}`),
      )
      term.clearSelection()
    }
    // Caminhos (imagem colada ou arquivos arrastados) entram na linha do shell ou na caixa estilo Warp.
    const insertText = (text: string) => {
      const editor = editorApi.current
      if (showEditorRef.current && editor) {
        const cur = editor.get()
        editor.set(`${cur.replace(/\s+$/, '')}${cur.trim() ? ' ' : ''}${text.trim()} `)
        inputRef.current?.focus()
      } else {
        term.paste(text)
        term.focus()
      }
    }
    insertTextRef.current = (text) => {
      if (!pty.exited) insertText(text)
    }
    insertPathsRef.current = (paths) => {
      if (pty.exited || paths.length === 0) return
      const target: PathTarget = claudeRef.current ? 'claude' : shellFamilyRef.current
      insertText(pathsText(paths, target))
      setAttachError(null)
      setAttachments((list) => addAttachments(list, paths))
    }
    /** Imagem copiada (print): vira um PNG temporário. No Claude a tecla de colar imagem anexa; aqui só a miniatura. */
    pasteImageRef.current = () => {
      if (claudeRef.current) pty.send(imagePasteKey(navigator.userAgent))
      pastingRef.current += 1
      setPasting(pastingRef.current)
      ipc
        .clipboardSaveImage()
        .then((path) => {
          if (!path) return
          if (claudeRef.current) setAttachments((list) => addAttachments(list, [path]))
          else insertPathsRef.current([path])
        })
        .catch((err) => setAttachError(`Não deu para salvar a imagem colada: ${String(err)}`))
        .finally(() => {
          pastingRef.current = Math.max(0, pastingRef.current - 1)
          setPasting(pastingRef.current)
        })
    }
    const pasteClipboard = () => {
      ipc
        .readClipboard()
        .then(({ text, hasImage }) => {
          if (text) term.paste(text)
          else if (hasImage) pasteImageRef.current()
        })
        .catch((err) => console.warn('[termo] falha ao ler a área de transferência', err))
    }
    // Ctrl+V de imagem na caixa estilo Warp (um textarea): o navegador não cola nada; vira o caminho.
    const onEditorPaste = (e: ClipboardEvent) => {
      if (e.target !== inputRef.current || !e.clipboardData || e.clipboardData.getData('text/plain')) return
      if ([...e.clipboardData.items].some((i) => i.kind === 'file' && i.type.startsWith('image/'))) {
        e.preventDefault()
        pasteImageRef.current()
      }
    }
    wrap.addEventListener('paste', onEditorPaste, true)
    // Arrastar arquivos para a janela: entram na aba com foco (na tela dividida, a metade ativa).
    let unlistenDrop: (() => void) | undefined
    let dropDisposed = false
    void getCurrentWebview()
      .onDragDropEvent(({ payload }) => {
        if (!activeRef.current || pty.exited) return
        if (payload.type === 'enter' || payload.type === 'over') setDropping(true)
        else if (payload.type === 'leave') setDropping(false)
        else if (payload.type === 'drop') {
          setDropping(false)
          insertPathsRef.current(payload.paths)
        }
      })
      .then((fn) => {
        if (dropDisposed) fn()
        else unlistenDrop = fn
      })
      .catch(() => undefined)

    return {
      copySelection,
      pasteClipboard,
      dispose: () => {
        wrap.removeEventListener('paste', onEditorPaste, true)
        dropDisposed = true
        unlistenDrop?.()
      },
    }
  }

  return { attachments, attachError, dropping, pasting, pastingRef, insertTextRef, clear, remove, dismissError, attach }
}
