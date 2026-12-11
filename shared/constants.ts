import { Platform } from 'react-native'
import { Bookmark } from './types/browser'

export const kNEW_TAB_URL = 'about:blank'
export const DEFAULT_HOMEPAGE_URL = 'https://mobile.bsvb.tech/landing.html'

/**
 * The default homepage is a web page so older app versions keep working; this
 * version shows the native home page over it instead (components/browser/StartPage).
 * Every address of that web page counts, so its old web design (the blue "Your browser /
 * Your identity" page) never shows: the site's root, /landing, /index.html, with or without www.
 */
const DEFAULT_HOMEPAGE_PATHS = new Set(['', '/', '/landing', '/landing.html', '/index.html'])

export const isDefaultHomepage = (url?: string | null): boolean => {
  if (!url) return false
  const bare = url.split(/[?#]/)[0].replace(/^http:/, 'https:')
  if (bare === DEFAULT_HOMEPAGE_URL) return true
  const match = /^https:\/\/(?:www\.)?mobile\.bsvb\.tech(\/[^?#]*)?$/i.exec(bare)
  return !!match && DEFAULT_HOMEPAGE_PATHS.has((match[1] ?? '').toLowerCase())
}

/**
 * Minimum bottom inset (px) for Android devices.
 * Keeps UI above the OS navigation bar even when safe-area-context reports 0.
 */
export const ANDROID_MIN_BOTTOM_INSET = 24

/**
 * Height of the address bar band: paddingTop(6) + field(44) + paddingBottom(4).
 */
export const ADDRESS_BAR_HEIGHT = 54

/**
 * Returns a safe bottom inset that respects a platform-appropriate minimum.
 * On Android, enforces at least ANDROID_MIN_BOTTOM_INSET to handle devices
 * where safe-area-context does not report the OS navigation bar height.
 */
export function safeBottomInset(bottom: number): number {
  return Platform.OS === 'android' ? Math.max(bottom, ANDROID_MIN_BOTTOM_INSET) : bottom
}

/** Brave-style bottom toolbar: Back, Forward, New tab, Tabs, Menu. */
export const TOOLBAR_HEIGHT = 48

/** The minimal bar left showing while a page scrolls: just the site's name. */
export const COMPACT_BAR_HEIGHT = 30

/**
 * How much of the screen the browser chrome takes at the top and bottom, in
 * one place so the page, the start page, tips and overlays all agree.
 *
 *   normal, bar at bottom:  [page] [address bar] [toolbar] [safe area]
 *   normal, bar at top:     [address bar] [page] [toolbar] [safe area]
 *   compact (scrolling):    a 30pt site label on the bar's edge, no toolbar
 */
export function chromeInsets(opts: { safeBottom: number; atTop: boolean; compact: boolean; fullscreen: boolean }): {
  top: number
  bottom: number
} {
  const { safeBottom, atTop, compact, fullscreen } = opts
  if (fullscreen) return { top: 0, bottom: 0 }
  if (compact)
    return atTop ? { top: COMPACT_BAR_HEIGHT, bottom: safeBottom } : { top: 0, bottom: safeBottom + COMPACT_BAR_HEIGHT }
  return atTop
    ? { top: ADDRESS_BAR_HEIGHT, bottom: safeBottom + TOOLBAR_HEIGHT }
    : { top: 0, bottom: safeBottom + ADDRESS_BAR_HEIGHT + TOOLBAR_HEIGHT }
}

export interface SearchEngine {
  id: string
  label: string
  /** URL template — `%s` is replaced with the encoded query */
  urlTemplate: string
}

export const SEARCH_ENGINES: SearchEngine[] = [
  { id: 'brave', label: 'Brave', urlTemplate: 'https://search.brave.com/search?q=%s' },
  { id: 'google', label: 'Google', urlTemplate: 'https://www.google.com/search?q=%s' },
  { id: 'bing', label: 'Bing', urlTemplate: 'https://www.bing.com/search?q=%s' },
  { id: 'duckduckgo', label: 'DuckDuckGo', urlTemplate: 'https://duckduckgo.com/?q=%s' },
  {
    id: 'startpage',
    label: 'Startpage',
    urlTemplate: 'https://www.startpage.com/sp/search?query=%s'
  }
]

export const DEFAULT_SEARCH_ENGINE_ID = 'startpage'

/** Auto-approve transactions below this satoshi amount without showing the spend modal */
export const DEFAULT_AUTO_APPROVE_THRESHOLD = 100_000
/** Minimum milliseconds between auto-approved transactions (global, origin-agnostic) */
export const AUTO_APPROVE_COOLDOWN_MS = 10_000
/** AsyncStorage key for persisted auto-approve threshold */
export const AUTO_APPROVE_STORAGE_KEY = 'autoApproveThreshold'

/** AsyncStorage key for custom ARC URL override (per network) */
export const arcUrlStorageKey = (network: string) => `arc_custom_url_${network}`
/** AsyncStorage key for custom ARC API token override (per network) */
export const arcApiTokenStorageKey = (network: string) => `arc_custom_api_token_${network}`

/** Default ARC URLs per network */
export const DEFAULT_ARC_URLS: Record<string, string> = {
  main: 'https://arcade-v2-us-1.bsvblockchain.tech',
  test: 'https://arcade-v2-testnet-us-1.bsvblockchain.tech',
  teratest: 'https://arcade-v2-ttn-us-1.bsvblockchain.tech'
}

/** Known ARC endpoint presets (mainnet-focused, user edits for other regions) */
export const KNOWN_ARC_URLS = [
  { label: 'Arcade v2 (default)', url: 'https://arcade-v2-us-1.bsvblockchain.tech', requiresToken: false },
  { label: 'Arcade', url: 'https://arcade-us-1.bsvb.tech', requiresToken: false },
  { label: 'TAAL', url: 'https://arc.taal.com', requiresToken: true },
  { label: 'GorillaPool', url: 'https://arc.gorillapool.io', requiresToken: false }
]

/**
 * Bookmarks every install starts with. Existing installs get each one once
 * (stores/BookmarkStore, DEFAULT_BOOKMARKS_VERSION), so a deleted one stays deleted.
 */
export const defaultBookmarks: Bookmark[] = [
  { title: 'BSV Radar', url: 'https://bsvradar.com/', added: 0 },
  { title: 'BSV Blockchain docs', url: 'https://bsvblockchain.com/docs/', added: 0 },
  // { title: 'BSV Association', url: 'https://bitcoinsv.com', added: 0 },
  // { title: 'Project Babbage', url: 'https://projectbabbage.com', added: 0 },
  // { title: 'Google', url: 'https://google.com', added: 0 },
  // { title: 'YouTube', url: 'https://youtube.com', added: 0 },
  // { title: 'Twitter', url: 'https://twitter.com', added: 0 },
  // { title: 'Facebook', url: 'https://facebook.com', added: 0 },
  // { title: 'GitHub', url: 'https://github.com', added: 0 },
  // { title: 'StackOverflow', url: 'https://stackoverflow.com', added: 0 },
  // { title: 'Reddit', url: 'https://reddit.com', added: 0 },
  // { title: 'Medium', url: 'https://medium.com', added: 0 }
]
