import { open as openDialog } from '@tauri-apps/plugin-dialog'

/** Seletor de pasta do Windows. Devolve a pasta escolhida, ou `null` se a pessoa cancelar. */
export async function pickFolder(title: string, defaultPath?: string | null): Promise<string | null> {
  const picked = await openDialog({
    directory: true,
    multiple: false,
    defaultPath: defaultPath ?? undefined,
    title,
  }).catch(() => null)
  return typeof picked === 'string' && picked ? picked : null
}
