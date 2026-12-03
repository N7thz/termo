import { useSyncExternalStore } from 'react'

/**
 * A janela está à vista (não minimizada nem escondida na bandeja). Consultas periódicas entram com isto no
 * `enabled`: param com a janela oculta e voltam, com uma leitura na hora, quando ela reaparece.
 */
export function useDocumentVisible(): boolean {
  return useSyncExternalStore(subscribe, () => !document.hidden)
}

function subscribe(onChange: () => void) {
  document.addEventListener('visibilitychange', onChange)
  return () => document.removeEventListener('visibilitychange', onChange)
}
