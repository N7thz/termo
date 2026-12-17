import { type Dispatch, type SetStateAction, useCallback } from 'react'
import { ipc } from '../../lib/ipc'
import { errorText, toast } from '../../lib/toast'
import type { Settings } from '../../shared/types'

export function useSaveSettings(setSettings: Dispatch<SetStateAction<Settings>>) {
  /** Grava e devolve a promessa (a tela de configurações mostra "Salvo" ou o erro). */
  const saveSettings = useCallback(
    (patch: Partial<Settings>) =>
      ipc.setSettings(patch).then(setSettings, (err) => {
        console.error('[termo] falha ao salvar configurações', err)
        throw err
      }),
    [setSettings],
  )
  /** Grava sem tela por trás (atalhos, paleta, menus): a falha vira aviso com "Tentar de novo". */
  const updateSettings = useCallback(
    (patch: Partial<Settings>) => {
      const attempt = (): Promise<void> =>
        saveSettings(patch).catch((err) => {
          toast.error('Não deu para salvar a configuração', {
            id: 'save-settings',
            description: errorText(err),
            action: { label: 'Tentar de novo', onAction: () => void attempt() },
          })
        })
      void attempt()
    },
    [saveSettings],
  )
  return { saveSettings, updateSettings }
}
