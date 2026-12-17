import { type Dispatch, type SetStateAction, useCallback, useEffect } from 'react'
import { ipc } from '../../lib/ipc'
import { errorText, toast } from '../../lib/toast'
import { DEFAULT_SETTINGS } from '../../shared/settings'
import type { Profile, Settings } from '../../shared/types'
import type { TabsAction, TabsState } from '../tabs/tabs'
import type { OpenTab } from '../tabs/useOpenTab'
import { createProfile } from './profiles'

interface Options {
  settings: Settings
  setSettings: Dispatch<SetStateAction<Settings>>
  state: TabsState
  dispatch: Dispatch<TabsAction>
  openTab: OpenTab
  ready: boolean
}

/** Perfis: o atual (ou o primeiro, se o atual sumiu da lista), trocar, criar, editar e apagar. */
export function useProfiles({ settings, setSettings, state, dispatch, openTab, ready }: Options) {
  const profiles = settings.profiles?.length ? settings.profiles : DEFAULT_SETTINGS.profiles
  const profile = profiles.find((p) => p.id === state.profile) ?? profiles[0]

  useEffect(() => {
    if (ready && profile.id !== state.profile) dispatch({ type: 'switch-profile', profile: profile.id })
  }, [ready, profile.id, state.profile, dispatch])

  const saveProfiles = useCallback(
    (next: Profile[]) =>
      ipc
        .setSettings({ profiles: next })
        .then(setSettings)
        .catch((err) => {
          console.error('[termo] falha ao salvar os perfis', err)
          toast.error('Não deu para salvar os perfis', { id: 'save-profiles', description: errorText(err) })
        }),
    [setSettings],
  )
  const editProfile = (patch: Partial<Profile>) =>
    void saveProfiles(profiles.map((p) => (p.id === profile.id ? { ...p, ...patch } : p)))

  // Perfil sem abas abre uma de cara, como o Dia abre uma aba nova.
  const switchProfile = (id: string) => {
    if (id === state.profile) return
    dispatch({ type: 'switch-profile', profile: id })
    if (!state.tabs.some((t) => t.profile === id)) openTab('shell', { profile: id })
  }
  const addProfile = () => {
    const created = createProfile(profiles)
    void saveProfiles([...profiles, created]).then(() => openTab('shell', { profile: created.id }))
  }
  const deleteProfile = () => {
    const to = profiles.find((p) => p.id !== profile.id)
    if (!to) return
    dispatch({ type: 'remove-profile', profile: profile.id, to: to.id })
    void saveProfiles(profiles.filter((p) => p.id !== profile.id))
  }

  return { profiles, profile, editProfile, switchProfile, addProfile, deleteProfile }
}
