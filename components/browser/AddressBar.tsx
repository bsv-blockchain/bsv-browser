import React, {
  forwardRef,
  useCallback,
  useDeferredValue,
  useEffect,
  useImperativeHandle,
  useRef,
  useState
} from 'react'
import { pinToast } from '@/utils/undoToasts'
import { Keyboard, Linking, Platform, Share, StyleSheet, TextInput, View } from 'react-native'
import { useSafeAreaInsets } from 'react-native-safe-area-context'
import Animated, {
  useSharedValue,
  useAnimatedStyle,
  withTiming,
  runOnJS,
  Easing,
  SharedValue,
  useReducedMotion
} from 'react-native-reanimated'
import Fuse from 'fuse.js'
import { Ionicons } from '@expo/vector-icons'
import { observer } from 'mobx-react-lite'
import { useFocusEffect, router } from 'expo-router'

import { haptics } from '@bsv/expo-wallet-toolbox/core/hooks/useHaptics'
import { useTheme } from '@bsv/expo-wallet-toolbox/core/theme/ThemeContext'
import { useLocalStorage } from '@bsv/expo-wallet-toolbox/core/context/LocalStorageProvider'
import { useSheet } from '@/context/SheetContext'
import type { SheetRoute } from '@/context/SheetContext'
import type { Bookmark, HistoryEntry, Tab } from '@/shared/types/browser'
import {
  kNEW_TAB_URL,
  isDefaultHomepage,
  SEARCH_ENGINES,
  DEFAULT_SEARCH_ENGINE_ID,
  safeBottomInset,
  TOOLBAR_HEIGHT,
  chromeInsets
} from '@/shared/constants'
import { hostOf, isValidUrl } from '@/utils/generalHelpers'
import { escapeForJsSingleQuote } from '@/utils/webview/errorPages'
import tabStore from '@/stores/TabStore'
import bookmarkStore from '@/stores/BookmarkStore'
import uiStore from '@/stores/uiStore'
import onboardingStore from '@/stores/onboardingStore'
import readerStore from '@/stores/readerStore'
import { isTranslated, originalUrl, translatedUrl } from '@/utils/translate'
import { LANGUAGE_NAMES } from '@/shared/languages'
import { showActionMenu } from '@/components/browser/ActionMenu'
import { WALLET_TAB_PATHS, lastWalletTabPath } from '@/components/wallet/walletTabs'
import { ScanCode } from '@/components/browser/ScanCode'
import loadCoverStore from '@/stores/loadCoverStore'
import { closeKeyboardUnlessPageEditing } from '@/utils/webview/pageEditing'
import { LaunchReveal } from '@/components/LaunchReveal'
import {
  addToHomeScreen,
  canAddToHomeScreen,
  canPrint,
  canSetDefaultBrowser,
  isDefaultBrowser,
  printPage,
  requestDefaultBrowser
} from '@/modules/browser-actions'
import { useWallet } from '@bsv/expo-wallet-toolbox/core/context/WalletContext'
import { profileLabel } from '@bsv/expo-wallet-toolbox/core/profiles/profileLabel'
import { closeTabWithUndo } from '@/components/browser/TabsOverview'
import { closeAllTabsWithUndo } from '@/components/browser/tabs/tabActions'
import { useTranslation } from 'react-i18next'

import { AddressBarRow } from '@/components/browser/AddressBarRow'
import { MenuSheet } from '@/components/browser/MenuSheet'
import { useBrowserMode } from '@/context/BrowserModeContext'
import { bugReportUrl } from '@/utils/bugReport'
import * as Clipboard from 'expo-clipboard'
import { HistoryPopover } from '@/components/browser/HistoryPopover'
import { SuggestionsDropdown, type PaletteItem } from '@/components/browser/SuggestionsDropdown'
import { BrowserToolbar } from '@/components/browser/BrowserToolbar'
import { CompactBar } from '@/components/browser/CompactBar'
import { usePaletteContent } from '@/components/browser/usePaletteContent'
import quicklinksStore from '@/stores/quicklinksStore'
import browserPrefsStore from '@/stores/browserPrefsStore'
import { fetchSuggestions, wantsSuggestions } from '@/utils/searchSuggest'
import { httpsFor, noteUpgrade } from '@/utils/httpsUpgrade'
import dangerousSitesStore from '@/stores/dangerousSitesStore'
import { hasNativePageTools, presentNativeFind } from '@/modules/key-commands'
import loadErrorStore from '@/stores/loadErrorStore'
import textSizeStore from '@/stores/textSizeStore'
import { applyTextSize } from '@/utils/webview/applyTextSize'
import { showToast } from '@bsv/expo-wallet-toolbox/ui/components/ui/Toast'
import { FindInPageBar } from '@/components/browser/FindInPageBar'
import { SiteInfoPopover, type SiteInfoAnchor } from '@/components/browser/SiteInfoPopover'
import LoadProgressBar from '@/components/browser/LoadProgressBar'

import { useAddressBarAnimation } from '@/hooks/useAddressBarAnimation'
import { Gesture, GestureDetector } from 'react-native-gesture-handler'

/* -------------------------------------------------------------------------- */
/*                       ISOLATED BOOKMARK-AWARE MENU                         */
/* -------------------------------------------------------------------------- */

/* -------------------------------------------------------------------------- */
/*                              ADDRESS BAR (smart)                           */
/* -------------------------------------------------------------------------- */

export interface AddressBarHandle {
  /** Plain auto-focus of the URL input (new-tab autofocus path). */
  focusInput: () => void
  /**
   * The new-tab homepage focus dance: mark editing, focus, then select the full
   * homepage URL so the user can type over it immediately.
   */
  beginEditing: (selectUrl: string) => void
  /**
   * Forward a FIND_IN_PAGE_RESULT from the WebView message bridge (which stays
   * in the Browser shell) into the find-in-page state that lives here.
   */
  onFindInPageResult: (current: number, total: number, capped: boolean) => void
  /** Open Find in page (⌘F on an iPad keyboard). */
  openFindInPage: () => void
  /**
   * Android Back: close whatever this component has open (menu, page history,
   * address-bar results, find in page). Returns true if it closed something.
   */
  handleBack: () => boolean
}

export interface AddressBarProps {
  // Page-load progress shared value (webview load events set it in Browser).
  loadProgress: SharedValue<number>
  isFullscreen: boolean
  updateActiveTab: (patch: Partial<Tab>) => void
  showLoadCover: (url: string, navigate?: boolean) => void
  // Ref to the tab id that can be "cancelled" (closed) from the in-bar X.
  cancelableNewTabId: React.MutableRefObject<number | null>
  // Shared set of tabs whose last load was user-cancelled. Owned by the shell so
  // its handleNavStateChange (the WebView event source) can clear entries when a
  // new load starts; the cancel/reload handlers here write/read it.
  cancelledLoadTabIds: React.MutableRefObject<Set<number>>
  // captureActiveThumbnail + setShowTabsView, run from the menu "Tabs" action.
  onShowTabs: () => void
  // handleNewTab from the shell (sets focusAddressBarOnNewTab + opens a new tab).
  onNewTab: () => void
  onNewPrivateTab: () => void
  onConnections: () => void
  // Push a sheet route (e.g. 'browser-menu', 'settings').
  onOpenSheet: (route: SheetRoute) => void
  history: HistoryEntry[]
  addBookmark: (title: string, url: string) => void
}

export const AddressBar = observer(
  forwardRef<AddressBarHandle, AddressBarProps>(function AddressBar(
    {
      loadProgress,
      isFullscreen,
      updateActiveTab,
      showLoadCover,
      cancelableNewTabId,
      cancelledLoadTabIds,
      onShowTabs,
      onNewTab,
      onNewPrivateTab,
      onConnections,
      onOpenSheet,
      history,
      addBookmark
    }: AddressBarProps,
    ref
  ) {
    /* --------------------------- theme / basic hooks -------------------------- */
    const { colors } = useTheme()
    const { isWeb2Mode } = useBrowserMode()
    const insets = useSafeAreaInsets()
    const { t, i18n } = useTranslation()
    const { profiles, activeProfile } = useWallet()
    // Preferences → Scan QR code
    const [scanning, setScanning] = useState(false)
    const reducedMotion = useReducedMotion()
    const { getItem } = useLocalStorage()
    const sheet = useSheet()

    // Read the active tab as an observer — this is where the high-frequency
    // activeTab reads (isLoading, canGoBack/Forward, url) now live, so a page
    // load's loading-state churn re-renders only this AddressBar subtree, not
    // the 2000-line Browser shell.
    const activeTab = tabStore.activeTab

    const bottomInset = safeBottomInset(insets.bottom)

    /* -------------------------- ui / animation state -------------------------- */
    const addressEditing = useRef(false)
    const [addressText, setAddressText] = useState(kNEW_TAB_URL)
    const addressTextRef = useRef(addressText)
    addressTextRef.current = addressText
    const [addressSuggestions, setAddressSuggestions] = useState<PaletteItem[]>([])
    // sections opened with "Show all" (reset as you type); whether a link is on the clipboard
    const [expandedSections, setExpandedSections] = useState<Set<string>>(new Set())
    const [clipboardHasUrl, setClipboardHasUrl] = useState(false)
    // dragging the results hides the keyboard (blurring the input) without closing them
    const keepPaletteOnBlur = useRef(false)
    const selectUrlRef = useRef<(url: string) => void>(() => {})

    const addressInputRef = useRef<TextInput>(null)

    const searchEngineTemplate = useRef(SEARCH_ENGINES.find(e => e.id === DEFAULT_SEARCH_ENGINE_ID)!.urlTemplate)

    useEffect(() => {
      const load = async () => {
        try {
          const storedEngine = await getItem('searchEngineId')
          if (storedEngine) {
            const engine = SEARCH_ENGINES.find(e => e.id === storedEngine)
            if (engine) searchEngineTemplate.current = engine.urlTemplate
          }
        } catch {}
      }
      load()
    }, [getItem])

    // Re-read search engine preference when the settings sheet or the tour closes
    const tourOpen = onboardingStore.visible
    useEffect(() => {
      if (sheet.isOpen || tourOpen) return
      ;(async () => {
        try {
          const storedEngine = await getItem('searchEngineId')
          if (storedEngine) {
            const engine = SEARCH_ENGINES.find(e => e.id === storedEngine)
            if (engine) searchEngineTemplate.current = engine.urlTemplate
          }
        } catch {}
      })()
    }, [sheet.isOpen, tourOpen, getItem])

    // Where the bar really sits (window y of its top edge) while editing, so the
    // results end exactly on it. Worked out from constants instead, keyboard and
    // inset sizes differ per phone (Android) and per keyboard (iPad, with its
    // shortcut row, in landscape) and left a strip of the page showing.
    const chromeWrapperRef = useRef<View>(null)
    const [barTopY, setBarTopY] = useState(0)
    const measureBar = useCallback(() => {
      chromeWrapperRef.current?.measureInWindow((_x, y) => {
        if (Number.isFinite(y) && y > 0) setBarTopY(y)
      })
    }, [])
    const editingForMeasure = uiStore.addressFocused
    useEffect(() => {
      if (!editingForMeasure) return
      const timers: ReturnType<typeof setTimeout>[] = []
      // measure once the bar's keyboard spring has settled
      const settle = () => {
        timers.push(setTimeout(measureBar, 120), setTimeout(measureBar, 450))
      }
      settle()
      const show = Keyboard.addListener('keyboardDidShow', settle)
      const hide = Keyboard.addListener('keyboardDidHide', settle)
      return () => {
        timers.forEach(clearTimeout)
        show.remove()
        hide.remove()
      }
    }, [editingForMeasure, measureBar])

    // Position (top/bottom, from Settings) and keyboard tracking. The bar is
    // fixed in place: the hook's drag and swipe-away gestures are no longer attached.
    const { keyboardVisible, animatedAddressBarStyle, addressBarIsAtTop } = useAddressBarAnimation(
      insets,
      uiStore.addressFocused,
      addressEditing,
      addressInputRef,
      uiStore.setAddressFocused,
      setAddressSuggestions,
      undefined,
      undefined,
      undefined,
      keepPaletteOnBlur
    )

    // Swipe the address bar (Safari / Brave): left or right switches to the next or
    // previous tab, up opens the tab grid. Off while typing; a tap still focuses it.
    const switchTab = useCallback((direction: 1 | -1) => {
      const tabs = tabStore.tabs
      const i = tabs.findIndex(t => t.id === tabStore.activeTabId)
      const next = tabs[i + direction]
      if (!next) return
      haptics.tap()
      tabStore.setActiveTab(next.id)
    }, [])
    const openTabsFromSwipe = useCallback(() => {
      haptics.tap()
      onShowTabs()
    }, [onShowTabs])
    const barSwipe = Gesture.Pan()
      .enabled(!uiStore.addressFocused)
      .activeOffsetX([-24, 24])
      .activeOffsetY([-24, 1000])
      .onEnd(e => {
        if (Math.abs(e.translationX) > 60 && Math.abs(e.translationX) > Math.abs(e.translationY)) {
          runOnJS(switchTab)(e.translationX < 0 ? 1 : -1)
        } else if (e.translationY < -50) {
          runOnJS(openTabsFromSwipe)()
        }
      })

    // The ••• menu is a bottom sheet now (MenuSheet), which animates itself.
    const [menuPopoverOpen, setMenuOpenState] = useState(false)
    const setMenuPopoverOpen = useCallback((open: boolean) => setMenuOpenState(open), [])

    // HistoryPopover visibility — driven by a shared value so open/close runs
    // entirely on the UI thread (same pattern as MenuPopover above). React state
    // (historyPopoverDirection) controls mount + which side ('back' | 'forward'
    // | null); the close-side unmount only fires AFTER the close animation
    // completes via runOnJS in the withTiming callback.
    const [historyPopoverDirection, _setHistoryPopoverDirectionMounted] = useState<'back' | 'forward' | null>(null)
    const historyPopoverProgress = useSharedValue(0)
    const setHistoryPopoverDirection = useCallback(
      (next: 'back' | 'forward' | null) => {
        if (next !== null) {
          // Snap progress to 1 INSTANTLY on open — no fade-in. Same rationale as
          // `setMenuPopoverOpen` above: the popover card is a LiquidGlassView
          // (UIVisualEffectView on iOS), and a 0 -> 1 fade-in on first mount
          // leaves the native effect stuck transparent. Opening with opacity
          // already at 1 avoids the bug. Close still animates 1 -> 0 so the
          // popover can fade out before unmounting.
          _setHistoryPopoverDirectionMounted(next)
          historyPopoverProgress.value = 1
        } else {
          historyPopoverProgress.value = withTiming(0, { duration: 160, easing: Easing.in(Easing.cubic) }, finished => {
            if (finished) {
              runOnJS(_setHistoryPopoverDirectionMounted)(null)
            }
          })
        }
      },
      [historyPopoverProgress]
    )
    const historyPopoverOpen = historyPopoverDirection !== null
    // Binary visibility (NOT a fractional fade) — same rationale as
    // `animatedMenuVisibilityStyle` above. The popover card is a LiquidGlassView
    // / UIVisualEffectView, and fractional ancestor opacity sticks the effect
    // view transparent on iOS. Snap at the midpoint of the timing animation;
    // the perceptual movement comes from the wrapper's translateY in
    // `animatedMenuPopoverStyle` (composed with this style). Keep transforms
    // out of this style so the merge doesn't clobber translateY.
    const animatedHistoryVisibilityStyle = useAnimatedStyle(() => ({
      opacity: historyPopoverProgress.value >= 0.5 ? 1 : 0
    }))
    const desktopModeCooldown = useRef(false)

    /* ------------------------------ find in page ----------------------------- */
    const [findInPageVisible, setFindInPageVisible] = useState(false)
    // iOS: Safari's own find bar, which needs no script in the page (so it works with Apple Pay
    // on, when injected script is refused). Elsewhere, and in older builds, the app's find bar.
    const openFind = useCallback(() => {
      const tab = tabStore.activeTab
      const web = tab?.webviewRef?.current
      if (Platform.OS === 'ios' && hasNativePageTools && web) {
        void presentNativeFind(web, tab?.url ?? '').then(ok => {
          if (!ok) setFindInPageVisible(true)
        })
        return
      }
      setFindInPageVisible(true)
    }, [])
    const [siteInfoAnchor, setSiteInfoAnchor] = useState<SiteInfoAnchor | null>(null)
    const [findInPageQuery, setFindInPageQuery] = useState('')
    const [findInPageCurrent, setFindInPageCurrent] = useState(0)
    const [findInPageTotal, setFindInPageTotal] = useState(0)
    const [findInPageCapped, setFindInPageCapped] = useState(false)

    // glassRevision — monotonically incremented on every collapse and every
    // expand. Used as `key` on the AddressBar subtree and on the collapsed
    // dot's GlassPill so React fully unmounts and re-mounts the underlying
    // LiquidGlassView (UIVisualEffectView on iOS) on each cycle.
    //
    // Why: @callstack/liquid-glass wraps Apple's UIVisualEffectView, which has
    // a well-known rendering bug — once its parent goes through a fractional
    // opacity transition (or ANY interruption while alpha < 1), the effect can
    // snap to fully transparent and STICK there even after parent opacity
    // returns to 1. Re-mounting the native view tears down the effect view and
    // re-creates it, restoring the blur. The user empirically confirmed this:
    // opening the menu popover (which conditionally re-renders the kebab pill)
    // unsticks it. We do the same thing automatically on collapse <-> expand.
    const [glassRevision, setGlassRevision] = useState(0)
    const bumpGlassRevision = useCallback(() => {
      setGlassRevision(r => r + 1)
    }, [])

    // When the Browser screen regains focus after returning from a pushed route
    // (transactions, payments, wallet-config, …): close any lingering menu
    // popover and remount the chrome LiquidGlass pills via glassRevision. The
    // native-stack route transition detaches/reattaches the screen's views,
    // which can leave a UIVisualEffectView (address-bar / back-button pills)
    // stuck transparent with nothing to cure it — a fresh key tears it down and
    // recreates it. Skipped on the first focus (initial mount) to avoid a
    // startup remount. (Closing the sheet on focus lives in the Browser shell.)
    const hasFocusedOnceRef = useRef(false)
    useFocusEffect(
      useCallback(() => {
        setMenuPopoverOpen(false)
        if (hasFocusedOnceRef.current) bumpGlassRevision()
        hasFocusedOnceRef.current = true
      }, [setMenuPopoverOpen, bumpGlassRevision])
    )

    /* -------------------------------------------------------------------------- */
    /*                              ADDRESS HANDLING                              */
    /* -------------------------------------------------------------------------- */

    // typed or pasted text → a quicklink, a search or a site, then go there
    const goToText = useCallback(
      (text: string) => {
        let entry = text.trim()
        const hasProtocol = /^[a-z]+:\/\//i.test(entry)
        const isIpAddress = /^\d{1,3}(\.\d{1,3}){3}(:\d+)?(\/.*)?$/i.test(entry)
        const isProbablyUrl =
          hasProtocol || /^(www\.|([A-Za-z0-9\-]+\.)+[A-Za-z]{2,})(\/|$)/i.test(entry) || isIpAddress

        const quicklink = quicklinksStore.match(entry)
        if (entry === '') {
          entry = kNEW_TAB_URL
        } else if (quicklink && !hasProtocol) {
          // "g bsv" → the keyword's site, with the rest as the query
          entry = quicklinksStore.urlFor(quicklink.link, quicklink.query)
        } else if (!isProbablyUrl) {
          entry = searchEngineTemplate.current.replace('%s', encodeURIComponent(entry))
        } else if (!hasProtocol) {
          entry = isIpAddress ? 'http://' + entry : 'https://' + entry
        }

        if (!isValidUrl(entry)) entry = kNEW_TAB_URL
        // HTTPS by default (Android doesn't ask the page before a typed load, so upgrade here too)
        const upgraded = browserPrefsStore.prefs.httpsUpgrade !== false ? httpsFor(entry) : null
        if (upgraded && tabStore.activeTabId != null) {
          noteUpgrade(tabStore.activeTabId, entry, upgraded)
          entry = upgraded
        }

        // Going somewhere ends the typing: close the keyboard here, as picking a suggestion does.
        // Android doesn't always close it on the input's own blur once the page starts loading.
        keepPaletteOnBlur.current = false
        addressInputRef.current?.blur()
        Keyboard.dismiss()
        uiStore.setAddressFocused(false)
        setAddressSuggestions([])

        // a site on the phishing list: the warning, without loading it
        const activeId = tabStore.activeTabId
        if (/^https?:/i.test(entry) && dangerousSitesStore.isDangerous(hostOf(entry))) {
          updateActiveTab({ url: entry })
          loadErrorStore.set(activeId, { kind: 'dangerous', url: entry })
          addressEditing.current = false
          return
        }

        showLoadCover(entry)
        updateActiveTab({ url: entry })
        addressEditing.current = false
        cancelableNewTabId.current = null
      },
      [updateActiveTab, showLoadCover, cancelableNewTabId]
    )
    const onAddressSubmit = useCallback(() => goToText(addressText), [goToText, addressText])

    // long-press on the bar while browsing (Chrome / Safari)
    const onAddressLongPress = useCallback(() => {
      haptics.tap()
      const url = tabStore.activeTab?.url
      const onPage = !!url && url.startsWith('http') && !isDefaultHomepage(url)
      showActionMenu({
        title: onPage ? url : t('a11y_address_bar'),
        actions: [
          ...(onPage
            ? [
                {
                  key: 'copy',
                  label: t('action_copy_link'),
                  icon: 'copy-outline' as const,
                  onPress: () => {
                    Clipboard.setStringAsync(url)
                      .then(() => showToast(t('copied'), { type: 'success' }))
                      .catch(() => {})
                  }
                }
              ]
            : []),
          {
            key: 'paste',
            label: t('action_paste_and_go'),
            icon: 'clipboard-outline',
            onPress: () => {
              // the clipboard (and iOS's paste notice) is only read on this tap
              Clipboard.getStringAsync()
                .then(text => {
                  if (text.trim()) goToText(text)
                })
                .catch(() => {})
            }
          }
        ]
      })
    }, [goToText, t])

    /* -------------------------------------------------------------------------- */
    /*                          ADDRESS BAR AUTOCOMPLETE                          */
    /* -------------------------------------------------------------------------- */

    // Profiles, contacts, apps, recent activity and settings (desktop's ⌘K content sections).
    const paletteContent = usePaletteContent({
      open: uiStore.addressFocused,
      isPrivate: !!activeTab?.isPrivate,
      selectUrl: (url: string) => selectUrlRef.current(url)
    })

    const fuseRef = useRef(
      new Fuse<HistoryEntry | Bookmark>([], {
        keys: ['title', 'url'],
        threshold: 0.4
      })
    )
    useEffect(() => {
      fuseRef.current.setCollection([...history, ...bookmarkStore.bookmarks])
    }, [history])

    // Keep input updates synchronous (so typing feels instant) but compute Fuse
    // results from a deferred value. React 19 schedules the suggestion update at
    // a lower priority, so a long Fuse pass on a big history list can never block
    // the TextInput keystroke render.
    const deferredAddressText = useDeferredValue(addressText)

    // The search engine's own suggestions (Settings → Search suggestions; never in a private tab).
    // Fetched a moment after typing pauses; a newer keystroke cancels the older request.
    const [engineSuggestions, setEngineSuggestions] = useState<{ query: string; list: string[] }>({
      query: '',
      list: []
    })
    const suggestionsOn = browserPrefsStore.prefs.searchSuggestions !== false
    const activeIsPrivate = !!tabStore.activeTab?.isPrivate
    useEffect(() => {
      const query = deferredAddressText.trim()
      const engineId = SEARCH_ENGINES.find(e => e.urlTemplate === searchEngineTemplate.current)?.id
      if (
        !suggestionsOn ||
        activeIsPrivate ||
        !wantsSuggestions(query) ||
        query === tabStore.activeTab?.url ||
        quicklinksStore.match(query)
      ) {
        setEngineSuggestions(prev => (prev.list.length ? { query: '', list: [] } : prev))
        return
      }
      const controller = new AbortController()
      const timer = setTimeout(() => {
        fetchSuggestions(engineId, query, controller.signal).then(list => {
          if (!controller.signal.aborted) setEngineSuggestions({ query, list })
        })
      }, 120)
      return () => {
        clearTimeout(timer)
        controller.abort()
      }
    }, [deferredAddressText, suggestionsOn, activeIsPrivate])

    useEffect(() => {
      const txt = deferredAddressText.trim()
      const CAP = 4
      // focusing on a page prefills its address: until something is typed, show the before-you-type list
      if (txt.length === 0 || txt === tabStore.activeTab?.url) {
        // before you type: a copied link, favourites, recent sites
        const items: PaletteItem[] = []
        if (clipboardHasUrl) {
          items.push({
            kind: 'action',
            key: 'clipboard',
            label: t('palette_visit_copied'),
            icon: 'clipboard-outline',
            run: () => {
              // reading the clipboard (and iOS's paste notice) only happens on this tap
              Clipboard.getUrlAsync()
                .then(url => url && selectUrlRef.current(url))
                .catch(() => {})
            }
          })
        }
        const favourites = bookmarkStore.pinned.slice(0, 8)
        if (favourites.length) {
          items.push({ kind: 'header', key: 'h-fav', label: t('favourites') })
          for (const b of favourites)
            items.push({ kind: 'page', key: `f-${b.url}`, title: b.title, url: b.url, bookmarked: true })
        }
        const recent = history
          .filter((h, i, all) => h.url.startsWith('http') && all.findIndex(o => o.url === h.url) === i)
          .slice(0, 5)
        if (recent.length) {
          items.push({ kind: 'header', key: 'h-recent', label: t('palette_recent') })
          for (const h of recent) items.push({ kind: 'page', key: `r-${h.url}`, title: h.title, url: h.url })
        }
        setAddressSuggestions(items)
        return
      }
      const lower = txt.toLowerCase()
      const items: PaletteItem[] = []

      // 1. A quicklink: "g bsv" → search Google for "bsv"
      const quicklink = quicklinksStore.match(txt)
      if (quicklink) {
        items.push({
          kind: 'quicklink',
          key: 'quicklink',
          label: t('quicklink_search', { site: quicklink.link.label, query: quicklink.query }),
          url: quicklinksStore.urlFor(quicklink.link, quicklink.query)
        })
      }

      // 1b. Always offer the plain web search, so the palette is never empty
      const looksLikeUrl = /^[a-z]+:\/\//i.test(txt) || /^(www\.|([A-Za-z0-9-]+\.)+[A-Za-z]{2,})(\/|$)/i.test(txt)
      // An address: the address itself, first, so the list is never empty while one is typed
      if (looksLikeUrl && !quicklink) {
        const url = /^[a-z]+:\/\//i.test(txt) ? txt : `https://${txt}`
        items.push({ kind: 'page', key: 'go-typed', title: txt, url })
      }
      if (!quicklink && !looksLikeUrl) {
        const engine = SEARCH_ENGINES.find(e => e.urlTemplate === searchEngineTemplate.current)
        items.push({
          kind: 'quicklink',
          key: 'search-web',
          label: t('search_web_for', { engine: engine?.label ?? '', query: txt }),
          url: searchEngineTemplate.current.replace('%s', encodeURIComponent(txt))
        })
        // the engine's suggestions for what's typed (only while they still match it)
        const asked = engineSuggestions.query.toLowerCase()
        const typedNow = txt.toLowerCase()
        if (asked && (typedNow.startsWith(asked) || asked.startsWith(typedNow))) {
          for (const suggestion of engineSuggestions.list)
            items.push({
              kind: 'quicklink',
              key: `s-${suggestion}`,
              label: suggestion,
              url: searchEngineTemplate.current.replace('%s', encodeURIComponent(suggestion))
            })
        }
      }

      // 2. Actions whose name (or keywords) match what's typed
      if (txt.length >= 2 && !quicklink) {
        const actions = paletteActionsRef
          .current()
          .filter(a => a.label.toLowerCase().includes(lower) || a.words.some(w => w.startsWith(lower)))
        if (actions.length) {
          items.push({ kind: 'header', key: 'h-actions', label: t('palette_actions') })
          for (const a of actions.slice(0, 3))
            items.push({ kind: 'action', key: `a-${a.key}`, label: a.label, icon: a.icon, run: a.run })
        }
      }

      // 3. Open tabs: switch instead of opening the same page twice
      const tabs = tabStore.tabs.filter(
        tab =>
          tab.id !== tabStore.activeTabId &&
          tab.url !== kNEW_TAB_URL &&
          ((tab.title || '').toLowerCase().includes(lower) || tab.url.toLowerCase().includes(lower))
      )
      if (tabs.length && !quicklink) {
        items.push({ kind: 'header', key: 'h-tabs', label: t('palette_open_tabs') })
        const showAllTabs = expandedSections.has('tabs') || tabs.length <= CAP
        for (const tab of showAllTabs ? tabs : tabs.slice(0, CAP))
          items.push({
            kind: 'tab',
            key: `t-${tab.id}`,
            title: tab.title,
            url: tab.url,
            tabId: tab.id,
            isPrivate: tab.isPrivate
          })
        if (!showAllTabs)
          items.push({
            kind: 'more',
            key: 'more-tabs',
            label: t('palette_show_all', { count: tabs.length }),
            section: 'tabs'
          })
      }

      // 4. Bookmarks and history
      if (!quicklink) {
        const pages = fuseRef.current
          .search(txt)
          .slice(0, 40)
          .map(r => r.item)
          .filter((item, index, self) => index === self.findIndex(o => o.url === item.url))
          .slice(0, 20)
        if (pages.length) {
          items.push({ kind: 'header', key: 'h-pages', label: t('palette_pages') })
          const showAllPages = expandedSections.has('pages') || pages.length <= CAP
          for (const page of showAllPages ? pages : pages.slice(0, CAP))
            items.push({
              kind: 'page',
              key: `p-${page.url}`,
              title: page.title,
              url: page.url,
              bookmarked: 'added' in page
            })
          if (!showAllPages)
            items.push({
              kind: 'more',
              key: 'more-pages',
              label: t('palette_show_all', { count: pages.length }),
              section: 'pages'
            })
        }
      }

      // 5. Profiles, contacts, apps, recent activity and settings
      if (!quicklink) items.push(...paletteContent.build(txt, expandedSections))
      setAddressSuggestions(items)
      // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [deferredAddressText, t, expandedSections, clipboardHasUrl, history, paletteContent.version, engineSuggestions])

    const onChangeAddressText = useCallback((txt: string) => {
      setAddressText(txt)
      setExpandedSections(prev => (prev.size ? new Set() : prev))
    }, [])

    // Sync address text with tab url (only when the user isn't actively editing).
    // Browser writes tab.url through tabStore on every navigation (address submit,
    // suggestion tap, sheet navigation, nav-state change, manifest redirect); as
    // an observer this picks that up and reflects it in the input.
    // Depend on the url VALUE, not just the Tab object: tabStore mutates tab.url
    // IN PLACE (Object.assign / direct write), so the object identity is stable
    // across an in-tab navigation. AddressBar is an observer that reads
    // activeTab.url, so this primitive dep re-runs the effect on every committed
    // navigation (link tap, redirect, SPA route, manifest start-url, sheet nav)
    // as well as on tab switch — keeping the input in sync. The object stays in
    // deps too so switching to a same-url tab still re-syncs.
    useEffect(() => {
      if (activeTab && !addressEditing.current) {
        setAddressText(activeTab.url)
      }
    }, [activeTab, activeTab?.url])

    /* -------------------------------------------------------------------------- */
    /*                               TAB NAVIGATION                              */
    /* -------------------------------------------------------------------------- */
    const navBack = useCallback(() => {
      const currentTab = tabStore.activeTab
      if (currentTab?.canGoBack) tabStore.goBack(currentTab.id)
    }, [])

    const navBackLongPress = useCallback(() => {
      const currentTab = tabStore.activeTab
      if (!currentTab) return
      const { entries, currentIndex } = tabStore.getNavigationHistory(currentTab.id)
      // Only open if there's at least one back entry that isn't the new-tab sentinel
      const hasBack = entries.some((e, i) => i < currentIndex && e.url !== 'about:blank' && !e.url.includes('new-tab'))
      if (hasBack) setHistoryPopoverDirection('back')
    }, [setHistoryPopoverDirection])

    const navForward = useCallback(() => {
      const currentTab = tabStore.activeTab
      if (currentTab?.canGoForward) tabStore.goForward(currentTab.id)
    }, [])

    const navForwardLongPress = useCallback(() => {
      const currentTab = tabStore.activeTab
      if (!currentTab) return
      const { entries, currentIndex } = tabStore.getNavigationHistory(currentTab.id)
      const hasForward = entries.some(
        (e, i) => i > currentIndex && e.url !== 'about:blank' && !e.url.includes('new-tab')
      )
      if (hasForward) setHistoryPopoverDirection('forward')
    }, [setHistoryPopoverDirection])

    const onSelectHistoryEntry = useCallback(
      (index: number) => {
        const currentTab = tabStore.activeTab
        if (currentTab) tabStore.navigateToHistoryIndex(currentTab.id, index)
        setHistoryPopoverDirection(null)
      },
      [setHistoryPopoverDirection]
    )

    /**
     * Cancel the active tab's in-flight load. stopLoading() alone is not enough:
     * WebKit reports the stopped provisional navigation as NSURLErrorCancelled
     * (-999), which react-native-webview swallows (no onError, no onLoadEnd), so
     * the tab's isLoading flag — and the navigation splash's spinner — would
     * otherwise stay stuck until something else navigates. Clear both ourselves.
     */
    const cancelActiveLoad = useCallback(() => {
      const currentTab = tabStore.activeTab
      if (!currentTab?.isLoading) return
      const webviewRef = currentTab.webviewRef?.current
      try {
        webviewRef?.stopLoading()
      } catch {
        // WebView may be mid-teardown; cancelling is best-effort.
      }
      tabStore.updateTab(currentTab.id, { isLoading: false })
      tabStore.clearSwitchLoading()
      loadCoverStore.hide()
      loadProgress.value = 0
      if (currentTab.url !== kNEW_TAB_URL && currentTab.url.startsWith('http')) {
        cancelledLoadTabIds.current.add(currentTab.id)
      }
    }, [loadProgress])

    const navReloadOrStop = useCallback(() => {
      const currentTab = tabStore.activeTab
      if (!currentTab) return
      if (currentTab.isLoading) {
        cancelActiveLoad()
      } else if (cancelledLoadTabIds.current.has(currentTab.id)) {
        // Retry the cancelled target rather than reloading the stale document.
        cancelledLoadTabIds.current.delete(currentTab.id)
        showLoadCover(currentTab.url, true)
      } else {
        currentTab.webviewRef?.current?.reload()
      }
    }, [cancelActiveLoad, showLoadCover])

    // Stable AddressBar handlers so the memoized AddressBarRow (LiquidGlass pill)
    // skips reconciliation on re-renders that don't change its inputs.
    // activeTab is ref-stable across in-place MobX mutations, so these stay
    // stable across the page-load nav storm.
    const onAddressFocus = useCallback(() => {
      // A USER tap on the bar while a page is loading means they want to change
      // course (typo'd URL, slow host). Cancel the in-flight request immediately
      // so the correction isn't queued behind a dying load — and so the WebView
      // isn't doing network/layout work while they type. Programmatic focuses
      // (the new-tab homepage flow) set addressEditing BEFORE calling .focus(),
      // so this guard keeps them from cancelling their own homepage load.
      if (!addressEditing.current) cancelActiveLoad()
      keepPaletteOnBlur.current = false
      // hasUrl doesn't read the clipboard, so no paste notice appears here
      Clipboard.hasUrlAsync()
        .then(setClipboardHasUrl)
        .catch(() => setClipboardHasUrl(false))
      setMenuPopoverOpen(false)
      setHistoryPopoverDirection(null)
      addressEditing.current = true
      uiStore.setAddressFocused(true)
      const onHome = activeTab?.url === kNEW_TAB_URL || isDefaultHomepage(activeTab?.url)
      if (onHome) setAddressText('')
      const textToSelect = onHome ? '' : addressText
      // Select the whole address so typing replaces it (Safari, Chrome). setSelection, since
      // setNativeProps({ selection }) does nothing in the new architecture; again a moment
      // later, because iOS puts its own caret where the finger landed after focusing.
      const selectAll = () => {
        // skip if typing already began, or the select-all would swallow that keystroke
        if (addressTextRef.current !== textToSelect) return
        addressInputRef.current?.setSelection(0, textToSelect.length)
      }
      setTimeout(selectAll, 0)
      setTimeout(selectAll, 120)
    }, [activeTab, addressText, cancelActiveLoad, setMenuPopoverOpen, setHistoryPopoverDirection])

    const onAddressBlur = useCallback(() => {
      if (keepPaletteOnBlur.current) return
      addressEditing.current = false
      uiStore.setAddressFocused(false)
      setAddressSuggestions([])
      setAddressText(activeTab?.url || kNEW_TAB_URL)
      // back to the start of a long address, so the site's name shows, not its last characters
      setTimeout(() => addressInputRef.current?.setSelection(0, 0), 0)
      // On the start page nothing else takes typing, so the keyboard goes with the focus. Android
      // can leave it up when focus leaves without a blur() (a tap on the page behind), and then
      // the start page shows with the keyboard over it and no address bar (showAddressBar hides
      // the bar while a keyboard is up that isn't the bar's). A web page keeps its keyboard: the
      // tap may have been on one of its fields.
      const onHome = !activeTab?.url || activeTab.url === kNEW_TAB_URL || isDefaultHomepage(activeTab.url)
      if (onHome) {
        setTimeout(() => {
          if (!TextInput.State.currentlyFocusedInput()) Keyboard.dismiss()
        }, 0)
      } else {
        // a web page: the keyboard goes unless the tap landed in one of its fields (Android)
        closeKeyboardUnlessPageEditing(activeTab?.webviewRef?.current)
      }
    }, [activeTab])

    const onClearAddressText = useCallback(() => setAddressText(''), [])

    const onCancelNewTabFn = useCallback(() => {
      const tabId = cancelableNewTabId.current!
      cancelableNewTabId.current = null
      Keyboard.dismiss()
      addressEditing.current = false
      uiStore.setAddressFocused(false)
      setAddressSuggestions([])
      tabStore.closeTab(tabId)
    }, [cancelableNewTabId])

    const onSuggestionSelect = useCallback(
      (url: string) => {
        keepPaletteOnBlur.current = false
        addressInputRef.current?.blur()
        Keyboard.dismiss()
        uiStore.setAddressFocused(false)
        setAddressSuggestions([])
        setAddressText(url)
        showLoadCover(url)
        updateActiveTab({ url })
        addressEditing.current = false
        cancelableNewTabId.current = null
      },
      [showLoadCover, updateActiveTab, cancelableNewTabId]
    )

    selectUrlRef.current = onSuggestionSelect

    // The cancel button: closes the results even after a drag already hid the keyboard
    const closePalette = useCallback(() => {
      keepPaletteOnBlur.current = false
      addressInputRef.current?.blur()
      Keyboard.dismiss()
      addressEditing.current = false
      uiStore.setAddressFocused(false)
      setAddressSuggestions([])
      setAddressText(tabStore.activeTab?.url || kNEW_TAB_URL)
    }, [])

    const leavePalette = useCallback(() => {
      keepPaletteOnBlur.current = false
      addressInputRef.current?.blur()
      Keyboard.dismiss()
      uiStore.setAddressFocused(false)
      setAddressSuggestions([])
      addressEditing.current = false
    }, [])

    // Switching to an open tab from a fresh new tab drops the blank tab, the
    // way switching in a palette should: no orphan blank tabs left behind.
    const onPaletteSelectTab = useCallback(
      (tabId: number) => {
        const blank = tabStore.activeTab
        const dropBlank = blank && blank.url === kNEW_TAB_URL && cancelableNewTabId.current === blank.id
        leavePalette()
        cancelableNewTabId.current = null
        tabStore.setActiveTab(tabId)
        if (dropBlank && blank) tabStore.closeTab(blank.id)
      },
      [leavePalette, cancelableNewTabId]
    )

    const onPaletteRunAction = useCallback(
      (run: () => void) => {
        leavePalette()
        haptics.tap()
        // after the keyboard starts closing, so sheets and popovers open cleanly
        setTimeout(run, 120)
      },
      [leavePalette]
    )

    const toggleDesktopMode = useCallback(() => {
      if (!activeTab || desktopModeCooldown.current) return
      desktopModeCooldown.current = true
      setMenuPopoverOpen(false)
      tabStore.toggleDesktopMode(activeTab.id)
      // The native layer sets customUserAgent but does not reload automatically,
      // so we must trigger a reload explicitly after the state update propagates.
      if (activeTab.url !== kNEW_TAB_URL) {
        setTimeout(() => {
          activeTab.webviewRef.current?.reload()
        }, 50)
      }
      setTimeout(() => {
        desktopModeCooldown.current = false
      }, 1500)
    }, [activeTab, setMenuPopoverOpen])

    /**
     * Everything the palette can do, rebuilt each render so each action sees
     * the current tab. `words` are English keywords that match in any language
     * (the translated label matches too).
     */
    type PaletteAction = {
      key: string
      label: string
      icon: React.ComponentProps<typeof Ionicons>['name']
      words: string[]
      run: () => void
    }
    const paletteActionsRef = useRef<() => PaletteAction[]>(() => [])
    paletteActionsRef.current = () => {
      const onPage = !!activeTab && activeTab.url !== kNEW_TAB_URL && isValidUrl(activeTab.url)
      const bookmarked = onPage && !!bookmarkStore.bookmarks.find(b => b.url === activeTab!.url)
      const list: PaletteAction[] = [
        { key: 'newtab', label: t('new_tab'), icon: 'add', words: ['new', 'tab', 'open'], run: onNewTab },
        {
          key: 'private',
          label: t('new_private_tab'),
          icon: 'eye-off-outline',
          words: ['private', 'incognito', 'new'],
          run: onNewPrivateTab
        },
        { key: 'tabs', label: t('tabs'), icon: 'browsers-outline', words: ['tabs', 'switch'], run: onShowTabs },
        {
          key: 'bookmarks',
          label: t('menu_bookmarks_history'),
          icon: 'book-outline',
          words: ['bookmarks', 'history', 'favourites', 'favorites'],
          run: () => onOpenSheet('browser-menu')
        },
        {
          key: 'settings',
          label: t('settings'),
          icon: 'settings-outline',
          words: ['settings', 'preferences', 'options'],
          run: () => onOpenSheet('settings')
        },
        {
          key: 'wallet',
          label: t('wallet'),
          icon: 'wallet-outline',
          words: ['wallet', 'pay', 'balance', 'money'],
          run: () => router.push(lastWalletTabPath() as never)
        }
      ]
      if (tabStore.recentlyClosed.length > 0) {
        list.push({
          key: 'reopen',
          label: t('reopen_tab'),
          icon: 'refresh-outline',
          words: ['reopen', 'closed', 'undo', 'restore'],
          run: () => tabStore.reopenClosedTab(0)
        })
      }
      if (onPage) {
        list.push(
          {
            key: 'find',
            label: t('find_in_page'),
            icon: 'search-outline',
            words: ['find', 'search', 'page'],
            run: () => openFind()
          },
          {
            key: 'bookmark',
            label: bookmarked ? t('unbookmark') : t('bookmark'),
            icon: bookmarked ? 'bookmark' : 'bookmark-outline',
            words: ['bookmark', 'save'],
            run: () =>
              bookmarked
                ? bookmarkStore.removeBookmark(activeTab!.url)
                : addBookmark(activeTab!.title || t('untitled'), activeTab!.url)
          },
          {
            key: 'pin',
            label: bookmarkStore.isPinned(activeTab!.url) ? t('action_unpin') : t('action_pin'),
            icon: 'pin-outline',
            words: ['pin', 'favourite', 'favorite', 'start'],
            run: () => {
              const now = bookmarkStore.togglePin(activeTab!.title || activeTab!.url, activeTab!.url)
              pinToast(now, () => bookmarkStore.togglePin(activeTab!.title || activeTab!.url, activeTab!.url))
            }
          },
          { key: 'share', label: t('share'), icon: 'share-outline', words: ['share', 'send'], run: shareCurrent },
          {
            key: 'desktop',
            label: t('a11y_desktop_site'),
            icon: 'desktop-outline',
            words: ['desktop', 'site', 'mobile'],
            run: toggleDesktopMode
          },
          {
            key: 'reload',
            label: t('a11y_reload'),
            icon: 'refresh',
            words: ['reload', 'refresh'],
            run: () => activeTab!.webviewRef.current?.reload()
          }
        )
      }
      return list
    }

    const shareCurrent = useCallback(async () => {
      const currentTab = tabStore.activeTab
      if (!currentTab) return
      try {
        await Share.share({ message: currentTab.url })
      } catch {}
    }, [])

    /* -------------------------------------------------------------------------- */
    /*                              FIND IN PAGE                                  */
    /* -------------------------------------------------------------------------- */

    /**
     * Find-in-page uses the CSS Custom Highlight API when available (iOS 17.2+,
     * Android WebView 105+). This paints highlights at the rendering layer
     * without modifying the DOM — zero layout shifts, zero style conflicts.
     *
     * The state stored on window:
     *   __bsvFindRanges : Range[]   – every match range
     *   __bsvFindIdx    : number    – index of the active match
     */

    /** Clear all find highlights (CSS Highlight API). */
    const CLEAR_FIND_JS = `
    if(typeof CSS!=='undefined'&&CSS.highlights){
      CSS.highlights.delete('__bsv_find');
      CSS.highlights.delete('__bsv_find_active');
    }
    window.__bsvFindRanges=null;
    window.__bsvFindIdx=0;
    if(window.__bsvFindSheet){
      var idx=document.adoptedStyleSheets.indexOf(window.__bsvFindSheet);
      if(idx>=0){var a=Array.from(document.adoptedStyleSheets);a.splice(idx,1);document.adoptedStyleSheets=a;}
      window.__bsvFindSheet=null;
    }`

    const findInPageScript = useCallback(
      (query: string) => {
        if (!activeTab?.webviewRef?.current) return
        if (!query) {
          activeTab.webviewRef.current.injectJavaScript(`(function(){
          ${CLEAR_FIND_JS}
          window.ReactNativeWebView&&window.ReactNativeWebView.postMessage(JSON.stringify({
            type:'FIND_IN_PAGE_RESULT',current:0,total:0
          }));
        })();true;`)
          return
        }
        const escaped = escapeForJsSingleQuote(query)
        activeTab.webviewRef.current.injectJavaScript(`(function(){
        try{
          ${CLEAR_FIND_JS}

          // Check for CSS Custom Highlight API support
          var hasHighlightAPI=typeof CSS!=='undefined'&&typeof CSS.highlights!=='undefined'&&typeof Highlight!=='undefined';
          if(!hasHighlightAPI){
            window.ReactNativeWebView&&window.ReactNativeWebView.postMessage(JSON.stringify({
              type:'FIND_IN_PAGE_RESULT',current:0,total:0,error:'no_highlight_api'
            }));
            return;
          }

          // Inject styles via adoptedStyleSheets (bypasses CSP)
          if(!window.__bsvFindSheet){
            var sheet=new CSSStyleSheet();
            sheet.replaceSync('::highlight(__bsv_find){background-color:rgba(255,210,0,0.4);}::highlight(__bsv_find_active){background-color:rgba(255,150,0,0.6);}');
            window.__bsvFindSheet=sheet;
            document.adoptedStyleSheets=[].concat(Array.from(document.adoptedStyleSheets),[sheet]);
          }

          var MAX_MATCHES=1000;
          var query='${escaped}'.toLowerCase();
          if(!query){
            window.ReactNativeWebView&&window.ReactNativeWebView.postMessage(JSON.stringify({
              type:'FIND_IN_PAGE_RESULT',current:0,total:0
            }));
            return;
          }
          var qLen=query.length;

          // Walk text nodes and collect Range objects — no DOM modification
          var ranges=[];
          var capped=false;
          var walker=document.createTreeWalker(document.body,NodeFilter.SHOW_TEXT,{
            acceptNode:function(n){
              var tag=n.parentElement&&n.parentElement.tagName;
              if(tag==='SCRIPT'||tag==='STYLE'||tag==='NOSCRIPT')return NodeFilter.FILTER_REJECT;
              return NodeFilter.FILTER_ACCEPT;
            }
          },false);
          while(walker.nextNode()){
            var node=walker.currentNode;
            var text=(node.textContent||'').toLowerCase();
            var pos=0;
            while((pos=text.indexOf(query,pos))!==-1){
              var r=new Range();
              r.setStart(node,pos);
              r.setEnd(node,pos+qLen);
              ranges.push(r);
              pos+=qLen;
              if(ranges.length>=MAX_MATCHES){capped=true;break;}
            }
            if(capped)break;
          }

          window.__bsvFindRanges=ranges;
          window.__bsvFindIdx=0;

          if(ranges.length>0){
            CSS.highlights.set('__bsv_find',new Highlight(...ranges));
            CSS.highlights.set('__bsv_find_active',new Highlight(ranges[0]));
            // Scroll to first match using Selection (no DOM modification)
            var sel=window.getSelection();
            sel.removeAllRanges();
            var scrollRange=ranges[0].cloneRange();
            scrollRange.collapse(true);
            sel.addRange(scrollRange);
            var active=document.activeElement;
            if(active&&active.blur)active.blur();
            sel.removeAllRanges();
          }

          var total=capped?MAX_MATCHES:ranges.length;
          window.ReactNativeWebView&&window.ReactNativeWebView.postMessage(JSON.stringify({
            type:'FIND_IN_PAGE_RESULT',
            current:ranges.length>0?1:0,
            total:total,
            capped:capped
          }));
        }catch(e){
          window.ReactNativeWebView&&window.ReactNativeWebView.postMessage(JSON.stringify({
            type:'FIND_IN_PAGE_RESULT',current:0,total:0,error:e.message
          }));
        }
      })();true;`)
      },
      [activeTab]
    )

    const findInPageNavigate = useCallback(
      (direction: 'next' | 'prev') => {
        if (!activeTab?.webviewRef?.current) return
        activeTab.webviewRef.current.injectJavaScript(`(function(){
        var ranges=window.__bsvFindRanges;
        if(!ranges||ranges.length===0||typeof CSS==='undefined'||!CSS.highlights)return;
        var idx=window.__bsvFindIdx||0;
        idx=${direction === 'next' ? '(idx+1)%ranges.length' : '(idx-1+ranges.length)%ranges.length'};
        window.__bsvFindIdx=idx;
        CSS.highlights.set('__bsv_find_active',new Highlight(ranges[idx]));
        // Scroll into view using Selection API (no DOM modification)
        try{
          var sel=window.getSelection();
          sel.removeAllRanges();
          var scrollRange=ranges[idx].cloneRange();
          scrollRange.collapse(true);
          sel.addRange(scrollRange);
          var el=document.createElement('span');
          scrollRange.insertNode(el);
          el.scrollIntoView({block:'center'});
          el.parentNode.removeChild(el);
          sel.removeAllRanges();
        }catch(e){}
        window.ReactNativeWebView&&window.ReactNativeWebView.postMessage(JSON.stringify({
          type:'FIND_IN_PAGE_RESULT',current:idx+1,total:ranges.length
        }));
      })();true;`)
      },
      [activeTab]
    )

    const closeFindInPageRef = useRef<() => void>(() => {})

    const closeFindInPage = useCallback(() => {
      setFindInPageVisible(false)
      setFindInPageQuery('')
      setFindInPageCurrent(0)
      setFindInPageTotal(0)
      setFindInPageCapped(false)
      if (activeTab?.webviewRef?.current) {
        activeTab.webviewRef.current.injectJavaScript(`(function(){
        ${CLEAR_FIND_JS}
      })();true;`)
      }
    }, [activeTab])

    closeFindInPageRef.current = closeFindInPage

    const findInPageVisibleRef = useRef(false)
    findInPageVisibleRef.current = findInPageVisible

    /** Debounce timer for find-in-page queries */
    const findDebounceRef = useRef<ReturnType<typeof setTimeout> | null>(null)

    const onFindInPageQueryChange = useCallback(
      (text: string) => {
        setFindInPageQuery(text)
        if (findDebounceRef.current) clearTimeout(findDebounceRef.current)
        findDebounceRef.current = setTimeout(() => {
          findInPageScript(text)
        }, 250)
      },
      [findInPageScript]
    )

    // Close find-in-page when the active tab changes
    useEffect(() => {
      if (findInPageVisibleRef.current) {
        closeFindInPageRef.current()
      }
    }, [activeTab?.id]) // eslint-disable-line react-hooks/exhaustive-deps

    /* -------------------------------------------------------------------------- */
    /*                            IMPERATIVE FOCUS API                           */
    /* -------------------------------------------------------------------------- */
    // The Browser shell owns the new-tab / homepage lifecycle effects (they read
    // tabStore + persisted homepageUrl). Those effects drive the address-bar
    // focus, but the input ref / editing flag / text live here — so the shell
    // calls these handles instead of reaching across the boundary.
    useImperativeHandle(
      ref,
      () => ({
        focusInput: () => {
          uiStore.setAddressFocused(true)
          addressInputRef.current?.focus()
        },
        openFindInPage: () => {
          const tab = tabStore.activeTab
          if (tab && tab.url !== kNEW_TAB_URL) openFind()
        },
        beginEditing: (selectUrl: string) => {
          addressEditing.current = true
          // Pre-fill the input with the url so the selection highlights real
          // text for type-over. The url-sync effect won't fire here (the new-tab
          // Tab object is mutated in place, stable identity), so set it directly.
          // the default homepage is drawn as the native home page: start empty, like a new tab
          const text = isDefaultHomepage(selectUrl) ? '' : selectUrl
          setAddressText(text)
          uiStore.setAddressFocused(true)
          addressInputRef.current?.focus()
          setTimeout(() => addressInputRef.current?.setSelection(0, text.length), 0)
        },
        handleBack: () => {
          if (menuPopoverOpen) {
            setMenuPopoverOpen(false)
            return true
          }
          if (historyPopoverDirection !== null) {
            setHistoryPopoverDirection(null)
            return true
          }
          if (uiStore.addressFocused) {
            closePalette()
            return true
          }
          if (findInPageVisible) {
            closeFindInPage()
            return true
          }
          return false
        },
        onFindInPageResult: (current: number, total: number, capped: boolean) => {
          setFindInPageCurrent(current)
          setFindInPageTotal(total)
          setFindInPageCapped(capped)
        }
      }),
      // handleBack reads what's open now
      [menuPopoverOpen, historyPopoverDirection, findInPageVisible, closePalette, closeFindInPage, setMenuPopoverOpen]
    )

    /* -------------------------------------------------------------------------- */
    /*                                  RENDER                                    */
    /* -------------------------------------------------------------------------- */

    // find in page takes over from the address bar (and its keyboard) until it closes
    const showAddressBar =
      !findInPageVisible && (Platform.OS === 'android' ? !keyboardVisible || uiStore.addressFocused : true)
    const addressFocused = uiStore.addressFocused
    const isNewTab = activeTab?.url === kNEW_TAB_URL

    // Geometry used by native chrome overlays. The WebView itself remains
    // full-height; users can collapse the address bar when it covers page
    // controls.
    const compact = uiStore.chromeCompact && !addressFocused && !isNewTab
    // 0 = full chrome, 1 = compact; one eased value drives every piece so they move together
    const chromeProgress = useSharedValue(compact ? 1 : 0)
    useEffect(() => {
      chromeProgress.set(
        reducedMotion
          ? compact
            ? 1
            : 0
          : withTiming(compact ? 1 : 0, { duration: compact ? 200 : 240, easing: Easing.bezier(0.22, 1, 0.36, 1) })
      )
    }, [compact, reducedMotion, chromeProgress])
    const edge = addressBarIsAtTop ? -1 : 1
    const toolbarFade = useAnimatedStyle(() => ({
      opacity: 1 - chromeProgress.get(),
      transform: [{ translateY: chromeProgress.get() * 22 }]
    }))
    const barFade = useAnimatedStyle(() => ({
      opacity: 1 - chromeProgress.get(),
      transform: [{ translateY: chromeProgress.get() * 22 * edge }, { scale: 1 - chromeProgress.get() * 0.04 }]
    }))
    const chrome = chromeInsets({
      safeBottom: bottomInset,
      atTop: addressBarIsAtTop,
      compact,
      fullscreen: isFullscreen
    })
    const bottomReservedHeight = chrome.bottom
    // stays mounted while compact: it fades and slides out (chromeProgress) instead of vanishing
    const showToolbar = !isFullscreen && showAddressBar && !addressFocused

    return (
      <>
        {/* Touch blocker shield:
            - WebView frame is kept full-height so page backgrounds, heroes, and
              full-bleed visuals can paint under the frosted-glass address bar.
            - When the address bar is at the bottom, this transparent overlay
              captures touches in the bottom (safeBottom + 48px) region, preventing
              web content's fixed/sticky tappable elements from being hit "under"
              the bar while still allowing the visual background to show through.
            - zIndex sits above WebView (0) but below chromeWrapper (20). */}
        {/* Touch blocker under the bottom chrome (address bar and/or toolbar). */}
        {bottomReservedHeight > 0 && (
          <View
            pointerEvents="auto"
            style={{
              position: 'absolute',
              left: 0,
              right: 0,
              bottom: 0,
              height: bottomReservedHeight,
              backgroundColor: 'transparent',
              zIndex: 15
            }}
          />
        )}

        {/* ---- Compact bar while a page scrolls (Brave-style) ---- */}
        {!isFullscreen && showAddressBar && !addressFocused && !isNewTab && (
          <CompactBar
            visible={compact}
            progress={chromeProgress}
            host={hostOf(activeTab?.url ?? '')}
            secure={!!activeTab?.url?.startsWith('https')}
            isPrivate={!!activeTab?.isPrivate}
            atTop={addressBarIsAtTop}
            topInset={insets.top}
            safeBottom={bottomInset}
            onExpand={() => uiStore.setChromeCompact(false)}
          />
        )}

        {/* While editing, the toolbar steps aside but its space stays part of the solid
            panel (visible when there's no on-screen keyboard, e.g. a hardware one) */}
        {!isFullscreen && addressFocused && !addressBarIsAtTop ? (
          <View
            pointerEvents="none"
            style={{
              position: 'absolute',
              left: 0,
              right: 0,
              bottom: 0,
              height: bottomInset + TOOLBAR_HEIGHT,
              backgroundColor: colors.chromeSolid,
              zIndex: 19
            }}
          />
        ) : null}

        {/* ---- Bottom toolbar: Back, Forward, Wallet, Search, Tabs, Menu ---- */}
        {showToolbar && (
          <Animated.View
            pointerEvents={compact ? 'none' : 'box-none'} // the wrapper carries the layer the toolbar had (21): its own zIndex only counts inside here
            style={[StyleSheet.absoluteFill, { zIndex: 21 }, toolbarFade]}
          >
            {/* last in at launch, after the address bar and the start page */}
            <LaunchReveal order={8} style={StyleSheet.absoluteFill} pointerEvents="box-none">
              <BrowserToolbar
                safeBottom={bottomInset}
                canGoBack={!!activeTab?.canGoBack && !isNewTab}
                canGoForward={!!activeTab?.canGoForward && !isNewTab}
                onBack={navBack}
                onBackLongPress={navBackLongPress}
                onForward={navForward}
                onForwardLongPress={navForwardLongPress}
                onWallet={() => router.push(lastWalletTabPath() as never)}
                onWalletLongPress={() => {
                  haptics.tap()
                  // Titled with the profile, so it's clear whose money Pay and Get paid use
                  showActionMenu({
                    title: profileLabel(profiles.find(p => p.index === activeProfile) ?? { index: activeProfile }, t),
                    actions: [
                      { key: 'pay', label: t('pay_direction_pay'), icon: 'arrow-up-outline', onPress: () => router.push('/pay') },
                      { key: 'get', label: t('pay_direction_receive'), icon: 'arrow-down-outline', onPress: () => router.push('/pay?direction=get') },
                      { key: 'scan', label: t('home_tile_scan'), icon: 'scan-outline', onPress: () => router.push('/pay?cell=pay-nearby') }
                    ]
                  })
                }}
                onSearch={() => addressInputRef.current?.focus()}
                onTabs={() => {
                  haptics.tap()
                  onShowTabs()
                }}
                onTabsLongPress={() => {
                  haptics.tap()
                  const current = tabStore.activeTab
                  showActionMenu({
                    title: t('a11y_tab_count', { count: tabStore.tabs.length }),
                    actions: [
                      { key: 'new', label: t('new_tab'), icon: 'add', onPress: onNewTab },
                      { key: 'private', label: t('new_private_tab'), icon: 'eye-off-outline', onPress: onNewPrivateTab },
                      ...(tabStore.recentlyClosed.length > 0
                        ? [
                            {
                              key: 'reopen',
                              label: t('tabsv2_reopen_closed'),
                              icon: 'arrow-undo-outline' as const,
                              onPress: () => {
                                tabStore.reopenClosedTab(0)
                              }
                            }
                          ]
                        : []),
                      ...(current
                        ? [
                            {
                              key: 'close',
                              label: t('action_close_this_tab'),
                              icon: 'close' as const,
                              destructive: true,
                              onPress: () => closeTabWithUndo(current)
                            }
                          ]
                        : []),
                      ...(tabStore.tabs.filter(x => !x.isPrivate && !x.pinned).length > 1
                        ? [
                            {
                              key: 'closeall',
                              label: t('tabsv2_close_all_count', {
                                count: tabStore.tabs.filter(x => !x.isPrivate && !x.pinned).length
                              }),
                              icon: 'trash-outline' as const,
                              destructive: true,
                              onPress: closeAllTabsWithUndo
                            }
                          ]
                        : [])
                    ]
                  })
                }}
                onMenu={() => {
                  setHistoryPopoverDirection(null)
                  setMenuPopoverOpen(true)
                }}
              />
            </LaunchReveal>
          </Animated.View>
        )}

        {/* ---- Floating Address Bar + Popover (absolutely positioned) ----
            Stays mounted while the collapse exit animation plays (gated by
            barExitAnimating) so the bar's UI-thread fade + scale completes
            on screen before the wrapper unmounts. The GestureDetector is
            still wrapped here, but during exit-animating the bar is fading
            to opacity 0 so taps don't land on it visually. */}
        {!isFullscreen && showAddressBar && (
          <>
            {/* Fixed in place (top or bottom, chosen in Settings): no dragging, no swipe-away. */}
            <Animated.View
              pointerEvents={compact ? 'none' : 'box-none'}
              accessibilityElementsHidden={compact}
              importantForAccessibility={compact ? 'no-hide-descendants' : 'auto'}
              style={[StyleSheet.absoluteFill, { zIndex: 20 }, barFade]}
            >
              {/* first in at launch */}
              <LaunchReveal order={0} style={StyleSheet.absoluteFill} pointerEvents="box-none">
                {/* at the top, the solid bar runs up under the status bar */}
                {addressBarIsAtTop ? (
                  <View
                    pointerEvents="none"
                    style={{
                      position: 'absolute',
                      top: 0,
                      left: 0,
                      right: 0,
                      height: insets.top,
                      backgroundColor: colors.chromeSolid
                    }}
                  />
                ) : null}
                <Animated.View
                  key={`chrome-wrapper-${glassRevision}`}
                  ref={chromeWrapperRef}
                  style={[styles.chromeWrapper, { top: insets.top }, animatedAddressBarStyle]}
                  // Block taps during the collapse-exit animation so the fading
                  // bar can't receive ghost touches before it unmounts.
                  pointerEvents="box-none"
                >
                  <GestureDetector gesture={barSwipe}>
                    <Animated.View>
                      <AddressBarRow
                        key={`address-bar-${glassRevision}`}
                        addressText={addressText}
                        addressFocused={addressFocused}
                        isLoading={activeTab?.isLoading || false}
                        canGoBack={activeTab?.canGoBack || false}
                        canGoForward={activeTab?.canGoForward || false}
                        isNewTab={activeTab?.url === kNEW_TAB_URL}
                        isHttps={activeTab?.url?.startsWith('https') || false}
                        isPrivate={!!activeTab?.isPrivate}
                        historyPopoverOpen={historyPopoverOpen}
                        inputRef={addressInputRef}
                        onChangeText={onChangeAddressText}
                        onSubmit={onAddressSubmit}
                        onFocus={onAddressFocus}
                        onBlur={onAddressBlur}
                        onBack={navBack}
                        onBackLongPress={navBackLongPress}
                        onForward={navForward}
                        onForwardLongPress={navForwardLongPress}
                        onReloadOrStop={navReloadOrStop}
                        onClearText={onClearAddressText}
                        onCancelNewTab={cancelableNewTabId.current === activeTab?.id ? onCancelNewTabFn : undefined}
                        onCancel={closePalette}
                        onLongPress={onAddressLongPress}
                        onSiteInfo={setSiteInfoAnchor}
                      />
                    </Animated.View>
                  </GestureDetector>
                  <LoadProgressBar progress={loadProgress} />
                </Animated.View>
              </LaunchReveal>
            </Animated.View>

            {/* ---- Suggestions ---- */}
            {addressFocused && (
              <SuggestionsDropdown
                items={addressSuggestions}
                colors={colors}
                bottomOffset={bottomInset}
                barTopY={barTopY}
                topInset={insets.top}
                atTop={addressBarIsAtTop}
                onSelect={onSuggestionSelect}
                onSelectTab={onPaletteSelectTab}
                onRunAction={onPaletteRunAction}
                onShowAll={section => setExpandedSections(prev => new Set(prev).add(section))}
                emptyHint={!addressText.trim() || addressText === tabStore.activeTab?.url}
                onTouchChange={touching => {
                  if (touching) keepPaletteOnBlur.current = true
                  // a moment after lifting, so a blur from the drag itself is still ignored
                  else setTimeout(() => (keepPaletteOnBlur.current = false), 300)
                }}
              />
            )}
          </>
        )}

        {/* ---- The site's connection info, from the icon before its name ---- */}
        <SiteInfoPopover
          anchor={siteInfoAnchor}
          host={hostOf(activeTab?.url ?? '')}
          secure={!!activeTab?.url?.startsWith('https')}
          isPrivate={!!activeTab?.isPrivate}
          below={addressBarIsAtTop}
          onClose={() => setSiteInfoAnchor(null)}
          onSiteSettings={() => onOpenSheet('site')}
        />

        {/* ---- Find in Page Bar ---- */}
        {findInPageVisible && !isFullscreen && (
          <View style={{ position: 'absolute', top: insets.top, left: 0, right: 0, zIndex: 30 }}>
            <FindInPageBar
              query={findInPageQuery}
              currentMatch={findInPageCurrent}
              totalMatches={findInPageTotal}
              capped={findInPageCapped}
              onChangeQuery={onFindInPageQueryChange}
              onNext={() => findInPageNavigate('next')}
              onPrevious={() => findInPageNavigate('prev')}
              onClose={closeFindInPage}
            />
          </View>
        )}

        {/* ---- Menu Popover (full-screen layer so backdrop covers everything) ----
            Stays mounted while the close animation plays (the JS unmount only
            fires after the UI-thread fade-out completes via runOnJS callback). */}
        {/* ---- ••• menu: bottom sheet (shortcuts + actions for this page) ---- */}
        <MenuSheet
          visible={menuPopoverOpen}
          onClose={() => setMenuPopoverOpen(false)}
          showConnections={!isWeb2Mode}
          textSize={textSizeStore.percentFor(hostOf(activeTab?.url ?? ''))}
          onTextSizeStep={direction => {
            if (!activeTab) return
            haptics.tap()
            const percent = textSizeStore.step(hostOf(activeTab.url), direction)
            applyTextSize(activeTab.webviewRef.current, percent, activeTab.url)
          }}
          onNewTab={onNewTab}
          onNewPrivateTab={onNewPrivateTab}
          onTabs={onShowTabs}
          onBookmarks={() => onOpenSheet('bookmarks')}
          onHistory={() => onOpenSheet('history')}
          onDownloads={() => onOpenSheet('downloads')}
          onTranslate={() => {
            const tab = tabStore.activeTab
            if (!tab) return
            if (isTranslated(tab.url)) return updateActiveTab({ url: originalUrl(tab.url) })
            const current = i18n.language?.slice(0, 2) || 'en'
            const codes = [current, ...Object.keys(LANGUAGE_NAMES).filter(c => c !== current)]
            showActionMenu({
              title: t('translate_page'),
              subtitle: t('translate_by_google'),
              actions: codes.map(code => ({
                key: code,
                label: LANGUAGE_NAMES[code] ?? code,
                icon: 'language-outline' as const,
                onPress: () => updateActiveTab({ url: translatedUrl(tab.url, code) })
              }))
            })
          }}
          onReader={() => {
            const tab = tabStore.activeTab
            if (tab) readerStore.open(tab.url, !!tab.isPrivate)
          }}
          onWallet={() => router.push(lastWalletTabPath() as never)}
          onConnections={onConnections}
          onSettings={() => onOpenSheet('settings')}
          onShare={shareCurrent}
          onCopyLink={() => {
            if (!activeTab) return
            Clipboard.setStringAsync(activeTab.url)
              .then(() => showToast(t('copied'), { type: 'success' }))
              .catch(() => {})
          }}
          onToggleBookmark={() => {
            if (!activeTab) return
            if (bookmarkStore.bookmarks.some(b => b.url === activeTab.url)) bookmarkStore.removeBookmark(activeTab.url)
            else addBookmark(activeTab.title || t('untitled'), activeTab.url)
          }}
          onTogglePin={() => {
            if (!activeTab) return
            const now = bookmarkStore.togglePin(activeTab.title || activeTab.url, activeTab.url)
            pinToast(now, () => bookmarkStore.togglePin(activeTab.title || activeTab.url, activeTab.url))
          }}
          onFindInPage={() => openFind()}
          onToggleDesktopMode={toggleDesktopMode}
          onSiteSettings={() => onOpenSheet('site')}
          onReload={() => activeTab?.webviewRef.current?.reload()}
          onReportProblem={() => Linking.openURL(bugReportUrl(hostOf(activeTab?.url ?? '')))}
          onMessages={() => router.push(WALLET_TAB_PATHS.messages)}
          onScan={() => setScanning(true)}
          onAddToHome={
            canAddToHomeScreen() && activeTab && !activeTab.isPrivate
              ? () => void addToHomeScreen(activeTab.url, activeTab.title || hostOf(activeTab.url))
              : undefined
          }
          onPrint={canPrint && activeTab ? () => printPage(activeTab.url, activeTab.title || '') : undefined}
          onSetDefaultBrowser={
            canSetDefaultBrowser && menuPopoverOpen && !isDefaultBrowser() ? () => requestDefaultBrowser() : undefined
          }
        />
        <ScanCode visible={scanning} onClose={() => setScanning(false)} onOpenUrl={url => tabStore.newTab(url)} />

        {/* ---- History Popover (full-screen layer, anchored left) ----
            Stays mounted while the close animation plays (the JS unmount only
            fires after the UI-thread fade-out completes via runOnJS callback,
            same pattern as MenuPopover). */}
        {historyPopoverOpen &&
          activeTab &&
          (() => {
            const { entries, currentIndex } = tabStore.getNavigationHistory(activeTab.id)
            return (
              <Animated.View
                style={[
                  { position: 'absolute', top: 0, left: 0, right: 0, bottom: 0, zIndex: 100 },
                  animatedHistoryVisibilityStyle
                ]}
              >
                <HistoryPopover
                  entries={entries}
                  currentIndex={currentIndex}
                  direction={historyPopoverDirection!}
                  addressBarAtTop={false}
                  topOffset={8}
                  bottomOffset={bottomInset + TOOLBAR_HEIGHT + 4}
                  onDismiss={() => setHistoryPopoverDirection(null)}
                  onSelectEntry={onSelectHistoryEntry}
                />
              </Animated.View>
            )
          })()}
      </>
    )
  })
)

const styles = StyleSheet.create({
  chromeWrapper: {
    position: 'absolute',
    left: 0,
    right: 0,
    zIndex: 20,
    // Collapse shrinks toward the right edge (where the ... menu button sits) so
    // the bar visibly tucks into the kebab — signalling that tapping ... brings
    // it back. Paired with scale/translate in animatedAddressBarStyle.
    transformOrigin: 'right center'
  }
})
