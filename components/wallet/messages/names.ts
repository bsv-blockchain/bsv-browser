/**
 * People's names and photos in Messages: their contact's, else the identity overlay's (looked up
 * once and cached), else a short identifier. Chats are titled by their name, else the other people's.
 */
import { useCallback, useEffect, useState } from 'react'
import { useFocusEffect } from 'expo-router'
import type { WalletInterface } from '@bsv/sdk'
import { useWalletManagers } from '@bsv/expo-wallet-toolbox/core/context/WalletContext'
import { useContactNames } from '@bsv/expo-wallet-toolbox/ui/hooks/useContactNames'
import { makeIdentityClient, resolveIdentity } from '@bsv/expo-wallet-toolbox/ui/resolveIdentity'

/** What the identity overlay says about someone who isn't a saved contact: their certified name and photo. */
const overlay = new Map<string, { name?: string; avatar?: string }>()
const pending = new Set<string>()
const listeners = new Set<() => void>()

export const shortKey = (key: string) => (key.length > 16 ? `${key.slice(0, 8)}…${key.slice(-4)}` : key)

/**
 * Names and photos for people, and whether they're saved contacts. Contacts are read again whenever the
 * screen comes back into focus (after Add contact). A contact's own name and photo win; otherwise the
 * overlay's (looked up once, cached); otherwise a short identifier, never the whole key.
 */
export function usePeople(): { nameOf: (key: string) => string; avatarOf: (key: string) => string | undefined; isContact: (key: string) => boolean } {
  const { managers, adminOriginator } = useWalletManagers()
  const { find, reload } = useContactNames()
  useFocusEffect(reload)
  const [tick, setTick] = useState(0)
  useEffect(() => {
    const l = () => setTick(n => n + 1)
    listeners.add(l)
    return () => {
      listeners.delete(l)
    }
  }, [])
  // Both are stable between renders (they change when contacts or overlay entries do), so memoised rows hold.
  const lookup = useCallback((key: string) => {
    const known = overlay.get(key)
    if (known) return known
    const wallet = managers?.permissionsManager as unknown as WalletInterface | undefined
    if (wallet && !pending.has(key)) {
      pending.add(key)
      const client = makeIdentityClient(wallet, adminOriginator)
      if (client)
        void resolveIdentity(client, key).then(([, identity]) => {
          const name = identity?.name?.trim()
          const avatar = identity?.avatarURL || undefined
          if (name || avatar) {
            overlay.set(key, { name: name || undefined, avatar })
            listeners.forEach(l => l())
          }
        })
    }
    return undefined
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [managers, adminOriginator, tick])
  const nameOf = useCallback((key: string) => find(key)?.name?.trim() || lookup(key)?.name || shortKey(key), [find, lookup])
  const avatarOf = useCallback((key: string) => find(key)?.cachedAvatarUrl || lookup(key)?.avatar || undefined, [find, lookup])
  const isContact = useCallback((key: string) => !!find(key), [find])
  return { nameOf, avatarOf, isContact }
}

export const usePersonNames = (): ((key: string) => string) => usePeople().nameOf

export function chatTitle(chat: { name?: string; others: string[] }, nameOf: (key: string) => string, youOnly: string): string {
  if (chat.name) return chat.name
  if (!chat.others.length) return youOnly
  const names = chat.others.map(nameOf)
  return names.length <= 3 ? names.join(', ') : `${names.slice(0, 3).join(', ')} +${names.length - 3}`
}

/** The Add contact screen's route, filled in with this person (and their name from the overlay when known). */
export function addContactRoute(key: string, nameOf: (key: string) => string) {
  const name = nameOf(key)
  const params = name !== shortKey(key) ? { identityKey: key, name, source: 'search' } : { identityKey: key }
  return { pathname: '/contact/add', params } as never
}

/** A chat restored from, or waiting on, another of this person's devices (not one this device started and is waiting on the other person for). */
export const waitsForDevice = (chat: { state: string; inviter?: string }, myDevice: string | undefined): boolean => chat.state === 'waiting' && !!myDevice && chat.inviter !== myDevice
