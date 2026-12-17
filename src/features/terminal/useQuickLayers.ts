import type { Terminal } from '@xterm/xterm'
import { useEffect, useRef, useState } from 'react'
import { cellGeometry } from './geometry'
import type { CellGeometry } from './QuickSelectOverlay'
import { findTargets, readScreen, type Target } from './quickSelect'

/** Seleção rápida (Ctrl+Shift+Espaço), modo de cópia (Ctrl+Shift+X) e o aviso curto no topo. */
export function useQuickLayers() {
  /** Alvos da tela com rótulo e onde fica a grade de células. */
  const [quick, setQuick] = useState<{ targets: Target[]; geometry: CellGeometry } | null>(null)
  const [quickNote, setQuickNote] = useState<string | null>(null)
  const openQuickRef = useRef<() => void>(() => {})
  /** Modo de cópia: a grade de células enquanto está aberto. */
  const [copyMode, setCopyMode] = useState<CellGeometry | null>(null)
  const openCopyModeRef = useRef<() => void>(() => {})

  // "Copiado" e "nada para selecionar" somem sozinhos.
  useEffect(() => {
    if (!quickNote) return
    const t = window.setTimeout(() => setQuickNote(null), 1600)
    return () => window.clearTimeout(t)
  }, [quickNote])

  const attach = (term: Terminal, wrap: HTMLElement) => {
    openQuickRef.current = () => {
      const geometry = cellGeometry(term, wrap)
      if (!geometry) return
      const targets = findTargets(readScreen(term))
      if (targets.length === 0) {
        setQuickNote('Nada para selecionar na tela')
        return
      }
      setQuickNote(null)
      setCopyMode(null)
      setQuick({ targets, geometry })
    }
    openCopyModeRef.current = () => {
      const geometry = cellGeometry(term, wrap)
      if (!geometry) return
      setQuick(null)
      setQuickNote(null)
      setCopyMode(geometry)
    }
    // A tela mudou de lugar: os rótulos ficariam sobre o texto errado.
    term.onScroll(() => setQuick(null))
    term.onResize(() => {
      setQuick(null)
      setCopyMode(null)
    })
  }

  return { quick, setQuick, quickNote, setQuickNote, copyMode, setCopyMode, openQuickRef, openCopyModeRef, attach }
}
