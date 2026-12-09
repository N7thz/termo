import { Button } from '@ui-sdk/react/button'
import { Tooltip, TooltipContent, TooltipTrigger } from '@ui-sdk/react/tooltip'
import { ArrowDownCircle, CircleCheck, LoaderCircle, RefreshCw, TriangleAlert } from 'lucide-react'
import { useCallback, useEffect, useRef, useState } from 'react'
import { ipc } from '../../lib/ipc'
import { actionButton, titleLabel, tooltip } from '../../lib/ui'
import type { UpdateInfo } from './types'

/** Quanto tempo o resultado de uma verificação sem novidade fica à vista. */
const RESULT_MS = 4000

type Status =
  | { kind: 'idle' }
  | { kind: 'checking' }
  | { kind: 'latest' }
  | { kind: 'error'; message: string }
  | { kind: 'found'; info: UpdateInfo; installing: boolean; error: string | null }

/**
 * Botão fixo na barra de título: verifica atualizações num clique (ou pela paleta e pela bandeja,
 * via `requestUpdateCheck`). Com versão nova, vira o botão de instalar: baixa, instala e reinicia.
 */
export function UpdateButton() {
  const [status, setStatus] = useState<Status>({ kind: 'idle' })
  const statusRef = useRef(status)
  statusRef.current = status
  const resetTimer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined)

  const found = useCallback((info: UpdateInfo) => {
    clearTimeout(resetTimer.current)
    setStatus({ kind: 'found', info, installing: false, error: null })
  }, [])

  const check = () => {
    const now = statusRef.current
    if (now.kind === 'checking' || (now.kind === 'found' && now.installing)) return
    clearTimeout(resetTimer.current)
    setStatus({ kind: 'checking' })
    ipc
      .updateCheck()
      .then((info) => {
        if (info) {
          found(info)
          return
        }
        setStatus({ kind: 'latest' })
        resetTimer.current = setTimeout(() => setStatus({ kind: 'idle' }), RESULT_MS)
      })
      .catch((err) => {
        setStatus({ kind: 'error', message: String(err) })
        resetTimer.current = setTimeout(() => setStatus({ kind: 'idle' }), RESULT_MS * 2)
      })
  }
  const checkRef = useRef(check)
  checkRef.current = check

  useEffect(() => {
    let unlisten: (() => void) | undefined
    let gone = false
    void ipc
      .onUpdateAvailable((info) => {
        if (statusRef.current.kind !== 'found') found(info)
      })
      .then((fn) => {
        if (gone) fn()
        else unlisten = fn
      })
      .catch(() => undefined)
    // A verificação das Configurações também acende o botão.
    const onFound = (e: Event) => found((e as CustomEvent<UpdateInfo>).detail)
    // Paleta de comandos e menu da bandeja pedem a verificação por aqui.
    const onCheck = () => checkRef.current()
    window.addEventListener(UPDATE_FOUND_EVENT, onFound)
    window.addEventListener(UPDATE_CHECK_EVENT, onCheck)
    return () => {
      gone = true
      unlisten?.()
      clearTimeout(resetTimer.current)
      window.removeEventListener(UPDATE_FOUND_EVENT, onFound)
      window.removeEventListener(UPDATE_CHECK_EVENT, onCheck)
    }
  }, [found])

  if (status.kind === 'found') {
    const { info, installing, error } = status
    const install = () => {
      setStatus({ kind: 'found', info, installing: true, error: null })
      ipc.updateInstall().catch((err) => setStatus({ kind: 'found', info, installing: false, error: String(err) }))
    }
    return (
      <Tooltip>
        <TooltipTrigger
          render={
            <Button
              className={`${actionButton} text-[12px] font-[560] text-accent`}
              onClick={install}
              disabled={installing}
              aria-label={`Atualizar para a versão ${info.version}`}
            />
          }
        >
          {installing ? (
            <LoaderCircle size={14} className="animate-spin motion-reduce:animate-none" />
          ) : (
            <ArrowDownCircle size={14} />
          )}
          <span className={titleLabel}>{installing ? 'Atualizando…' : `v${info.version}`}</span>
        </TooltipTrigger>
        <TooltipContent className={`${tooltip} max-w-72 whitespace-pre-line`} sideOffset={6}>
          {error
            ? `Não deu para atualizar: ${error}`
            : `Termo ${info.version} disponível (você tem a ${info.current}). Clique para instalar e reiniciar.${
                info.notes ? `\n\n${info.notes.slice(0, 400)}` : ''
              }`}
        </TooltipContent>
      </Tooltip>
    )
  }

  const checking = status.kind === 'checking'
  const hint =
    status.kind === 'latest'
      ? 'Você já tem a versão mais recente.'
      : status.kind === 'error'
        ? `Não deu para verificar: ${status.message}`
        : checking
          ? 'Verificando atualizações…'
          : 'Verificar atualizações'

  return (
    <Tooltip>
      <TooltipTrigger
        render={
          <Button
            className={`${actionButton} text-[12px]`}
            onClick={check}
            disabled={checking}
            aria-label="Verificar atualizações"
          />
        }
      >
        {checking ? (
          <LoaderCircle size={14} className="animate-spin motion-reduce:animate-none" />
        ) : status.kind === 'latest' ? (
          <CircleCheck size={14} className="text-accent" />
        ) : status.kind === 'error' ? (
          <TriangleAlert size={14} />
        ) : (
          <RefreshCw size={14} />
        )}
        {status.kind === 'latest' && <span className={`text-text ${titleLabel}`}>Atualizado</span>}
      </TooltipTrigger>
      <TooltipContent className={`${tooltip} max-w-72`} sideOffset={6}>
        {hint}
      </TooltipContent>
      {/* Leitores de tela ouvem o resultado sem precisar abrir a dica. */}
      <span className="sr-only" role="status">
        {status.kind === 'latest' || status.kind === 'error' ? hint : ''}
      </span>
    </Tooltip>
  )
}

/** Evento da janela com a versão achada por uma verificação manual (Configurações). */
export const UPDATE_FOUND_EVENT = 'termo:update-found'
/** Evento da janela que pede ao botão da barra de título para verificar agora. */
export const UPDATE_CHECK_EVENT = 'termo:update-check'

export function announceUpdate(info: UpdateInfo) {
  window.dispatchEvent(new CustomEvent(UPDATE_FOUND_EVENT, { detail: info }))
}

/** Verifica atualizações pelo botão da barra de título (que mostra o andamento e o resultado). */
export function requestUpdateCheck() {
  window.dispatchEvent(new Event(UPDATE_CHECK_EVENT))
}
