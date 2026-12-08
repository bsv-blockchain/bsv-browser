// stores/TabStore.tsx
import { createRef } from 'react'
import { makeAutoObservable, runInAction } from 'mobx'
import { WebView } from 'react-native-webview'
import { LayoutAnimation, Platform } from 'react-native'
import { Tab, ClosedTab } from '@/shared/types/browser'
import { isDefaultHomepage, kNEW_TAB_URL } from '@/shared/constants'
import { buildLocationHrefScript, isValidUrl, normalizeUrlForHistory } from '@/utils/generalHelpers'
import { deleteThumbnail } from '@/utils/thumbnailService'
import AsyncStorage from '@react-native-async-storage/async-storage'
import type { WebViewNavigation } from 'react-native-webview'
import { maxTabsForTier, warmPoolSizeForTier } from '@bsv/expo-wallet-toolbox/core/deviceTier'
import { devLog } from '@bsv/expo-wallet-toolbox/core/logging'
import { perf } from '@/utils/perf'
import { sessionGrants } from '@bsv/expo-wallet-toolbox/core/permissions/sessionGrants'
import type { ProfileColorId } from '@bsv/expo-wallet-toolbox/core/profiles/profileColors'
import {
  migrateGroups,
  migrateTabGroup,
  newGroupId,
  nextGroupColor,
  siteHost,
  type TabGroup,
  pinnedFirst,
  arrangeTabs,
  type ArrangeBy
} from '@/utils/tabs/tabModel'
const STORAGE_KEYS = {
  TABS: 'tabs',
  ACTIVE: 'activeTabId',
  // Persisted per-tab navigation history so back/forward survives app restart.
  // Previously the in-memory tabNavigationHistories map was lost on cold start —
  // users tapped Back on a restored tab and the WebView's native history was
  // empty, leaving them stranded with a disabled Back button.
  NAV_HISTORY: 'tabNavigationHistories',
  NAV_HISTORY_INDEXES: 'tabHistoryIndexes',
  RECENTLY_CLOSED: 'recentlyClosedTabs',
  // Tab groups (name, colour); each tab names its group in `groupId`.
  GROUPS: 'tabGroups'
}

// Hard cap on simultaneously-open tabs. On overflow, the oldest non-active tab
// (by last-focused timestamp) is evicted. The cap is device-tier-aware via
// expo-device: SE-class hardware (low RAM) caps at 4, mid-range at 8, high at 12.
// This protects iPhone SE-class devices from unbounded thumbnail/metadata
// accumulation while letting flagship devices keep more tabs warm.
export const MAX_TABS = maxTabsForTier()

// Tier-aware warm pool — see warmPoolSizeForTier(). Low-tier iOS keeps one
// mounted WebView; flagship iOS keeps three so recent tab switches are instant.
export const WARM_POOL_SIZE = warmPoolSizeForTier()

export class TabStore {
  tabs: Tab[] = [] // Always initialize as an array
  /** newest first; private tabs and blank new tabs are never recorded */
  recentlyClosed: ClosedTab[] = []
  /** Tab groups. A group with no open tab is dropped when saved. */
  groups: TabGroup[] = []
  activeTabId = 1
  showTabsView = false
  isInitialized = false // Add initialization flag
  // True while a tab switch is waiting for the target page's first paint.
  // Drives a full-screen loading overlay so the previous tab's content is
  // never visible after the user taps a different tab.
  switchLoading = false
  private switchLoadingTimeout: ReturnType<typeof setTimeout> | null = null
  // Ends the 'tab.switch.toPaint' perf span (tap -> target page first paint).
  // Set when a web-page switch raises the loading overlay; called from
  // clearSwitchLoading() once the page paints. Dev-only via perf.mark.
  private switchPerfEnd: (() => void) | null = null
  // Debounce handle for persisting tabs. saveTabs() is called on nearly every
  // mutation (and twice per navigation via handleNavigationStateChange), each
  // doing JSON.stringify of all tabs + nav histories + AsyncStorage I/O on the
  // JS thread. Coalescing into one write per quiet window removes a major
  // tab-switch / navigation jank source.
  private saveTabsTimer: ReturnType<typeof setTimeout> | null = null
  private nextId = 1
  private tabNavigationHistories: { [tabId: number]: { url: string; title: string }[] } = {} // Track navigation history per tab
  private tabHistoryIndexes: { [tabId: number]: number } = {} // Track current position in history per tab
  // LRU bookkeeping for eviction when tab count exceeds MAX_TABS.
  private lastFocusedAt: Map<number, number> = new Map()
  // Tab IDs for which the next navigation state change is a programmatic history jump
  // (goBack / goForward / navigateToHistoryIndex). handleNavigationStateChange skips the
  // history-append logic for these so jumps are never mistaken for new navigations.
  //
  // This is a Map<tabId, remainingCount> instead of a Set because both
  // onNavigationStateChange and onLoadEnd call handleNavigationStateChange with
  // loading=false for the same navigation event.  Using a countdown of 2 ensures
  // both callbacks are treated as jumps and neither one spuriously appends a new
  // history entry (which would make back/forward look like a page refresh).
  private pendingHistoryJumps: Map<number, number> = new Map()
  // Signature of the last nav-state event we actually processed, per tab. WK
  // fires onNavigationStateChange (+ onLoadEnd) many times for a single
  // navigation — often 5-7 identical loading=false events. Deduping them here
  // kills the redundant store writes + log flood that competed with page JS on
  // the one JS thread. Bypassed while a programmatic jump is pending.
  private lastNavSig: Map<number, string> = new Map()
  constructor() {
    devLog('TabStore constructor called')
    makeAutoObservable(this, {}, { autoBind: true })
  }

  async initializeTabs() {
    if (this.isInitialized) return

    await this.loadTabs()

    // Settings → Close inactive tabs (read straight from storage: the prefs
    // store may still be loading this early in launch).
    try {
      const raw = await AsyncStorage.getItem('browserPrefs')
      const after = raw ? JSON.parse(raw).closeInactiveTabs : 'never'
      const ms: Record<string, number> = { day: 864e5, week: 6048e5, month: 2592e6 }
      if (ms[after]) this.closeInactiveTabs(ms[after])
    } catch {}

    // This logic is now safe because loadTabs has completed.
    if (this.tabs.length === 0) {
      devLog('No tabs found after loading, creating a new initial tab.')
      this.newTab()
    }

    // Use runInAction to safely update the state after async operations
    runInAction(() => {
      this.isInitialized = true
    })
  }

  createTab(url?: string | null, isPrivate = false): Tab {
    // Ensure url is never null or undefined
    const safeUrl = url && isValidUrl(url) ? normalizeUrlForHistory(url) : kNEW_TAB_URL
    return {
      id: this.nextId++,
      url: safeUrl,
      sourceUrl: safeUrl,
      title: 'New Tab',
      webviewRef: createRef<WebView>(),
      canGoBack: false,
      canGoForward: false,
      isLoading: false,
      isDesktopMode: false,
      lastActiveAt: Date.now(),
      ...(isPrivate ? { isPrivate: true } : {})
    }
  }

  /** A tab that keeps nothing: incognito WebView, no history, never saved. */
  newPrivateTab = () => {
    this.newTab(null, true)
  }

  newTab = (initialUrl?: string | null, isPrivate = false) => {
    devLog(`newTab() called with initialUrl=${initialUrl}`)
    LayoutAnimation.configureNext(LayoutAnimation.Presets.easeInEaseOut)

    // Enforce MAX_TABS via LRU eviction of the oldest non-active tab.
    if (this.tabs.length >= MAX_TABS) {
      this.evictLeastRecentlyUsed()
    }

    // Ensure initialUrl is never null or undefined
    const safeInitialUrl = initialUrl || kNEW_TAB_URL
    const newTab = this.createTab(safeInitialUrl, isPrivate)
    this.tabs.push(newTab)
    this.activeTabId = newTab.id
    this.lastFocusedAt.set(newTab.id, Date.now())

    // Initialize navigation history for new tab
    // ALWAYS include the new tab page as the first entry so users can navigate back to it
    if (
      safeInitialUrl &&
      safeInitialUrl !== kNEW_TAB_URL &&
      safeInitialUrl !== 'about:blank' &&
      isValidUrl(safeInitialUrl)
    ) {
      // Start with new tab page, then add the initial URL
      this.tabNavigationHistories[newTab.id] = [
        { url: kNEW_TAB_URL, title: 'New Tab' },
        { url: safeInitialUrl, title: safeInitialUrl }
      ]
      this.tabHistoryIndexes[newTab.id] = 1 // Currently on the initial URL
    } else {
      // For new tabs, start with new tab page in history
      this.tabNavigationHistories[newTab.id] = [{ url: kNEW_TAB_URL, title: 'New Tab' }]
      this.tabHistoryIndexes[newTab.id] = 0 // Currently on new tab page
    }

    this.saveTabs()
  }

  /**
   * IDs of the tabs whose WebViews should stay mounted so switching between
   * recently-used tabs is instant. The active tab is always first; the rest are
   * the most-recently-focused tabs, up to WARM_POOL_SIZE total. The render layer
   * mounts a WebView per id in this set and unmounts everything else.
   */
  get warmTabIds(): number[] {
    const ranked = [...this.tabs].sort((a, b) => {
      if (a.id === this.activeTabId) return -1
      if (b.id === this.activeTabId) return 1
      return (this.lastFocusedAt.get(b.id) ?? 0) - (this.lastFocusedAt.get(a.id) ?? 0)
    })
    return ranked.slice(0, WARM_POOL_SIZE).map(t => t.id)
  }

  /** True if the tab's WebView is currently mounted (warm) — switching to it is instant. */
  isWarm(id: number): boolean {
    return this.warmTabIds.includes(id)
  }

  get activeTab(): Tab | null {
    const tab = this.tabs.find(t => t.id === this.activeTabId)

    // If activeTabId is momentarily stale (e.g. mid close-all, before the new
    // active tab is committed), fall back to the first tab WITHOUT mutating state.
    // Writing activeTabId here is a side effect inside a MobX getter and races the
    // splice/reset loops; the close/switch paths already keep activeTabId correct,
    // so a read-only fallback is the safe choice.
    if (!tab && this.tabs.length > 0) {
      return this.tabs[0]
    }

    return tab || null
  }

  /**
   * Settings → Close inactive tabs: at launch, close tabs not shown for longer
   * than `maxAgeMs` (never the active one). Closed tabs go to Recently closed.
   */
  closeInactiveTabs(maxAgeMs: number) {
    if (!Number.isFinite(maxAgeMs)) return 0
    const cutoff = Date.now() - maxAgeMs
    const stale = this.tabs.filter(
      t => t.id !== this.activeTabId && !t.pinned && (t.lastActiveAt ?? Date.now()) < cutoff
    )
    for (const tab of stale) this.closeTab(tab.id)
    return stale.length
  }

  setActiveTab(id: number) {
    const targetTab = this.tabs.find(t => t.id === id)
    devLog(`setActiveTab(): Switching from tab ${this.activeTabId} to tab ${id}`)

    if (targetTab) targetTab.lastActiveAt = Date.now()
    if (targetTab && targetTab.id !== this.activeTabId) {
      devLog(`setActiveTab(): Setting activeTabId=${id}`)
      // Was the target already mounted (warm) BEFORE this switch? Compute with
      // the old activeTabId — a warm tab's WebView stays alive with its page
      // intact, so activating it is an instant swap with no reload.
      const targetWasWarm = this.isWarm(id)
      this.activeTabId = id
      this.lastFocusedAt.set(id, Date.now())

      // Raise the loading overlay in the same MobX commit as the active-tab
      // change so the previous tab's page never flashes while the new page
      // loads. Only for real web pages — the homepage (kNEW_TAB_URL) renders
      // natively with no WebView load event that would clear the overlay. And
      // only for COLD tabs: a warm tab needs no reload, so showing a spinner
      // over its already-painted page would be a pointless flash.
      const targetIsWebPage = targetTab.url !== kNEW_TAB_URL && targetTab.url.startsWith('http')
      this.switchLoading = targetIsWebPage && !targetWasWarm
      if (this.switchLoadingTimeout) clearTimeout(this.switchLoadingTimeout)
      if (this.switchLoading) {
        // Measure the user-perceived switch latency: tap -> target first paint.
        this.switchPerfEnd = perf.mark('tab.switch.toPaint')
        this.switchLoadingTimeout = setTimeout(() => this.clearSwitchLoading(), 8000)
      }

      this.saveActive().catch(e => console.error('saveActive failed', e))
    } else if (!targetTab) {
      console.warn(`setActiveTab(): Target tab ${id} not found`)
    } else {
      devLog(`setActiveTab(): Tab ${id} is already active, no change needed`)
    }
  }

  /**
   * Raise the loading overlay for an externally-opened web URL (deep link).
   * newTab()/updateTab() set activeTabId directly without going through
   * setActiveTab(), so they never raise switchLoading on their own. Without
   * this the browser would show a blank page while the WebView loads. Cleared
   * on WebView load end/error like a normal tab switch.
   */
  raiseLoadingForUrl(url: string) {
    const isWebPage = !!url && url !== kNEW_TAB_URL && url.startsWith('http')
    if (this.switchLoadingTimeout) clearTimeout(this.switchLoadingTimeout)
    this.switchLoading = isWebPage
    if (isWebPage) {
      this.switchLoadingTimeout = setTimeout(() => this.clearSwitchLoading(), 8000)
    }
  }

  clearSwitchLoading() {
    if (this.switchLoadingTimeout) {
      clearTimeout(this.switchLoadingTimeout)
      this.switchLoadingTimeout = null
    }
    if (this.switchPerfEnd) {
      this.switchPerfEnd()
      this.switchPerfEnd = null
    }
    this.switchLoading = false
  }

  /** Evict the oldest non-active tab when tab count exceeds MAX_TABS. */
  private evictLeastRecentlyUsed() {
    let oldestId: number | null = null
    let oldestTime = Infinity
    for (const t of this.tabs) {
      if (t.id === this.activeTabId || t.pinned) continue
      const focused = this.lastFocusedAt.get(t.id) ?? 0
      if (focused < oldestTime) {
        oldestTime = focused
        oldestId = t.id
      }
    }
    if (oldestId !== null) {
      devLog(`[TabStore] MAX_TABS reached (${MAX_TABS}); evicting tab ${oldestId}`)
      this.closeTab(oldestId)
    }
  }

  /** Free heavy resources for tabs that aren't currently active. Called from memory-warning. */
  purgeInactiveTabResources() {
    for (const t of this.tabs) {
      if (t.id === this.activeTabId) continue
      try {
        t.webviewRef?.current?.clearCache?.(true)
      } catch {}
    }
  }
  async saveActive() {
    await AsyncStorage.setItem(STORAGE_KEYS.ACTIVE, String(this.activeTabId))
  }
  setShowTabsView(show: boolean) {
    this.showTabsView = show
  }

  updateTab(id: number, patch: Partial<Tab>) {
    const tab = this.tabs.find(t => t.id === id)
    if (tab) {
      // Handle URL updates with null safety
      if ('url' in patch) {
        const newUrl = patch.url
        if (!newUrl || newUrl === null || newUrl === undefined || !isValidUrl(newUrl)) {
          patch.url = kNEW_TAB_URL
        } else {
          patch.url = normalizeUrlForHistory(newUrl)
        }
        // updateTab is only ever called for explicit navigation (address bar,
        // homepage, deep link) — never from passive nav-state events, which write
        // tab.url directly. So an updateTab URL change is a real load request:
        // sync sourceUrl too, which is what drives the WebView source.
        patch.sourceUrl = patch.url
      }

      const newUrl = patch.url
      const urlChanging = 'url' in patch && newUrl !== tab.url && newUrl && newUrl !== kNEW_TAB_URL

      // Log significant updates for debugging
      if ('url' in patch && newUrl !== tab.url) {
        devLog(`updateTab(): Updating tab ${id} URL from "${tab.url}" to "${newUrl}"`)
      }

      Object.assign(tab, patch)

      // When the URL changes via user navigation (address bar submit, suggestion tap, etc.),
      // immediately record the new entry in the tab's history. Use the URL as a placeholder
      // title — handleNavigationStateChange will update it once the page title arrives.
      // Also mark as a pending jump so handleNavigationStateChange doesn't double-append.
      if (urlChanging && newUrl) {
        const history = this.tabNavigationHistories[id] || []
        const currentIndex = this.tabHistoryIndexes[id] ?? -1
        const newHistory =
          currentIndex >= 0 ? history.slice(0, currentIndex + 1) : [{ url: kNEW_TAB_URL, title: 'New Tab' }]
        newHistory.push({ url: newUrl, title: newUrl })
        this.tabNavigationHistories[id] = newHistory
        this.tabHistoryIndexes[id] = newHistory.length - 1
        tab.canGoBack = newHistory.length > 1
        tab.canGoForward = false
        this.pendingHistoryJumps.set(id, 2)
      }

      this.saveTabs()
    } else {
      console.warn(`updateTab(): Tab with id ${id} not found`)
    }
  }

  /**
   * Record a freshly-captured thumbnail. Bumps thumbnailVersion so the render
   * URI changes and expo-image reloads the new bitmap (the on-disk path is
   * constant per tab). `host` is stored so we only recapture on host changes.
   */
  setThumbnail(id: number, uri: string, host: string) {
    const tab = this.tabs.find(t => t.id === id)
    if (!tab) return
    tab.thumbnailUri = uri
    tab.thumbnailHost = host
    tab.thumbnailVersion = (tab.thumbnailVersion ?? 0) + 1
    this.saveTabs()
  }

  /**
   * Drop a tab's thumbnail (file + reference) so the grid falls back to the
   * placeholder until a fresh capture lands. Called when the tab's host changes
   * — the old snapshot no longer represents the page. thumbnailHost is left as-is
   * so the host-change effect doesn't re-fire before the recapture completes.
   */
  /**
   * A background tab finished loading: take the page's title, and nothing else. Only the
   * active tab runs the full nav-state handler (history, address bar, saving every step);
   * without this a tab opened from a link outside the app, which loads behind the next one,
   * kept "New Tab" as its name in the tabs screen until you opened it.
   */
  setLoadedTitle(id: number, title: string | undefined, url: string | undefined) {
    const tab = this.tabs.find(t => t.id === id)
    const fresh = title?.trim() || ''
    if (!tab || !fresh || fresh === 'Loading…') return
    if (!url || url === 'about:blank' || url === kNEW_TAB_URL) return
    if (tab.title === fresh) return
    tab.title = fresh
    this.saveTabs()
  }

  dumpThumbnail(id: number) {
    const tab = this.tabs.find(t => t.id === id)
    if (!tab || !tab.thumbnailUri) return
    deleteThumbnail(id)
    tab.thumbnailUri = undefined
    this.saveTabs()
  }

  goBack(tabId: number) {
    const tab = this.tabs.find(t => t.id === tabId)
    const history = this.tabNavigationHistories[tabId] || []
    const currentIndex = this.tabHistoryIndexes[tabId] ?? -1

    devLog(`🔙 [TAB_STORE] goBack(): tabId=${tabId}`)

    // Log detailed webView ref information
    devLog(`🔙 [TAB_STORE] WebView ref details for tab ${tabId}:`, {
      hasTab: !!tab,
      hasWebViewRef: !!tab?.webviewRef,
      webViewRefCurrent: !!tab?.webviewRef?.current,
      webViewRefType: typeof tab?.webviewRef?.current,
      canGoBack: tab?.canGoBack,
      historyLength: history.length,
      currentIndex: currentIndex
    })

    if (!tab || !tab.webviewRef.current) {
      devLog(`🔙 [TAB_STORE] Cannot go back: missing tab or webview ref`)
      return
    }

    // HYBRID APPROACH: Use custom history for new tab scenarios, WebView native for others
    // The first history entry is always kNEW_TAB_URL (about:blank), which acts as a sentinel.
    // We never navigate back to it — the back button should be disabled before reaching it.
    const minNavigableIndex = history.length > 0 && history[0]?.url === kNEW_TAB_URL ? 1 : 0

    if (history.length > 1 && currentIndex > minNavigableIndex) {
      // Use custom history navigation for new tab page scenarios
      const newIndex = currentIndex - 1
      const entry = history[newIndex]
      const url = entry.url

      devLog(`🔙 [TAB_STORE] Using custom history navigation to: ${url} (index ${newIndex})`)

      this.tabHistoryIndexes[tabId] = newIndex

      // Update tab's navigation state based on new position
      tab.canGoBack = newIndex > minNavigableIndex
      tab.canGoForward = newIndex < history.length - 1

      // Navigate to the URL
      tab.url = url
      tab.title = entry.title || url

      this.pendingHistoryJumps.set(tabId, 2)
      try {
        // Escaped injection — a raw URL with a quote/backslash/newline/U+2028 would
        // be a JS syntax error and kill the iOS WebContent process (looks like a crash).
        tab.webviewRef.current.injectJavaScript(buildLocationHrefScript(url))
        devLog(`🔙 [TAB_STORE] Successfully navigated to: ${url}`)
      } catch (error) {
        console.error(`🔙 [TAB_STORE] Error navigating to ${url}:`, error)
      }

      this.saveTabs()
    } else if (tab.canGoBack) {
      // Fall back to WebView's native goBack for regular navigation
      devLog(`🔙 [TAB_STORE] Using WebView native goBack()`)
      try {
        tab.webviewRef.current.goBack()
        devLog(`🔙 [TAB_STORE] Successfully called WebView goBack()`)
      } catch (error) {
        console.error(`🔙 [TAB_STORE] Error calling WebView goBack():`, error)
      }
    } else {
      devLog(`🔙 [TAB_STORE] Cannot go back:`, {
        hasTab: !!tab,
        canGoBack: tab?.canGoBack || false,
        hasWebViewRef: !!tab?.webviewRef?.current,
        historyLength: history.length,
        currentIndex: currentIndex
      })
    }
  }

  goForward(tabId: number) {
    const tab = this.tabs.find(t => t.id === tabId)
    devLog(`🔜 [TAB_STORE] goForward(): tabId=${tabId}`)

    if (!tab) {
      devLog(`🔜 [TAB_STORE] Tab ${tabId} not found`)
      return
    }

    const history = this.tabNavigationHistories[tabId] || []
    const currentIndex = this.tabHistoryIndexes[tabId] ?? -1

    devLog(`🔜 [TAB_STORE] Navigation state:`, {
      historyLength: history.length,
      currentIndex,
      canGoForward: tab.canGoForward,
      currentUrl: tab.url,
      history: history.map((h, i) => `${i === currentIndex ? '→' : ' '} ${h.url}`)
    })

    // Use custom history navigation if we have meaningful history
    if (history.length > 1 && currentIndex < history.length - 1) {
      devLog(`🔜 [TAB_STORE] Using custom history navigation`)
      const newIndex = currentIndex + 1
      const entry = history[newIndex]
      const url = entry.url

      devLog(`🔜 [TAB_STORE] Navigating forward to index ${newIndex}: ${url}`)

      // Update history index
      this.tabHistoryIndexes[tabId] = newIndex

      // The first entry is always the new-tab sentinel; never count it as a navigable back target.
      const minNavigableIndex = history.length > 0 && history[0]?.url === kNEW_TAB_URL ? 1 : 0

      // Update tab's navigation state based on new position
      tab.canGoBack = newIndex > minNavigableIndex
      tab.canGoForward = newIndex < history.length - 1

      // Navigate to the URL
      tab.url = url

      this.pendingHistoryJumps.set(tabId, 2)
      try {
        tab.webviewRef.current?.injectJavaScript(buildLocationHrefScript(url))
      } catch (error) {
        console.error(`🔜 [TAB_STORE] Error navigating forward to ${url}:`, error)
      }

      devLog(`🔜 [TAB_STORE] Updated navigation state: canGoBack=${tab.canGoBack}, canGoForward=${tab.canGoForward}`)
    } else if (tab.canGoForward && tab.webviewRef.current) {
      // Fall back to WebView's native goForward() for single-page scenarios
      devLog(`🔜 [TAB_STORE] Using WebView native goForward()`)
      try {
        tab.webviewRef.current.goForward()
        devLog(`🔜 [TAB_STORE] Successfully called WebView goForward()`)
      } catch (error) {
        console.error(`🔜 [TAB_STORE] Error calling WebView goForward():`, error)
      }
    } else {
      devLog(`🔜 [TAB_STORE] Cannot go forward:`, {
        hasTab: !!tab,
        canGoForward: tab.canGoForward,
        hasWebViewRef: !!tab.webviewRef?.current,
        historyLength: history.length,
        currentIndex
      })
    }
  }

  /** Returns the navigation history and current index for a given tab (used by HistoryPopover). */
  getNavigationHistory(tabId: number): { entries: { url: string; title: string }[]; currentIndex: number } {
    return {
      entries: this.tabNavigationHistories[tabId] || [],
      currentIndex: this.tabHistoryIndexes[tabId] ?? -1
    }
  }

  /** Jump directly to a specific index in the tab's navigation history. */
  navigateToHistoryIndex(tabId: number, index: number) {
    const tab = this.tabs.find(t => t.id === tabId)
    const history = this.tabNavigationHistories[tabId] || []

    if (!tab || !tab.webviewRef.current || index < 0 || index >= history.length) {
      devLog(`🎯 [TAB_STORE] navigateToHistoryIndex(): invalid state`, {
        tabId,
        index,
        historyLength: history.length
      })
      return
    }

    const entry = history[index]
    const url = entry.url

    devLog(`🎯 [TAB_STORE] navigateToHistoryIndex(): tabId=${tabId}, index=${index}, url=${url}`)

    this.tabHistoryIndexes[tabId] = index
    tab.canGoBack = index > 0
    tab.canGoForward = index < history.length - 1
    tab.url = url
    tab.title = entry.title || url

    this.pendingHistoryJumps.set(tabId, 2)
    try {
      tab.webviewRef.current.injectJavaScript(buildLocationHrefScript(url))
    } catch (error) {
      console.error(`🎯 [TAB_STORE] Error navigating to history index ${index}:`, error)
    }

    this.saveTabs()
  }

  toggleDesktopMode(tabId: number) {
    const tab = this.tabs.find(t => t.id === tabId)
    if (tab) {
      tab.isDesktopMode = !tab.isDesktopMode
      this.saveTabs()
    }
  }

  closeTab = (id: number) => {
    LayoutAnimation.configureNext(LayoutAnimation.Presets.easeInEaseOut)
    const tabIndex = this.tabs.findIndex(t => t.id === id)
    if (tabIndex === -1) return
    const tab = this.tabs[tabIndex]
    this.rememberClosed(tab)
    if (tab.webviewRef?.current) {
      // Add cleanup before removing tab
      tab.webviewRef.current.stopLoading()
      tab.webviewRef.current.clearCache?.(true)
      tab.webviewRef.current.clearHistory?.()
    }
    deleteThumbnail(id)

    delete this.tabNavigationHistories[id]
    delete this.tabHistoryIndexes[id]
    this.lastFocusedAt.delete(id)
    this.lastNavSig.delete(id)
    this.tabs.splice(tabIndex, 1)
    this.endPrivateSessions([tab])

    if (this.tabs.length === 0) {
      this.newTab()
      return
    }

    // If we're closing the active tab, switch to another tab
    if (this.activeTabId === id) {
      const newActiveTab = this.tabs[Math.max(tabIndex - 1, 0)]
      this.setActiveTab(newActiveTab.id)
    }

    this.saveTabs()
  }

  handleNavigationStateChange(tabId: number, navState: WebViewNavigation) {
    const tab = this.tabs.find(t => t.id === tabId)

    if (!tab) {
      devLog(`handleNavigationStateChange(): Tab ${tabId} not found, skipping`)
      return
    }

    // Always update loading state
    tab.isLoading = navState.loading

    // Note: Navigation state will be calculated after history updates to ensure accuracy

    // Only update URL and history when navigation completes and we have a valid URL
    const rawUrl = navState.url || kNEW_TAB_URL
    // Normalize the URL to strip transient challenge parameters (e.g. Cloudflare __cf_chl_tk)
    // that would otherwise cause redirect loops to be treated as distinct navigations.
    const currentUrl = normalizeUrlForHistory(rawUrl)

    // Idempotency guard: skip WK's redundant repeat events. A pending programmatic
    // jump must still flow through (the countdown at 2 expects both the
    // onNavigationStateChange and onLoadEnd events), and any change in loading /
    // url / title is a real update. Everything else is a duplicate — return before
    // the history scan, store writes, and nav-state log run again for nothing.
    const navSig = `${navState.loading}|${currentUrl}|${navState.title ?? ''}|${navState.canGoBack}|${navState.canGoForward}`
    const jumpPending = (this.pendingHistoryJumps.get(tabId) ?? 0) > 0
    if (!jumpPending && this.lastNavSig.get(tabId) === navSig) return
    this.lastNavSig.set(tabId, navSig)

    if (!navState.loading && currentUrl && isValidUrl(currentUrl)) {
      // Countdown-based jump detection: each programmatic navigation sets the count to 2
      // because both onNavigationStateChange and onLoadEnd fire handleNavigationStateChange
      // with loading=false for the same event.  Decrementing on each loading=false call
      // ensures both are suppressed without letting a stale token block a future organic
      // navigation.
      const jumpCount = this.pendingHistoryJumps.get(tabId) ?? 0
      const isJump = jumpCount > 0
      if (isJump) {
        const remaining = jumpCount - 1
        if (remaining <= 0) {
          this.pendingHistoryJumps.delete(tabId)
        } else {
          this.pendingHistoryJumps.set(tabId, remaining)
        }
      }

      const history = this.tabNavigationHistories[tabId] || []
      const currentIndex = this.tabHistoryIndexes[tabId] ?? -1

      // Update tab.url to whatever the WebView actually landed on (handles redirects etc.)
      if (currentUrl !== tab.url) {
        tab.url = currentUrl
      }

      // Always update the title on the current history entry when a real title arrives.
      // We intentionally do NOT write navState.title when first creating an entry (done
      // in updateTab/goBack/goForward/navigateToHistoryIndex with the URL as placeholder)
      // because the first navState event after a URL change still carries the *previous*
      // page's title. Title correction happens here, safely, once the page has settled.
      const freshTitle = navState.title?.trim() || ''
      if (freshTitle) {
        tab.title = freshTitle
        // Also update the history entry for the current position
        if (history[currentIndex]) {
          history[currentIndex].title = freshTitle
        }
      }

      // If this was a programmatic jump (goBack / goForward / navigateToHistoryIndex /
      // updateTab URL change), the history entry is already recorded — skip append logic.
      if (!isJump && currentUrl !== 'about:blank') {
        if (currentUrl !== history[currentIndex]?.url) {
          // Genuine new navigation — append to history, truncating any forward stack.
          if (currentUrl === kNEW_TAB_URL) {
            const newTabIndex = history.findIndex(e => e.url === kNEW_TAB_URL)
            if (newTabIndex >= 0) {
              this.tabHistoryIndexes[tabId] = newTabIndex
            } else {
              history.unshift({ url: kNEW_TAB_URL, title: 'New Tab' })
              this.tabHistoryIndexes[tabId] = 0
            }
          } else {
            // Use URL as placeholder title — it will be corrected above on the next event
            // once the page has set its <title>.
            const newHistory =
              currentIndex >= 0 ? history.slice(0, currentIndex + 1) : [{ url: kNEW_TAB_URL, title: 'New Tab' }]
            newHistory.push({ url: currentUrl, title: currentUrl })
            this.tabNavigationHistories[tabId] = newHistory
            this.tabHistoryIndexes[tabId] = newHistory.length - 1
          }
        }
      }

      this.saveTabs()
    }

    // HYBRID APPROACH: Calculate navigation state after history updates
    // This ensures canGoBack/canGoForward reflect the current history state
    const finalHistory = this.tabNavigationHistories[tabId] || []
    const finalCurrentIndex = this.tabHistoryIndexes[tabId] ?? -1

    // Use custom history logic if we have meaningful history (more than just current page)
    // Otherwise fall back to WebView's native state.
    // The first history entry is always kNEW_TAB_URL (about:blank), which acts as a sentinel —
    // we never navigate back to it, so the minimum navigable index is 1 in that case.
    const finalMinNavigableIndex = finalHistory.length > 0 && finalHistory[0]?.url === kNEW_TAB_URL ? 1 : 0
    if (finalHistory.length > 1) {
      tab.canGoBack = finalCurrentIndex > finalMinNavigableIndex
      tab.canGoForward = finalCurrentIndex < finalHistory.length - 1
      devLog(
        `🔄 Using custom navigation state: canGoBack=${tab.canGoBack}, canGoForward=${tab.canGoForward}, historyIndex=${finalCurrentIndex}/${finalHistory.length - 1}`
      )
    } else {
      // Fall back to WebView's native state for single-page scenarios
      tab.canGoBack = navState.canGoBack
      tab.canGoForward = navState.canGoForward
    }
  }

  /** Keep a closed tab so it can be reopened (Recently closed / Undo). */
  private rememberClosed(tab: Tab) {
    if (tab.isPrivate) return
    // a home tab (new tab, or the default homepage drawn as the home page) isn't worth reopening
    if (!tab.url || tab.url === kNEW_TAB_URL || isDefaultHomepage(tab.url) || !isValidUrl(tab.url)) return
    const history = this.tabNavigationHistories[tab.id] ?? [{ url: tab.url, title: tab.title }]
    const entry: ClosedTab = {
      url: tab.url,
      title: tab.title || tab.url,
      closedAt: Date.now(),
      history: history.slice(-50),
      historyIndex: Math.min(this.tabHistoryIndexes[tab.id] ?? history.length - 1, history.length - 1),
      ...(tab.groupId ? { groupId: tab.groupId } : {})
    }
    this.recentlyClosed = [entry, ...this.recentlyClosed.filter(c => c.url !== entry.url)].slice(
      0,
      TabStore.RECENTLY_CLOSED_MAX
    )
    this.saveTabs()
  }

  /** Reopen a closed tab (newest by default) with its back/forward history. */
  reopenClosedTab = (index = 0): boolean => {
    const entry = this.recentlyClosed[index]
    if (!entry) return false
    this.recentlyClosed = this.recentlyClosed.filter((_, i) => i !== index)
    this.newTab(entry.url)
    const id = this.activeTabId
    if (entry.groupId && this.groups.some(g => g.id === entry.groupId)) {
      const reopened = this.tabs.find(t => t.id === id)
      if (reopened) reopened.groupId = entry.groupId
    }
    if (entry.history.length > 0) {
      this.tabNavigationHistories[id] = entry.history
      this.tabHistoryIndexes[id] = entry.historyIndex
      const tab = this.tabs.find(t => t.id === id)
      if (tab) {
        tab.title = entry.title
        tab.canGoBack = entry.historyIndex > 0
        tab.canGoForward = entry.historyIndex < entry.history.length - 1
      }
    }
    this.saveTabs()
    return true
  }

  forgetClosedTabs = () => {
    this.recentlyClosed = []
    this.saveTabs()
  }

  async clearAllTabs() {
    devLog('clearAllTabs() called')
    // Atomic close-all: tear down every WebView/thumbnail/history map inline, reset
    // state, then create ONE fresh tab. We deliberately do NOT loop closeTab(): that
    // fires LayoutAnimation.configureNext per tab (+ a recursive newTab when length
    // hits 0) and a per-tab setActiveTab that raises switchLoading with an 8s timer —
    // N+2 CoreAnimation commits plus stacked timers in one JS frame, a real-device
    // instability/termination risk. A single configureNext animates the whole
    // transition once.
    LayoutAnimation.configureNext(LayoutAnimation.Presets.easeInEaseOut)

    // Cancel any in-flight tab-switch overlay + its 8s watchdog so a stale timer
    // can't fire against the fresh tab after close-all.
    this.clearSwitchLoading()

    for (const tab of this.tabs) {
      this.rememberClosed(tab)
      if (tab.webviewRef?.current) {
        try {
          tab.webviewRef.current.stopLoading()
          tab.webviewRef.current.clearCache?.(true)
          tab.webviewRef.current.clearHistory?.()
        } catch {}
      }
      deleteThumbnail(tab.id)
    }

    const closing = this.tabs.slice()
    this.tabs = []
    this.endPrivateSessions(closing)
    this.tabNavigationHistories = {}
    this.tabHistoryIndexes = {}
    this.lastFocusedAt.clear()
    this.lastNavSig.clear()
    this.pendingHistoryJumps.clear()
    this.nextId = 1

    // Create the single replacement tab directly (no LayoutAnimation here — the
    // configureNext above already covers this commit).
    const fresh = this.createTab(kNEW_TAB_URL)
    this.tabs.push(fresh)
    this.activeTabId = fresh.id
    this.lastFocusedAt.set(fresh.id, Date.now())
    this.tabNavigationHistories[fresh.id] = [{ url: kNEW_TAB_URL, title: 'New Tab' }]
    this.tabHistoryIndexes[fresh.id] = 0

    this.saveTabs()
  }

  /**
   * Close several tabs at once (the tabs screen's Close all, Close group, a selection, Close all
   * inactive): one layout animation and one save, not one per tab. Each goes to Recently closed
   * as closeTab would. If the active tab closes, the nearest remaining tab becomes active; if none
   * remain, a new tab opens.
   */
  closeTabs(ids: number[]) {
    const closing = new Set(ids)
    const closed = this.tabs.filter(t => closing.has(t.id))
    if (closed.length === 0) return
    if (closed.length === 1) return this.closeTab(closed[0].id)
    LayoutAnimation.configureNext(LayoutAnimation.Presets.easeInEaseOut)
    const activeIndex = this.tabs.findIndex(t => t.id === this.activeTabId)
    const activeClosing = closing.has(this.activeTabId)
    for (const tab of closed) {
      this.rememberClosed(tab)
      if (tab.webviewRef?.current) {
        try {
          tab.webviewRef.current.stopLoading()
          tab.webviewRef.current.clearCache?.(true)
          tab.webviewRef.current.clearHistory?.()
        } catch {}
      }
      deleteThumbnail(tab.id)
      delete this.tabNavigationHistories[tab.id]
      delete this.tabHistoryIndexes[tab.id]
      this.lastFocusedAt.delete(tab.id)
      this.lastNavSig.delete(tab.id)
      this.pendingHistoryJumps.delete(tab.id)
    }
    const before = this.tabs
    this.tabs = this.tabs.filter(t => !closing.has(t.id))
    this.endPrivateSessions(closed)
    if (this.tabs.length === 0) {
      this.clearSwitchLoading()
      this.newTab()
      return
    }
    if (activeClosing) {
      // the nearest survivor before the old active tab, else the first after it
      const earlier = before
        .slice(0, Math.max(activeIndex, 0))
        .reverse()
        .find(t => !closing.has(t.id))
      this.setActiveTab((earlier ?? this.tabs[0]).id)
    }
    this.saveTabs()
  }

  /**
   * A private tab's "Until I lock" wallet approvals end with it, unless another open tab is
   * still on the same site.
   */
  private endPrivateSessions(closed: Tab[]) {
    for (const tab of closed) {
      if (!tab.isPrivate) continue
      const host = siteHost(tab.url)
      if (!host || this.tabs.some(t => siteHost(t.url) === host)) continue
      try {
        sessionGrants.forgetHost(host)
      } catch {}
    }
  }

  /** Put the tabs in this order (ids not listed keep their relative order, after the listed ones). */
  setTabOrder(ids: number[]) {
    const byId = new Map(this.tabs.map(t => [t.id, t]))
    const ordered: Tab[] = []
    const seen = new Set<number>()
    for (const id of ids) {
      const tab = byId.get(id)
      if (tab && !seen.has(id)) {
        ordered.push(tab)
        seen.add(id)
      }
    }
    for (const tab of this.tabs) if (!seen.has(tab.id)) ordered.push(tab)
    this.tabs = pinnedFirst(ordered)
    this.saveTabs()
  }

  /**
   * Pin or unpin a tab. A pinned tab moves to the end of the pinned tabs at the front and leaves
   * its group; an unpinned one becomes the first of the others. Returns whether it's pinned now.
   */
  togglePinTab(id: number): boolean {
    const tab = this.tabs.find(t => t.id === id)
    if (!tab || tab.isPrivate) return false
    LayoutAnimation.configureNext(LayoutAnimation.Presets.easeInEaseOut)
    const pinning = !tab.pinned
    const rest = this.tabs.filter(t => t.id !== id)
    const pinnedCount = rest.filter(t => t.pinned).length
    if (pinning) {
      tab.pinned = true
      tab.groupId = undefined
    } else tab.pinned = undefined
    this.tabs = [...rest.slice(0, pinnedCount), tab, ...rest.slice(pinnedCount)]
    this.saveTabs()
    return pinning
  }

  /** Safari's Arrange tabs, by site or by title. Returns the old order, for Undo. */
  arrangeTabs(by: ArrangeBy): number[] {
    const before = this.tabs.map(t => t.id)
    LayoutAnimation.configureNext(LayoutAnimation.Presets.easeInEaseOut)
    const regular = this.tabs.filter(t => !t.isPrivate)
    const order = arrangeTabs(regular, by)
    // private tabs keep their places after the others; setTabOrder appends unlisted ids
    this.setTabOrder(order)
    return before
  }

  /** A copy of a tab, opened next to it (in its group, if any) with its back/forward history. */
  duplicateTab(id: number): number | null {
    const source = this.tabs.find(t => t.id === id)
    if (!source) return null
    if (this.tabs.length >= MAX_TABS) this.evictLeastRecentlyUsed()
    const copy = this.createTab(source.url, !!source.isPrivate)
    copy.title = source.title
    if (source.groupId && this.groupById(source.groupId)) copy.groupId = source.groupId
    const at = this.tabs.findIndex(t => t.id === id)
    this.tabs = pinnedFirst([...this.tabs.slice(0, at + 1), copy, ...this.tabs.slice(at + 1)])
    const history = this.tabNavigationHistories[id]
    this.tabNavigationHistories[copy.id] = history
      ? history.map(e => ({ ...e }))
      : [{ url: kNEW_TAB_URL, title: 'New Tab' }]
    this.tabHistoryIndexes[copy.id] = history ? (this.tabHistoryIndexes[id] ?? history.length - 1) : 0
    this.saveTabs()
    return copy.id
  }

  groupById(id: string | null | undefined): TabGroup | undefined {
    return id ? this.groups.find(g => g.id === id) : undefined
  }

  tabsInGroup(id: string): Tab[] {
    return this.tabs.filter(t => t.groupId === id)
  }

  /** Make a group of these tabs (private tabs are left out). Returns its id, or null if none could join. */
  createGroup(tabIds: number[], name = '', color?: ProfileColorId): string | null {
    const ids = new Set(tabIds)
    const members = this.tabs.filter(t => ids.has(t.id) && !t.isPrivate)
    if (members.length === 0) return null
    const group: TabGroup = {
      id: newGroupId(),
      name: name.trim().slice(0, 60),
      color: color ?? nextGroupColor(this.groups, this.tabs),
      createdAt: Date.now()
    }
    this.groups = [...this.groups, group]
    for (const tab of members) {
      tab.groupId = group.id
      tab.pinned = undefined
    }
    this.tabs = pinnedFirst(this.tabs)
    this.saveTabs()
    return group.id
  }

  addToGroup(tabIds: number[], groupId: string) {
    if (!this.groupById(groupId)) return
    const ids = new Set(tabIds)
    for (const tab of this.tabs)
      if (ids.has(tab.id) && !tab.isPrivate) {
        tab.groupId = groupId
        tab.pinned = undefined
      }
    this.tabs = pinnedFirst(this.tabs)
    this.saveTabs()
  }

  removeFromGroup(tabIds: number[]) {
    const ids = new Set(tabIds)
    for (const tab of this.tabs) if (ids.has(tab.id)) tab.groupId = undefined
    this.saveTabs()
  }

  renameGroup(groupId: string, name: string) {
    this.groups = this.groups.map(g => (g.id === groupId ? { ...g, name: name.trim().slice(0, 60) } : g))
    this.saveTabs()
  }

  setGroupColor(groupId: string, color: ProfileColorId) {
    this.groups = this.groups.map(g => (g.id === groupId ? { ...g, color } : g))
    this.saveTabs()
  }

  /** Ungroup: the tabs stay open, on their own. Returns the group and its tab ids, for Undo. */
  ungroup(groupId: string): { group: TabGroup; tabIds: number[] } | null {
    const group = this.groupById(groupId)
    if (!group) return null
    const tabIds = this.tabs.filter(t => t.groupId === groupId).map(t => t.id)
    for (const tab of this.tabs) if (tab.groupId === groupId) tab.groupId = undefined
    this.groups = this.groups.filter(g => g.id !== groupId)
    this.saveTabs()
    return { group, tabIds }
  }

  /** Put a removed group back (Undo after Ungroup). */
  restoreGroup(group: TabGroup, tabIds: number[]) {
    if (!this.groupById(group.id)) this.groups = [...this.groups, group]
    this.addToGroup(tabIds, group.id)
  }

  /** A new tab in a group (the group's "Add tab"). */
  newTabInGroup(groupId: string, url?: string | null) {
    this.newTab(url)
    const tab = this.tabs.find(t => t.id === this.activeTabId)
    if (tab && this.groupById(groupId)) tab.groupId = groupId
    this.saveTabs()
  }

  /**
   * A tab a page opened (a link to a new window, Open in new tab): it joins the opener's group,
   * as Chrome does. A private opener's tabs stay private.
   */
  newTabFromOpener(url: string, openerId: number | null | undefined, isPrivate?: boolean) {
    const opener = openerId != null ? this.tabs.find(t => t.id === openerId) : undefined
    const priv = isPrivate ?? !!opener?.isPrivate
    this.newTab(url, priv)
    if (!priv && opener?.groupId && this.groupById(opener.groupId)) {
      const tab = this.tabs.find(t => t.id === this.activeTabId)
      if (tab) tab.groupId = opener.groupId
      this.saveTabs()
    }
  }

  // Initialize with mock tabs for testing
  initializeWithMockTabs(count: number = 6) {
    devLog(`Initializing with ${count} mock tabs`)

    // Clear existing tabs
    this.tabs = []
    this.tabNavigationHistories = {}
    this.tabHistoryIndexes = {}

    // Create blank tabs
    for (let i = 0; i < count; i++) {
      const mockTab = this.createTab() // Creates blank tab
      mockTab.title = `Tab ${i + 1}`
      this.tabs.push(mockTab)

      // Initialize empty navigation history for blank tabs
      this.tabNavigationHistories[mockTab.id] = []
      this.tabHistoryIndexes[mockTab.id] = -1
    }

    // Set first tab as active
    if (this.tabs.length > 0) {
      this.activeTabId = this.tabs[0].id
    }

    devLog(`${count} mock tabs created`)
    this.saveTabs()
  }

  // Debounced persistence. Callers fire this freely on every mutation; the
  // actual serialization + AsyncStorage write is coalesced to once per quiet
  // window (SAVE_DEBOUNCE_MS). Use flushTabs() to force an immediate write
  // (e.g. on app background) so nothing is lost on a cold kill.
  private static readonly SAVE_DEBOUNCE_MS = 400
  private static readonly RECENTLY_CLOSED_MAX = 10

  saveTabs() {
    if (this.saveTabsTimer) clearTimeout(this.saveTabsTimer)
    this.saveTabsTimer = setTimeout(() => {
      this.saveTabsTimer = null
      this.persistTabs().catch(e => console.error('persistTabs failed', e))
    }, TabStore.SAVE_DEBOUNCE_MS)
  }

  /** Force an immediate persist, cancelling any pending debounced write. */
  async flushTabs() {
    if (this.saveTabsTimer) {
      clearTimeout(this.saveTabsTimer)
      this.saveTabsTimer = null
    }
    await this.persistTabs()
  }

  private async persistTabs() {
    // Private tabs never touch disk: not the tab, not its history.
    const kept = this.tabs.filter(t => !t.isPrivate)
    const keptIds = new Set(kept.map(t => t.id))
    const serializable = kept.map(({ webviewRef, ...rest }) => rest)
    const navHistory = Object.fromEntries(
      Object.entries(this.tabNavigationHistories).filter(([id]) => keptIds.has(Number(id)))
    )
    const navIndexes = Object.fromEntries(
      Object.entries(this.tabHistoryIndexes).filter(([id]) => keptIds.has(Number(id)))
    )
    const activeId = keptIds.has(this.activeTabId) ? this.activeTabId : (kept[kept.length - 1]?.id ?? this.activeTabId)
    const liveGroups = new Set(kept.map(t => t.groupId).filter(Boolean))
    const groups = this.groups.filter(g => liveGroups.has(g.id))
    await AsyncStorage.multiSet([
      [STORAGE_KEYS.TABS, JSON.stringify(serializable)],
      [STORAGE_KEYS.ACTIVE, String(activeId)],
      [STORAGE_KEYS.NAV_HISTORY, JSON.stringify(navHistory)],
      [STORAGE_KEYS.NAV_HISTORY_INDEXES, JSON.stringify(navIndexes)],
      [STORAGE_KEYS.RECENTLY_CLOSED, JSON.stringify(this.recentlyClosed)],
      [STORAGE_KEYS.GROUPS, JSON.stringify(groups)]
    ])
  }

  async loadTabs() {
    try {
      const [[, tabsJson], [, activeIdStr], [, navHistJson], [, navIdxJson], [, closedJson], [, groupsJson]] =
        await AsyncStorage.multiGet([
          STORAGE_KEYS.TABS,
          STORAGE_KEYS.ACTIVE,
          STORAGE_KEYS.NAV_HISTORY,
          STORAGE_KEYS.NAV_HISTORY_INDEXES,
          STORAGE_KEYS.RECENTLY_CLOSED,
          STORAGE_KEYS.GROUPS
        ])
      let restoredClosed: ClosedTab[] = []
      try {
        const parsedClosed = closedJson ? JSON.parse(closedJson) : []
        if (Array.isArray(parsedClosed)) restoredClosed = parsedClosed.slice(0, TabStore.RECENTLY_CLOSED_MAX)
      } catch {}

      const parsed = tabsJson ? JSON.parse(tabsJson) : []
      // Saved before groups existed: no groups, and no tab names one.
      let restoredGroups: TabGroup[] = []
      try {
        restoredGroups = migrateGroups(groupsJson ? JSON.parse(groupsJson) : [], Array.isArray(parsed) ? parsed : [])
      } catch {}
      const groupIds = new Set(restoredGroups.map(g => g.id))
      const withRefs = parsed.map((t: any) => ({
        ...migrateTabGroup(t, groupIds),
        // Migrate tabs persisted before the url/sourceUrl split: load them at the
        // last live URL so a restored tab opens where it left off.
        sourceUrl: t.sourceUrl ?? t.url ?? kNEW_TAB_URL,
        webviewRef: createRef<WebView>()
      }))

      // Rehydrate navigation history maps if present. canGoBack/canGoForward are
      // recomputed from the restored history+index so the back button reflects
      // real available history rather than stale boolean flags.
      let restoredNavHist: { [tabId: number]: { url: string; title: string }[] } = {}
      let restoredNavIdx: { [tabId: number]: number } = {}
      try {
        restoredNavHist = navHistJson ? JSON.parse(navHistJson) : {}
        restoredNavIdx = navIdxJson ? JSON.parse(navIdxJson) : {}
      } catch (e) {
        console.warn('loadTabs: nav history parse failed, starting fresh', e)
      }

      runInAction(() => {
        // drop home tabs recorded by earlier versions
        this.recentlyClosed = restoredClosed.filter(c => !isDefaultHomepage(c.url))
        this.groups = restoredGroups
        this.tabNavigationHistories = restoredNavHist
        this.tabHistoryIndexes = restoredNavIdx
        this.tabs = withRefs.map((t: any) => {
          const hist = restoredNavHist[t.id] || []
          const idx = restoredNavIdx[t.id] ?? -1
          const minIdx = hist.length > 0 && hist[0]?.url === kNEW_TAB_URL ? 1 : 0
          const canGoBack = hist.length > 1 && idx > minIdx
          const canGoForward = hist.length > 1 && idx < hist.length - 1
          return { ...t, canGoBack, canGoForward }
        })
        const maxId = Math.max(0, ...withRefs.map((t: any) => t.id))
        this.nextId = maxId + 1

        const restored = Number(activeIdStr)
        this.activeTabId = this.tabs.some((t: any) => t.id === restored) ? restored : (this.tabs[0]?.id ?? 1)
      })
    } catch (e) {
      console.error('loadTabs failed', e)
      runInAction(() => {
        this.tabs = []
        this.activeTabId = 1
      })
    }
  }
}

const tabStore = new TabStore()
export default tabStore
