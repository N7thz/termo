import { type Dispatch, type SetStateAction, useEffect, useRef, useState } from 'react'
import { ipc } from '../../lib/ipc'
import { errorText, toast } from '../../lib/toast'
import { DEFAULT_SETTINGS } from '../../shared/settings'
import type { ClaudeLaunch, Settings } from '../../shared/types'
import type { useInbox } from '../notifications/useInbox'
import { initialTabs, restore, type TabsAction } from '../tabs/tabs'
import type { OpenTab } from '../tabs/useOpenTab'
import { bootDone } from './boot'

interface Options {
  /** A janela principal reabre a sessão; as de "Nova janela" não. */
  isMain: boolean
  /** Pasta pedida para a primeira aba de uma janela nova (`?cwd=`). */
  windowCwd: string | null
  dispatch: Dispatch<TabsAction>
  openTab: OpenTab
  inbox: ReturnType<typeof useInbox>
  setSettings: Dispatch<SetStateAction<Settings>>
  setShellName: (name: string) => void
  setShowSetup: (show: boolean) => void
  setShowInbox: (show: boolean) => void
}

/**
 * Abertura: reabre as abas da última vez (se a configuração pedir e houver o que reabrir); senão, a primeira
 * aba é o Claude se veio --claude ou a configuração pede, ou o shell.
 */
export function useStartup(o: Options) {
  const [ready, setReady] = useState(false)
  const [cwd, setCwd] = useState<string>()
  const [elevated, setElevated] = useState(false)
  /** Aba do Claude pedida na linha de comando da primeira abertura, esperando o app ficar pronto. */
  const pendingLaunch = useRef<ClaudeLaunch | null>(null)

  // biome-ignore lint/correctness/useExhaustiveDependencies: roda só na abertura
  useEffect(() => {
    const { isMain, windowCwd, dispatch, openTab } = o
    // Só a janela principal reabre a sessão; as outras (Nova janela) começam com uma aba na pasta pedida.
    const extra = !isMain
    Promise.all([ipc.getSettings(), ipc.launchInfo(), extra ? null : ipc.loadSession().catch(() => null)])
      .then(([s, info, saved]) => {
        o.setSettings(s)
        // settings.json ilegível: o aviso vai para o sino, que abre sozinho para não passar despercebido.
        if (!extra)
          void ipc
            .settingsResetTake()
            .then((reset) => {
              if (!reset) return
              o.inbox.settingsReset(reset)
              o.setShowInbox(true)
            })
            .catch(() => undefined)
        o.setShellName(info.shellName)
        setElevated(info.elevated)
        setCwd((extra ? windowCwd : info.cwd) ?? undefined)
        const ids = (s.profiles?.length ? s.profiles : DEFAULT_SETTINGS.profiles).map((p) => p.id)
        // Aba pedida na linha de comando (termo.exe --claude --title ...): abre quando o app estiver pronto.
        if (!extra && info.launch) pendingLaunch.current = info.launch
        // Primeiro acesso: o assistente fica por cima do que abrir (sessão, aba pedida pela linha de comando).
        const firstRun = !extra && !s.setupDone
        if (firstRun) o.setShowSetup(true)
        if (!extra && s.restoreSession && restore(saved, initialTabs, new Set(ids)).tabs.length > 0) {
          dispatch({ type: 'restore', snapshot: saved, profiles: ids })
          // "Abrir no Termo" do Explorador com o Termo fechado: além das abas de antes, uma na pasta pedida.
          if (info.cwdFromArgs && info.cwd && !pendingLaunch.current)
            openTab(info.openClaudeFirst ? 'claude' : 'shell', { shell: info.shellName, cwd: info.cwd })
          return
        }
        if (pendingLaunch.current) return
        // Sem nada para reabrir, a primeira aba só abre ao concluir, com o shell, a pasta e o perfil escolhidos.
        if (firstRun) return
        const first = s.profiles?.[0]?.id
        if (first) dispatch({ type: 'switch-profile', profile: first })
        openTab(!extra && info.openClaudeFirst ? 'claude' : 'shell', {
          shell: info.shellName,
          cwd: extra ? (windowCwd ?? undefined) : undefined,
        })
      })
      .catch((err) => {
        console.error('[termo] falha ao iniciar', err)
        toast.error('Não deu para ler as configurações', {
          id: 'boot',
          description: `Abrindo com o padrão. ${errorText(err)}`,
        })
        openTab('shell')
      })
      .finally(() => {
        setReady(true)
        bootDone()
      })
  }, [])

  return { ready, cwd, elevated, pendingLaunch }
}
