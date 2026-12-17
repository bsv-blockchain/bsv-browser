import type { WebView } from 'react-native-webview'

export type Tab = {
  id: number
  // The live URL the page is currently showing — drives the address bar and
  // history. Updated freely from WebView navigation events (incl. SPA route /
  // fragment changes). Does NOT drive the WebView source, so mirroring the
  // page's own client-side navigation here never forces a reload.
  url: string
  // The URL we command the WebView to load — drives source.uri. Only changes on
  // explicit navigation (address bar, homepage, deep link, restore). Decoupled
  // from `url` so passive nav-state updates can't navigate the page away.
  sourceUrl: string
  title: string
  webviewRef: React.RefObject<WebView<any> | null>
  canGoBack: boolean
  canGoForward: boolean
  isLoading: boolean
  isDesktopMode: boolean
  // A private tab keeps no history, no cookies or storage after it closes (the
  // WebView runs incognito), is never saved to disk and never shows in
  // Recently closed.
  isPrivate?: boolean
  // when the tab was last shown (ms); Settings → Close inactive tabs uses it
  lastActiveAt?: number
  thumbnailUri?: string
  // Host the current thumbnail represents. Recapture is skipped while a tab stays
  // on the same host and triggered when it changes (see the host-change effect).
  thumbnailHost?: string
  // Bumped on every capture. Appended to the thumbnail URI at render so expo-image
  // (which caches by URI) reloads the new bitmap — the file path is constant per
  // tab, so without this an overwritten thumbnail keeps showing the stale image.
  thumbnailVersion?: number
  // The tab group it belongs to (TabStore.groups). Never set on a private tab.
  groupId?: string
  // Pinned (Safari, Chrome): kept at the front, never folded as inactive or closed by Close all,
  // Close other tabs or Close inactive tabs. A pinned tab isn't in a group.
  pinned?: boolean
}
export type HistoryEntry = { title: string; url: string; timestamp: number }
// pinned: shown as a favourite on the new-tab page
// folder: optional group name in the Bookmarks hub (no folder = top level)
export type Bookmark = {
  title: string
  url: string
  added: number
  pinned?: boolean
  /** the favourite's place on the start page; favourites without one follow, in the order they were pinned */
  pinOrder?: number
  folder?: string
}

/** A closed tab, kept so it can be reopened with its back/forward history. */
export type ClosedTab = {
  url: string
  title: string
  closedAt: number
  history: { url: string; title: string }[]
  historyIndex: number
  /** the group it was in, so Undo puts it back there */
  groupId?: string
}
