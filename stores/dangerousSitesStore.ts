// stores/dangerousSitesStore.ts
/**
 * Settings → Warn about dangerous sites: a list of active phishing hosts, refreshed weekly, kept
 * on the phone as hashes (utils/dangerousSites.ts), so checking a site sends nothing anywhere.
 *
 * Source: Phishing.Database (MIT licence, about 400,000 hosts checked as live). It's fetched from
 * GitHub for now; it should move to our own signed list service with the ad-blocking lists.
 *
 * Opening a listed site shows a warning instead of the page; "Continue anyway" allows that host
 * until the app restarts.
 */
import AsyncStorage from '@react-native-async-storage/async-storage'
import { File, Paths } from 'expo-file-system'
import { InteractionManager } from 'react-native'
import { buildTable, isListed } from '@/utils/dangerousSites'
import browserPrefsStore from '@/stores/browserPrefsStore'

export const DANGEROUS_LIST_URL =
  'https://raw.githubusercontent.com/mitchellkrogza/Phishing.Database/master/phishing-domains-ACTIVE.txt'
const REFRESH_MS = 7 * 24 * 60 * 60 * 1000
const RETRY_MS = 6 * 60 * 60 * 1000
const STAMP_KEY = 'dangerousSites.updatedAt'
const TRIED_KEY = 'dangerousSites.triedAt'

const pause = () => new Promise<void>(resolve => setTimeout(resolve, 0))

class DangerousSitesStore {
  private table: Float64Array | null = null
  private allowed = new Set<string>()
  private updating = false
  private loaded = false

  private get tableFile() {
    return new File(Paths.document, 'dangerous-sites.bin')
  }

  /**
   * Load the saved list, then refresh it when it's a week old (at most every 6 hours on failure).
   * `force` (turning the setting on) fetches it now if this phone has none.
   */
  async start(force = false) {
    if (browserPrefsStore.prefs.dangerousSiteWarnings === false) return
    if (!this.loaded) {
      this.loaded = true
      try {
        const file = this.tableFile
        if (file.exists) {
          const bytes = await file.bytes()
          const copy = bytes.slice().buffer
          this.table = new Float64Array(copy, 0, Math.floor(copy.byteLength / 8))
        }
      } catch {}
    }
    try {
      const [updatedAt, triedAt] = await Promise.all([AsyncStorage.getItem(STAMP_KEY), AsyncStorage.getItem(TRIED_KEY)])
      const now = Date.now()
      if (this.table && now - Number(updatedAt || 0) < REFRESH_MS) return
      if (!(force && !this.table) && now - Number(triedAt || 0) < RETRY_MS) return
      InteractionManager.runAfterInteractions(() => void this.refresh())
    } catch {}
  }

  private async refresh() {
    if (this.updating) return
    this.updating = true
    await AsyncStorage.setItem(TRIED_KEY, String(Date.now())).catch(() => {})
    const download = new File(Paths.cache, 'dangerous-sites.txt')
    try {
      if (download.exists) download.delete()
      const file = await File.downloadFileAsync(DANGEROUS_LIST_URL, download)
      const text = await file.text()
      file.delete()
      const table = await buildTable(text, pause)
      if (table.length < 1000) return // an empty or broken download: keep the old list
      const out = this.tableFile
      if (out.exists) out.delete()
      out.create()
      out.write(new Uint8Array(table.buffer))
      this.table = table
      await AsyncStorage.setItem(STAMP_KEY, String(Date.now()))
    } catch {
      try {
        if (download.exists) download.delete()
      } catch {}
    } finally {
      this.updating = false
    }
  }

  /** Whether to warn before opening this host. */
  isDangerous(host: string | undefined | null): boolean {
    if (!host || browserPrefsStore.prefs.dangerousSiteWarnings === false) return false
    if (this.allowed.has(host.toLowerCase())) return false
    return isListed(this.table, host)
  }

  /** "Continue anyway": stop warning about this host until the app restarts. */
  allow(host: string) {
    this.allowed.add(host.toLowerCase())
  }

  /** For tests. */
  setTable(table: Float64Array | null) {
    this.table = table
  }
}

const dangerousSitesStore = new DangerousSitesStore()
export default dangerousSitesStore
