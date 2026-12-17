/**
 * What the address bar's search finds besides pages and actions (desktop's ⌘K: "also finds
 * contacts, apps and recent activity", "Settings: …", and "Switch to <profile>"):
 *
 *   Profiles  "Switch to <name>" for the other visible profiles (Manage profiles' hidden ones left out)
 *   Contacts  saved people and addresses, by name, handle or the start of their key or address
 *   Apps      the app directory, by name, site, category or tag; opens in this tab
 *   Activity  the recent payments (the wallet's overview cache), by description, the start of
 *             a txid or an amount; opens its detail on Activity
 *   Settings  every wallet and browser setting (components/settings/settingsIndex.ts)
 *
 * Read when the bar is focused, ranked by utils/palette/paletteSearch (word starts). A private
 * tab gets apps and settings only: no contacts, payments or profiles on screen there.
 */
import { useCallback, useEffect, useState } from 'react'
import AsyncStorage from '@react-native-async-storage/async-storage'
import { router } from 'expo-router'
import { useTranslation } from 'react-i18next'
import { useWallet } from '@bsv/expo-wallet-toolbox/core/context/WalletContext'
import { profileLayoutOf, useProfiles } from '@bsv/expo-wallet-toolbox/core/profiles/profileStore'
import { visibleProfiles } from '@bsv/expo-wallet-toolbox/core/profiles/profileLayout'
import { profileLabel } from '@bsv/expo-wallet-toolbox/core/profiles/profileLabel'
import { createContactsStore, type ContactsDb, type ContactRow } from '@bsv/expo-wallet-toolbox/core/contacts/contactsStore'
import { readOverviewCache, type CachedAction } from '@bsv/expo-wallet-toolbox/core/walletOverviewCache'
import { formatAmount } from '@bsv/expo-wallet-toolbox/core/amountFormatHelpers'
import { getHideBalance } from '@bsv/expo-wallet-toolbox/core/hideBalance'
import { showToast } from '@bsv/expo-wallet-toolbox/ui/components/ui/Toast'
import { useSheet } from '@/context/SheetContext'
import { currentCatalogNetwork, useAppDirectory } from '@/utils/apps/appDirectory'
import { features } from '@/shared/features'
import {
  activityItems,
  appItems,
  contactItems,
  searchContent,
  type ContentItem,
  type PaletteContent
} from '@/utils/palette/paletteSearch'
import { SETTINGS_INDEX, searchSettings, type SettingEntry } from '@/components/settings/settingsIndex'
import type { PaletteItem } from '@/components/browser/SuggestionsDropdown'

/** Rows per section before "Show all". */
const CAP = 4

type Section = 'profiles' | 'contacts' | 'apps' | 'activity' | 'settings'

export function usePaletteContent({
  open,
  isPrivate,
  selectUrl
}: {
  /** the bar is focused: read contacts and activity now */
  open: boolean
  isPrivate: boolean
  /** opens an address in the current tab, as a page result does */
  selectUrl: (url: string) => void
}) {
  const { t } = useTranslation()
  const sheet = useSheet()
  const { storage, walletUserId, selectedNetwork, profiles, activeProfile, profilesSupported, switchProfile } = useWallet()
  const profilesState = useProfiles()
  const directory = useAppDirectory(currentCatalogNetwork(), open && features.appDirectory)

  const [contacts, setContacts] = useState<ContactRow[]>([])
  const [actions, setActions] = useState<CachedAction[]>([])
  const db = storage?.sqliteDb
  const ownKey = profilesState.profiles[profilesState.active]?.identityKey

  useEffect(() => {
    if (!open || isPrivate) return
    let cancelled = false
    if (db && walletUserId !== null) {
      const store = createContactsStore(db as unknown as ContactsDb)
      void Promise.all([store.listContacts(walletUserId), store.listAddressContacts(walletUserId)])
        .then(([people, addresses]) => {
          if (!cancelled) setContacts([...people, ...addresses])
        })
        .catch(() => {})
    }
    void readOverviewCache(AsyncStorage, ownKey, selectedNetwork, activeProfile).then(cached => {
      if (!cancelled) setActions(cached?.actions ?? [])
    })
    return () => {
      cancelled = true
    }
  }, [open, isPrivate, db, walletUserId, ownKey, selectedNetwork, activeProfile])

  const go = useCallback((path: string) => router.push(path as never), [])

  const openSetting = useCallback(
    (entry: SettingEntry) => {
      if (entry.target.kind === 'route') go(entry.target.path)
      else sheet.push('settings', { query: t(entry.labelKey) })
    },
    [go, sheet, t]
  )

  const run = useCallback(
    (item: PaletteContent) => {
      if (item.target.type === 'url') selectUrl(item.target.url)
      else go(item.target.path)
    },
    [go, selectUrl]
  )

  /** The content sections for what's typed, as palette rows. Empty until two characters. */
  const build = (txt: string, expanded: Set<string>): PaletteItem[] => {
    const query = txt.trim()
    if (query.length < 2) return []
    const items: PaletteItem[] = []
    const section = (id: Section, label: string, rows: PaletteItem[]) => {
      if (!rows.length) return
      items.push({ kind: 'header', key: `h-${id}`, label })
      const all = expanded.has(id) || rows.length <= CAP
      items.push(...(all ? rows : rows.slice(0, CAP)))
      if (!all) items.push({ kind: 'more', key: `more-${id}`, label: t('palette_show_all', { count: rows.length }), section: id })
    }
    const asRows = (found: PaletteContent[], icon: Extract<PaletteItem, { kind: 'action' }>['icon']): PaletteItem[] =>
      found.map(item => ({
        kind: 'action',
        key: item.id,
        label: item.title,
        subtitle: item.subtitle,
        icon,
        iconUrl: item.iconUrl,
        run: () => run(item)
      }))

    if (!isPrivate && profilesSupported) {
      const others = visibleProfiles(profiles, profileLayoutOf(profilesState), activeProfile).filter(p => p.index !== activeProfile)
      const rows: (ContentItem & { index: number; name: string })[] = others.map(p => {
        const name = profileLabel(p, t)
        return { id: `profile:${p.index}`, title: name, keywords: [t('idprof_switch_to', { name })], index: p.index, name }
      })
      section(
        'profiles',
        t('profiles_title'),
        searchContent(rows, query).map(p => ({
          kind: 'action',
          key: p.id,
          label: t('idprof_switch_to', { name: p.name }),
          icon: 'person-circle-outline',
          run: () => {
            void switchProfile(p.index)
              .then(() => showToast(t('profiles_switched_toast', { name: p.name }), { type: 'success' }))
              .catch(() => {})
          }
        }))
      )
    }

    if (!isPrivate) {
      const people = contactItems(
        contacts.map(row => ({
          kind: row.kind,
          recipient: row.identityKey,
          name: row.name,
          favourite: row.favourite,
          handle: row.cachedHandle
        })),
        { address: t('contacts_kind_address') }
      )
      section('contacts', t('contacts_title'), asRows(searchContent(people, query), 'person-outline'))
    }

    if (features.appDirectory) {
      section('apps', t('a11y_page_apps'), asRows(searchContent(appItems(directory.cards), query), 'apps-outline'))
    }

    if (!isPrivate) {
      const hidden = getHideBalance()
      const recent = activityItems(
        actions.map(action => ({
          txid: action.txid,
          satoshis: action.satoshis,
          title: action.description || `${action.txid.slice(0, 8)}…`,
          amount: hidden ? '' : formatAmount(Math.abs(action.satoshis), 'BSV', 0, { showPlus: action.satoshis > 0 })
        }))
      )
      section(
        'activity',
        t('a11y_page_activity'),
        asRows(searchContent(recent, query), 'time-outline')
      )
    }

    section(
      'settings',
      t('settings'),
      searchSettings(SETTINGS_INDEX, query, t).map(entry => ({
        kind: 'action',
        key: `setting-${entry.key}`,
        label: t('setsearch_cmd_title', { title: t(entry.labelKey) }),
        icon: entry.icon,
        run: () => openSetting(entry)
      }))
    )
    return items
  }

  /** changes when something the sections read has loaded */
  const version = `${contacts.length}|${actions.length}|${directory.cards.length}|${profiles.length}|${activeProfile}|${String(profilesState.hidden ?? '')}|${String(profilesState.order ?? '')}|${isPrivate}`
  return { build, version }
}
