import { ipc } from './ipc'
import { errorText, toast } from './toast'

/**
 * Copia o texto; a falha vira aviso na janela ("Não deu para copiar"), para a pessoa não colar o que já
 * estava na área de transferência achando que é o novo. Resolve com `true` se copiou.
 */
export const copyText = (text: string): Promise<boolean> =>
  ipc.writeClipboard(text).then(
    () => true,
    (err) => {
      toast.error('Não deu para copiar', { id: 'copy', description: errorText(err) })
      return false
    },
  )
