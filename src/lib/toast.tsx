/**
 * Avisos na janela: a resposta imediata a uma ação (não deu para salvar, copiar, abrir...). O histórico
 * (Claude, comandos, programas) continua no sino. Os componentes chamam `toast.*` daqui, nunca a ui-sdk
 * direto, e o `<Toasts />` fica uma vez na raiz do app.
 */
import {
  createToaster,
  Toast,
  ToastAction,
  ToastClose,
  ToastDescription,
  type ToastOptions,
  ToastRegion,
  ToastTitle,
} from '@ui-sdk/react/toast'
import { Check, CircleAlert, Info, TriangleAlert, X } from 'lucide-react'
import './toast.css'
import { actionButton } from './ui'

const QUICK = 4_000
const SLOW = 8_000

const toaster = createToaster({ duration: QUICK })

type Options = Omit<ToastOptions<string>, 'title' | 'type'>

/** Texto curto de um erro qualquer (Error, string do backend, objeto), para o detalhe do aviso. */
export function errorText(err: unknown): string {
  if (err instanceof Error) return err.message
  if (typeof err === 'string') return err
  try {
    return JSON.stringify(err)
  } catch {
    return String(err)
  }
}

export const toast = {
  info: (title: string, options?: Options) => toaster.info(title, { duration: QUICK, ...options }),
  success: (title: string, options?: Options) => toaster.success(title, { duration: QUICK, ...options }),
  warning: (title: string, options?: Options) => toaster.warning(title, { duration: SLOW, ...options }),
  error: (title: string, options?: Options) => toaster.error(title, { duration: SLOW, ...options }),
  dismiss: (id?: string) => toaster.dismiss(id),
}

const ICONS = { error: CircleAlert, warning: TriangleAlert, success: Check } as const

/** A região dos avisos: uma vez, perto da raiz. Sem atalho de teclado: o F6 é dos programas do terminal. */
export function Toasts() {
  return (
    <ToastRegion toaster={toaster} side="bottom" align="end" maxVisible={3} shortcut={null} aria-label="Avisos">
      {(item) => {
        const Icon = ICONS[item.type as keyof typeof ICONS] ?? Info
        return (
          <Toast>
            <Icon data-icon="" aria-hidden="true" />
            <div className="min-w-0">
              <ToastTitle />
              <ToastDescription />
            </div>
            <ToastClose className={`${actionButton} -mt-1 -mr-1 h-6 min-w-6 px-0`} aria-label="Fechar aviso">
              <X size={14} aria-hidden="true" />
            </ToastClose>
            {item.action && <ToastAction className={`${actionButton} col-span-3 border border-hairline`} />}
          </Toast>
        )
      }}
    </ToastRegion>
  )
}
