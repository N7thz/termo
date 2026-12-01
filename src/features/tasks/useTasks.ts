import { useCallback, useEffect, useRef, useState } from 'react'
import { ipc } from '../../lib/ipc'
import type { TasksFile } from './tasks'

/**
 * O `tasks.json` do projeto da pasta (`null` sem ele). Relê quando a pasta muda, quando `version` muda (o
 * prompt voltou: um comando pode ter editado o arquivo) e quando `reload` é chamado.
 */
export function useTasks(cwd: string | null, version: unknown = 0) {
  const [state, setState] = useState<{ cwd: string; file: TasksFile | null } | null>(null)
  const seq = useRef(0)

  const reload = useCallback(() => {
    const mine = ++seq.current
    if (!cwd) return
    ipc.vscodeTasks(cwd).then(
      (file) => mine === seq.current && setState({ cwd, file }),
      () => mine === seq.current && setState({ cwd, file: null }),
    )
  }, [cwd])

  // biome-ignore lint/correctness/useExhaustiveDependencies: `version` só pede a releitura
  useEffect(() => reload(), [reload, version])

  // Depois de um `cd`, as tarefas da pasta anterior não valem.
  return { file: state && state.cwd === cwd ? state.file : null, reload }
}
