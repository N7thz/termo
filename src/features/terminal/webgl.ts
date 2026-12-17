import { WebglAddon } from '@xterm/addon-webgl'
import type { Terminal } from '@xterm/xterm'
import type { MutableRefObject } from 'react'
import { webglPool } from './webglPool'

interface Options {
  visibleRef: MutableRefObject<boolean>
  /** Recebe a função que dá (ou renova no pool) o WebGL deste terminal. */
  attachRef: MutableRefObject<() => void>
  disposed: () => boolean
}

/**
 * WebGL pelo pool da janela (ver webglPool): as abas escondidas há mais tempo voltam ao renderizador DOM, e o
 * terminal ganha o WebGL de novo ao aparecer (também depois de o contexto se perder). Devolve a limpeza.
 */
export function attachWebgl(term: Terminal, { visibleRef, attachRef, disposed }: Options) {
  let webgl: WebglAddon | null = null
  let retries = 0
  let retry: ReturnType<typeof setTimeout> | undefined
  const release = () => {
    webglPool.remove(slot)
    const w = webgl
    webgl = null
    w?.dispose()
  }
  const attach = () => {
    if (webgl || disposed()) return
    try {
      const w = new WebglAddon()
      w.onContextLoss(() => {
        release()
        // Perdeu o contexto (driver, GPU reiniciada): tenta de novo algumas vezes se ainda estiver na tela.
        if (retries++ < 3) {
          clearTimeout(retry)
          retry = setTimeout(() => visibleRef.current && attachRef.current(), 1000)
        }
      })
      term.loadAddon(w)
      webgl = w
      webglPool.touch(slot)
    } catch (err) {
      console.warn('[termo] WebGL indisponível, usando renderizador DOM', err)
    }
  }
  const slot = { visible: () => visibleRef.current, release }
  attachRef.current = () => (webgl ? webglPool.touch(slot) : attach())
  attach()
  return () => {
    clearTimeout(retry)
    webglPool.remove(slot)
  }
}
