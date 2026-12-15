/**
 * People's names and photos in Messages: their contact's, else the identity overlay's (looked up
 * once and cached), else the one they chose, else a name made from their identifier (nameModel.ts).
 * Chats are titled by their name, else the other people's.
 */
import { useCallback, useEffect, useMemo, useState } from 'react'
import { useTranslation } from 'react-i18next'
import { useFocusEffect } from 'expo-router'
import type { WalletInterface } from '@bsv/sdk'
import { useWalletManagers } from '@bsv/expo-wallet-toolbox/core/context/WalletContext'
import { useContactNames } from '@bsv/expo-wallet-toolbox/ui/hooks/useContactNames'
import { useMessagesSelector } from './messagesStore'
import { nameCollisions, type NameEntry } from './commandModel'
import { isSelfChosen, type NameSources } from './spaceModel'
import { generatedName, nameKindOf, personName, type NameKind } from './nameModel'
import { makeIdentityClient, resolveIdentity } from '@bsv/expo-wallet-toolbox/ui/resolveIdentity'
import { HIDDEN_CHARS } from './core/spaces'

/** What the identity overlay says about someone who isn't a saved contact: their certified name and photo. */
const overlay = new Map<string, { name?: string; avatar?: string }>()
const pending = new Set<string>()
const listeners = new Set<() => void>()

/**
 * Certified names arrive one at a time; telling the screens after each would change `nameOf` once
 * per name and redraw every row each time. They are told once, a moment after the last one.
 */
let flushTimer: ReturnType<typeof setTimeout> | undefined
const flushSoon = () => {
  if (flushTimer) return
  flushTimer = setTimeout(() => {
    flushTimer = undefined
    listeners.forEach(l => l())
  }, 300)
}

/** Every usePeople reads contacts again after a contact is saved from Messages (the Name this person sheet). */
const contactListeners = new Set<() => void>()
export const contactsChanged = () => contactListeners.forEach(l => l())

export const shortKey = (key: string) => (key.length > 16 ? `${key.slice(0, 8)}…${key.slice(-4)}` : key)

/** The identifier excerpt beside a name that looks like someone else's: "Alice · 03c2ab…". */
export const withExcerpt = (name: string, person: string) => `${name} · ${person.slice(0, 6)}…`

export interface People {
  /** the name to show: contact, certified, chosen (with the excerpt when it looks like another), else generated */
  nameOf: (key: string) => string
  /** which kind of name `nameOf` shows (you: 'chosen') */
  kindOf: (key: string) => NameKind
  avatarOf: (key: string) => string | undefined
  isContact: (key: string) => boolean
  selfChosen: (key: string) => boolean
  /** a name to start from when saving them as a contact: their certified name, else the one they chose, else '' */
  suggestedName: (key: string) => string
}

/**
 * Names and photos for people, and whether they're saved contacts. Contacts are read again whenever the
 * screen comes back into focus (after Add contact) and when a contact is saved from Messages. A contact's
 * own name and photo win; otherwise the overlay's (looked up once, cached); otherwise the name they chose
 * themselves (nobody checks it); otherwise a name made from their identifier, never the key itself. A name
 * someone chose that looks like a contact's, a certified name, another person's chosen name or your own
 * (ignoring case and look-alike letters) carries their identifier excerpt, so a copy can't pass for the
 * original wherever a name is shown. So does a chosen or certified name that looks like a generated one,
 * and a generated name two people share.
 */
export function usePeople(): People {
  const { t } = useTranslation()
  const messenger = useMessagesSelector((_, m) => m)
  const me = useMessagesSelector(s => s.me?.w)
  // names people chose for themselves change with this number
  const namesVersion = useMessagesSelector((_, m) => m?.namesVersion ?? 0)
  // everyone this profile shares a chat with, and who asks to join its workspaces (a string, so it changes only when the people do)
  const everyone = useMessagesSelector(s => [...new Set([...s.chats, ...s.requests].flatMap(c => [...c.persons, ...(c.knocks ?? []).map(k => k.person)]))].sort().join(','))
  const { managers, adminOriginator } = useWalletManagers()
  const { find, reload, contacts } = useContactNames()
  useFocusEffect(reload)
  useEffect(() => {
    contactListeners.add(reload)
    return () => {
      contactListeners.delete(reload)
    }
  }, [reload])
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
        void resolveIdentity(client, key).then(
          ([, identity]) => {
            // A certified name is still someone's own words: nothing that reorders or hides text, one line, 80 characters.
            const name = (identity?.name ?? '').replace(/[\u0000-\u001f\u007f]/g, ' ').replace(HIDDEN_CHARS, '').trim().slice(0, 80)
            const avatar = identity?.avatarURL || undefined
            if (name || avatar) {
              overlay.set(key, { name: name || undefined, avatar })
              flushSoon()
            }
          },
          // No answer (offline, a slow server): the name made from the identifier stands, and the lookup is allowed again in a minute.
          () => {
            setTimeout(() => pending.delete(key), 60_000)
          }
        )
    }
    return undefined
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [managers, adminOriginator, tick])
  const sources = useCallback((key: string): NameSources => ({ contact: find(key)?.name, overlay: lookup(key)?.name, chosen: messenger?.chosenNameOf(key) }), [find, lookup, messenger, namesVersion]) // eslint-disable-line react-hooks/exhaustive-deps
  const myName = messenger?.displayName
  // Who looks like whom: chosen names against contacts, certified names, each other and yours; chosen and
  // certified names against everyone's generated names; generated names against each other.
  const clashing = useMemo(() => {
    const others = everyone.split(',').filter(p => p && p !== me)
    const entries: NameEntry[] = [
      ...others.map((person): NameEntry => {
        const { name, kind } = personName(person, sources(person))
        return { person, name, chosen: kind === 'chosen', certified: kind === 'certified', generated: kind === 'generated' }
      }),
      ...contacts.map(c => ({ person: c.identityKey.toLowerCase(), name: c.name ?? '', chosen: false })),
      ...(me && myName ? [{ person: me, name: myName, chosen: false }] : [])
    ]
    const known = [...new Set([...others, ...contacts.map(c => c.identityKey.toLowerCase()), ...(me ? [me] : [])])]
    return nameCollisions(entries, known.map(person => ({ person, name: generatedName(person) })))
  }, [everyone, me, myName, contacts, sources])
  const kindOf = useCallback((key: string): NameKind => (me && key === me ? 'chosen' : nameKindOf(sources(key))), [sources, me])
  // You: the name you chose, else "You" (a mention of you reads @You)
  const nameOf = useCallback(
    (key: string) => {
      if (me && key === me) return myName || t('msg_you')
      const { name } = personName(key, sources(key))
      return clashing.has(key) ? withExcerpt(name, key) : name
    },
    [sources, me, myName, t, clashing]
  )
  const selfChosen = useCallback((key: string) => isSelfChosen(sources(key)), [sources])
  const suggestedName = useCallback((key: string) => {
    const src = sources(key)
    return src.overlay?.trim() || src.chosen?.trim() || ''
  }, [sources])
  const avatarOf = useCallback((key: string) => find(key)?.cachedAvatarUrl || lookup(key)?.avatar || undefined, [find, lookup])
  const isContact = useCallback((key: string) => !!find(key), [find])
  return useMemo(() => ({ nameOf, kindOf, avatarOf, isContact, selfChosen, suggestedName }), [nameOf, kindOf, avatarOf, isContact, selfChosen, suggestedName])
}

export const usePersonNames = (): ((key: string) => string) => usePeople().nameOf

export function chatTitle(chat: { name?: string; others: string[]; kind?: string; x?: { kind: string } }, nameOf: (key: string) => string, youOnly: string): string {
  if (chat.name) return (chat.x?.kind ?? chat.kind) === 'channel' ? `#${chat.name}` : chat.name
  if (!chat.others.length) return youOnly
  const names = chat.others.map(nameOf)
  return names.length <= 3 ? names.join(', ') : `${names.slice(0, 3).join(', ')} +${names.length - 3}`
}

/** The Add contact screen's route, filled in with this person and, when they have one, their certified or chosen name (`People.suggestedName`). */
export function addContactRoute(key: string, name: string) {
  const params = name ? { identityKey: key, name, source: 'search' } : { identityKey: key }
  return { pathname: '/contact/add', params } as never
}

/** A chat restored from, or waiting on, another of this person's devices (not one this device started and is waiting on the other person for). */
export const waitsForDevice = (chat: { state: string; inviter?: string }, myDevice: string | undefined): boolean => chat.state === 'waiting' && !!myDevice && chat.inviter !== myDevice
