import { Field, FieldDescription, FieldLabel } from '@ui-sdk/react/field'
import { useEffect, useState } from 'react'
import { ipc } from '../../lib/ipc'
import type { LinkApp } from '../../shared/types'
import type { InstalledBrowser } from './types'

interface Props {
  value: LinkApp
  onChange: (value: LinkApp) => void
  inputClass: string
}

/** Configurações › Terminal: onde os links abrem. */
export function LinkAppField({ value, onChange, inputClass }: Props) {
  const [browsers, setBrowsers] = useState<InstalledBrowser[] | null>(null)
  useEffect(() => {
    ipc.browsers().then(setBrowsers, () => setBrowsers([]))
  }, [])
  // O navegador salvo pode ter sido desinstalado: continua na lista para não parecer outro.
  const missing = value.startsWith('app:') && !browsers?.some((b) => `app:${b.id}` === value)
  return (
    <Field className="flex flex-col gap-1.5 text-[13px] tracking-[0.005em]">
      <FieldLabel>Abrir links em</FieldLabel>
      <select
        className={inputClass}
        aria-busy={browsers == null || undefined}
        value={value}
        onChange={(e) => onChange(e.target.value as LinkApp)}
      >
        <option value="ask">Perguntar ao clicar</option>
        <option value="panel">Painel do Termo</option>
        <option value="browser">Navegador padrão do Windows</option>
        {browsers?.map((b) => (
          <option key={b.id} value={`app:${b.id}`}>
            {b.name}
          </option>
        ))}
        {missing && (
          <option value={value}>
            {value.slice(4)}
            {browsers && ' (não encontrado)'}
          </option>
        )}
      </select>
      <FieldDescription className="m-0 text-[11.5px]/normal text-muted">
        Ctrl+clique num link sempre pergunta em qual app abrir.
      </FieldDescription>
    </Field>
  )
}
