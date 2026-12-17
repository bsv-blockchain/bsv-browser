// stores/browserPrefsStore.ts
import AsyncStorage from '@react-native-async-storage/async-storage'
import { makeAutoObservable, runInAction } from 'mobx'
import type { InactiveFoldAfter } from '@/utils/tabs/tabModel'

export type { InactiveFoldAfter } from '@/utils/tabs/tabModel'
export type TabsLayout = 'grid' | 'list'

export type InactiveTabsAfter = 'never' | 'day' | 'week' | 'month'

export interface BrowserPrefs {
  /** close private tabs when the app goes to the background */
  closePrivateOnLeave: boolean
  /** ask for Face ID / Touch ID / passcode before showing private tabs again */
  lockPrivateTabs: boolean
  /** block pop-ups a page opens without a tap (WKWebView's own rule) */
  blockPopups: boolean
  /** let pages start audio/video without a tap */
  autoplayMedia: boolean
  /** close tabs not used for this long, at launch */
  closeInactiveTabs: InactiveTabsAfter
  /** tabs not opened for this long fold into "Inactive tabs" on the tabs screen */
  inactiveTabsAfter: InactiveFoldAfter
  /** the tabs screen as thumbnails or as a compact list */
  tabsLayout: TabsLayout
  /** suggestions from the search engine while typing in the address bar (never in private tabs) */
  searchSuggestions: boolean
  /** load http:// pages over https:// when the site supports it, falling back when it doesn't */
  httpsUpgrade: boolean
  /** warn before opening a site on the phishing and malware list */
  dangerousSiteWarnings: boolean
  /** keep audio and video playing when the app is in the background or the screen locks */
  backgroundPlay: boolean
  /** Android: darken pages that have no dark theme while the app is dark (WebView's darkening) */
  darkPages: boolean
  /** a new tab opens with the keyboard in the address bar instead of on the start page */
  typeOnNewTab: boolean
}

const DEFAULTS: BrowserPrefs = {
  closePrivateOnLeave: false,
  lockPrivateTabs: false,
  blockPopups: true,
  autoplayMedia: true,
  closeInactiveTabs: 'never',
  inactiveTabsAfter: 'days7',
  tabsLayout: 'grid',
  searchSuggestions: true,
  httpsUpgrade: true,
  dangerousSiteWarnings: true,
  backgroundPlay: true,
  darkPages: false,
  typeOnNewTab: false
}

const STORAGE_KEY = 'browserPrefs'

export const INACTIVE_MS: Record<InactiveTabsAfter, number> = {
  never: Infinity,
  day: 24 * 60 * 60 * 1000,
  week: 7 * 24 * 60 * 60 * 1000,
  month: 30 * 24 * 60 * 60 * 1000
}

/** Settings → Privacy & security, Tabs and Content. */
class BrowserPrefsStore {
  prefs: BrowserPrefs = { ...DEFAULTS }
  loaded = false

  constructor() {
    makeAutoObservable(this, {}, { autoBind: true })
    void this.load()
  }

  private async load() {
    try {
      const raw = await AsyncStorage.getItem(STORAGE_KEY)
      const parsed = raw ? JSON.parse(raw) : {}
      runInAction(() => {
        this.prefs = { ...DEFAULTS, ...(parsed && typeof parsed === 'object' ? parsed : {}) }
        this.loaded = true
      })
    } catch {
      runInAction(() => (this.loaded = true))
    }
  }

  set<K extends keyof BrowserPrefs>(key: K, value: BrowserPrefs[K]) {
    this.prefs = { ...this.prefs, [key]: value }
    AsyncStorage.setItem(STORAGE_KEY, JSON.stringify(this.prefs)).catch(() => {})
  }
}

const browserPrefsStore = new BrowserPrefsStore()
export default browserPrefsStore
