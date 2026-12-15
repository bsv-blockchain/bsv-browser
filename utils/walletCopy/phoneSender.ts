/**
 * Copy to computer (phone → BSV Desktop; bsv-desktop docs/copy-to-phone.md §3.2): what this phone
 * sends, read from its own storage and settings. The protocol itself is session.ts's runSender.
 *
 * - Records: each offered profile's own database, opened as a second connection for the copy
 *   (the profile that's open keeps its own; WAL lets both read). Nothing is switched: the person
 *   stays on the profile they had open. Opening runs the storage's migrate, which only creates
 *   what's missing; it changes no records.
 * - Settings and notes: the toolbox's SettingsBundle per profile (what the phone backs up), plus
 *   the browser's bookmarks. BSV Desktop maps this shape:
 *
 *     { format: 'bsv-browser-local', v: 1,
 *       profiles: { [index]: SettingsBundle },        // txNotes, blockedApps, durations, hideBalance, profileColor
 *       bookmarks: [{ url, title }] }
 */
import { StorageProvider } from '@bsv/wallet-toolbox-mobile'
import { StorageExpoSQLite } from '@bsv/expo-wallet-toolbox/core/storage'
import { toWalletChain } from '@bsv/expo-wallet-toolbox/core/config'
import type { AppChain } from '@bsv/expo-wallet-toolbox/core/networks'
import { getRegisteredDbs, selectLatestDb } from '@bsv/expo-wallet-toolbox/core/walletDbRegistry'
import { captureSettings } from '@bsv/expo-wallet-toolbox/core/backup/settingsBackup'
import bookmarkStore from '@/stores/BookmarkStore'

/** This app's network names, in BSV Desktop's ('teratest' is 'ttn' there). */
export const DESKTOP_CHAIN: Partial<Record<AppChain, string>> = { main: 'main', test: 'test', teratest: 'ttn' }

export interface OpenedProfileStorage {
  /** what the sync reader's makeAvailable answers: this storage's settings row */
  settings: unknown
  getSyncChunk(args: unknown): Promise<unknown>
  close(): Promise<void>
}

/** This profile's database on `chain`, opened for reading its records; null when it has none here. */
export async function openProfileStorage (identityKey: string, chain: AppChain): Promise<OpenedProfileStorage | null> {
  const known = await getRegisteredDbs(identityKey.slice(-8), chain)
  if (known.length === 0) return null
  const storage = new StorageExpoSQLite({
    ...StorageProvider.createStorageBaseOptions(toWalletChain(chain)),
    feeModel: { model: 'sat/kb', value: 100 },
    identityKey,
    databaseName: selectLatestDb(known),
  } as any)
  await storage.migrate('bsv-wallet', identityKey)
  const settings = await storage.makeAvailable()
  return {
    settings,
    getSyncChunk: async args => await storage.getSyncChunk(args as any),
    close: async () => { try { await storage.destroy() } catch { /* already closed */ } },
  }
}

export interface LocalBundle {
  format: 'bsv-browser-local'
  v: 1
  profiles: Record<string, unknown>
  bookmarks: Array<{ url: string, title: string }>
}

/** The settings-and-notes bundle for these profiles, and the bookmarks. */
export async function buildLocalBundle (profiles: Array<{ index: number, identityKey: string }>, chain: AppChain): Promise<LocalBundle> {
  const out: LocalBundle = { format: 'bsv-browser-local', v: 1, profiles: {}, bookmarks: [] }
  for (const p of profiles) {
    try {
      const raw = await captureSettings({ chain, identityKey: p.identityKey, profileIndex: p.index })
      if (raw) out.profiles[String(p.index)] = JSON.parse(raw)
    } catch { /* that profile's settings stay here; its records still go */ }
  }
  out.bookmarks = (bookmarkStore.bookmarks ?? [])
    .filter(b => typeof b?.url === 'string' && /^https?:\/\//i.test(b.url))
    .slice(0, 500)
    .map(b => ({ url: b.url, title: String(b.title ?? '').slice(0, 200) }))
  return out
}
