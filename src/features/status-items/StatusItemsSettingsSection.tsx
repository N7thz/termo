import { Button } from '@ui-sdk/react/button'
import { Switch, SwitchThumb } from '@ui-sdk/react/switch'
import { Pencil, Plus, Trash2 } from 'lucide-react'
import { type FormEvent, useState } from 'react'
import { ICONS } from './icons'
import {
  clampInterval,
  MAX_STATUS_COMMAND,
  MAX_STATUS_ITEMS,
  newItem,
  STATUS_SECS_MAX,
  STATUS_SECS_MIN,
  type StatusItem,
} from './statusItems'

interface Props {
  items: readonly StatusItem[]
  onChange: (items: StatusItem[]) => void
  switchClass: string
  thumbClass: string
  inputClass: string
}

const SMALL_BUTTON =
  'inline-flex h-7 cursor-pointer items-center gap-1.5 rounded-md px-2 text-[12px] text-muted hover:bg-surface-hover hover:text-text focus-visible:outline-2 focus-visible:outline-accent disabled:cursor-default disabled:opacity-40'
const LABEL = 'flex flex-col gap-1 text-[12px] text-muted'

/** Configurações → Barra de status: os itens próprios (rótulo, ícone, comando, intervalo, pasta e clique). */
export function StatusItemsSettingsSection({ items, onChange, switchClass, thumbClass, inputClass }: Props) {
  /** Item em edição (novo ou existente); só é gravado no Salvar. */
  const [draft, setDraft] = useState<StatusItem | null>(null)

  const set = (patch: Partial<StatusItem>) => setDraft((d) => d && { ...d, ...patch })
  const submit = (e: FormEvent) => {
    e.preventDefault()
    if (!draft?.command.trim()) return
    const item = { ...draft, intervalSecs: clampInterval(draft.intervalSecs) }
    onChange(items.some((i) => i.id === item.id) ? items.map((i) => (i.id === item.id ? item : i)) : [...items, item])
    setDraft(null)
  }

  const field = (
    label: string,
    key: 'label' | 'command' | 'folder' | 'clickCommand',
    placeholder: string,
    max = 1000,
  ) => (
    <label className={LABEL}>
      {label}
      <input
        className={`${inputClass} min-w-0 text-[12.5px]`}
        value={draft?.[key] ?? ''}
        maxLength={max}
        placeholder={placeholder}
        required={key === 'command'}
        spellCheck={false}
        onChange={(e) => set({ [key]: e.currentTarget.value })}
      />
    </label>
  )

  const form = draft && (
    <form
      className="flex flex-col gap-2 rounded-lg border border-border p-3"
      aria-label="Item da barra de status"
      onSubmit={submit}
      onKeyDown={(e) => {
        if (e.key !== 'Escape') return
        e.preventDefault()
        e.stopPropagation()
        setDraft(null)
      }}
    >
      <div className="grid grid-cols-[1fr_auto_auto] gap-2">
        {field('Rótulo (opcional)', 'label', 'k8s', 30)}
        <label className={LABEL}>
          Ícone
          <select
            className={`${inputClass} text-[12.5px]`}
            value={draft.icon}
            onChange={(e) => set({ icon: e.currentTarget.value })}
          >
            {Object.entries(ICONS).map(([id, { label }]) => (
              <option key={id} value={id}>
                {label}
              </option>
            ))}
          </select>
        </label>
        <label className={LABEL}>
          A cada (segundos)
          <input
            type="number"
            className={`${inputClass} w-28 text-[12.5px]`}
            min={STATUS_SECS_MIN}
            max={STATUS_SECS_MAX}
            value={draft.intervalSecs}
            onChange={(e) => set({ intervalSecs: Number(e.currentTarget.value) })}
          />
        </label>
      </div>
      {field(
        'Comando (PowerShell, sem perfil; até 10 s)',
        'command',
        'kubectl config current-context',
        MAX_STATUS_COMMAND,
      )}
      {field('Só na pasta (vazio = em todas)', 'folder', 'D:\\projetos\\api')}
      {field(
        'Ao clicar, rodar na aba (vazio = atualizar)',
        'clickCommand',
        'kubectl config get-contexts',
        MAX_STATUS_COMMAND,
      )}
      <div className="flex justify-end gap-1.5">
        <Button type="button" className={SMALL_BUTTON} onClick={() => setDraft(null)}>
          Cancelar
        </Button>
        <Button type="submit" className={`${SMALL_BUTTON} text-accent hover:text-accent`}>
          Salvar item
        </Button>
      </div>
    </form>
  )

  return (
    <section className="flex flex-col gap-3" aria-labelledby="status-items-title">
      <h2 id="status-items-title" className="m-0 text-[12px] font-semibold tracking-[0.01em] text-muted uppercase">
        Barra de status
      </h2>
      <p className="m-0 text-[11.5px]/normal text-muted">
        Itens seus na barra inferior: o comando roda de tempos em tempos, na pasta da aba ativa, e a primeira linha da
        saída aparece na barra. Com a janela minimizada ou escondida, nada roda.
      </p>
      {items.map((item) =>
        draft?.id === item.id ? (
          <div key={item.id}>{form}</div>
        ) : (
          <div key={item.id} className="flex items-center gap-2 text-[13px]">
            <span className="flex min-w-0 flex-1 flex-col">
              <span className="truncate">{item.label || item.command}</span>
              <span className="truncate font-mono text-[11px] text-muted" title={item.command}>
                a cada {item.intervalSecs} s · {item.command}
                {item.folder && ` · só em ${item.folder}`}
              </span>
            </span>
            <Button
              className={SMALL_BUTTON}
              aria-label={`Editar ${item.label || item.command}`}
              onClick={() => setDraft(item)}
            >
              <Pencil size={13} aria-hidden />
            </Button>
            <Button
              className={SMALL_BUTTON}
              aria-label={`Remover ${item.label || item.command}`}
              onClick={() => onChange(items.filter((i) => i.id !== item.id))}
            >
              <Trash2 size={13} aria-hidden />
            </Button>
            <Switch
              className={switchClass}
              aria-label={`Mostrar ${item.label || item.command}`}
              checked={item.enabled}
              onCheckedChange={(enabled) => onChange(items.map((i) => (i.id === item.id ? { ...i, enabled } : i)))}
            >
              <SwitchThumb className={thumbClass} />
            </Switch>
          </div>
        ),
      )}
      {draft && !items.some((i) => i.id === draft.id) ? (
        form
      ) : (
        <Button
          className={`${SMALL_BUTTON} self-start`}
          disabled={draft != null || items.length >= MAX_STATUS_ITEMS}
          onClick={() => setDraft(newItem(items))}
        >
          <Plus size={13} aria-hidden /> Adicionar item
        </Button>
      )}
    </section>
  )
}
