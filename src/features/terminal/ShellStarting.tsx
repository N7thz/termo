import { useEffect, useState } from 'react'
import { SkeletonBar } from '../../lib/Skeleton'

/** Esqueleto do prompt enquanto o shell abre: uma linha onde o prompt vai aparecer, na altura da fonte do terminal. */
export function ShellStarting({ fontSize }: { fontSize: number }) {
  // Só depois de 300 ms: abertura rápida não pisca nada; WSL e SSH, que demoram, mostram o esqueleto.
  const [show, setShow] = useState(false)
  useEffect(() => {
    const t = window.setTimeout(() => setShow(true), 300)
    return () => window.clearTimeout(t)
  }, [])
  if (!show) return null
  return (
    <div
      role="status"
      aria-label="Abrindo o shell"
      className="pointer-events-none absolute top-3 left-5 flex items-center gap-[0.6em]"
      style={{ fontSize, height: `${fontSize * 1.2}px` }}
    >
      <SkeletonBar className="h-[0.7em]" width="16em" />
      <SkeletonBar className="h-[1em] w-[0.6em] rounded-[2px]" />
    </div>
  )
}
