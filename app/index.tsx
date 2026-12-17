import React, { useCallback, useEffect, useRef, useState, useMemo } from 'react'
import { WALLET_SETTINGS_ROUTES } from '@/components/wallet/settings/routes'
import {
  AppState,
  Text,
  Keyboard,
  Platform,
  StyleSheet,
  TouchableOpacity,
  View,
  KeyboardAvoidingView,
  BackHandler,
  InteractionManager
} from 'react-native'
import { StatusBar, setStatusBarStyle } from 'expo-status-bar'
import { useSafeAreaInsets } from 'react-native-safe-area-context'
import { WebView, WebViewMessageEvent, WebViewNavigation } from 'react-native-webview'
import Animated, {
  useSharedValue,
  useAnimatedStyle,
  withTiming,
  withDelay,
  withSequence,
  SharedValue,
  useReducedMotion
} from 'react-native-reanimated'
import { Ionicons } from '@expo/vector-icons'
import { observer } from 'mobx-react-lite'
import { router, usePathname } from 'expo-router'

import { useTheme } from '@bsv/expo-wallet-toolbox/core/theme/ThemeContext'
import { useWallet, useWalletManagers } from '@bsv/expo-wallet-toolbox/core/context/WalletContext'
import { generateMnemonicWallet, backupAttestation } from '@bsv/expo-wallet-toolbox'
import { isUnlocked } from '@bsv/expo-wallet-toolbox/core/services/secrets/kek'
import { showToast } from '@bsv/expo-wallet-toolbox/ui/components/ui/Toast'
import { guardVaultAccess } from '@bsv/expo-wallet-toolbox/core/services/vault/guard'
import { capWalletArgs } from '@bsv/expo-wallet-toolbox/core/services/capWalletArgs'
import { getDeviceTier } from '@bsv/expo-wallet-toolbox/core/deviceTier'
import {
  messageTooLarge,
  responseTooLarge,
  sniffWalletRequestId,
  WALLET_REQUEST_TOO_LARGE,
  WALLET_RESPONSE_TOO_LARGE
} from '@/utils/webview/messageSizeCeiling'
import { ADMIN_ORIGINATOR } from '@/context/config'
import { WalletInterface } from '@bsv/sdk'
import { useLocalStorage } from '@bsv/expo-wallet-toolbox/core/context/LocalStorageProvider'
import { useSheet, SheetProvider } from '@/context/SheetContext'
import { listenForAppSettings } from '@/components/browser/appSettingsLink'
import { ProfileSwitchToast } from '@/components/browser/ProfileSwitchToast'
import type { Tab } from '@/shared/types/browser'
import {
  DEFAULT_HOMEPAGE_URL,
  kNEW_TAB_URL,
  safeBottomInset,
  chromeInsets,
  isDefaultHomepage
} from '@/shared/constants'
import { buildLocationHrefScript, hostOf, isValidUrl, normalizeUrlForHistory } from '@/utils/generalHelpers'
import tabStore from '../stores/TabStore'
import bookmarkStore from '@/stores/BookmarkStore'
import uiStore from '@/stores/uiStore'
import { useTranslation } from 'react-i18next'
import { useBrowserMode } from '@/context/BrowserModeContext'

import { useWebAppManifest } from '@/hooks/useWebAppManifest'
import { buildInjectedJavaScript } from '@/utils/webview/injectedPolyfills'
import PermissionModal from '@/components/browser/PermissionModal'
import { getPermissionState } from '@/utils/permissionsManager'
import textSizeStore, { DEFAULT_TEXT_SIZE } from '@/stores/textSizeStore'
import { applyTextSize } from '@/utils/webview/applyTextSize'
import { StartPage } from '@/components/browser/StartPage'
import { ErrorPage } from '@/components/browser/ErrorPage'
import { ReaderView } from '@/components/browser/ReaderView'
import { OfflineBanner } from '@/components/browser/OfflineBanner'
import { WhatsNew } from '@/components/browser/WhatsNew'
import '@/stores/contentBlockingStore'
import loadErrorStore, { errorKind } from '@/stores/loadErrorStore'
import dangerousSitesStore from '@/stores/dangerousSitesStore'
import { TipBubble } from '@/components/browser/TipBubble'
import { closeTabWithUndo } from '@/components/browser/TabsOverview'
import { KeyCommandsView, applyContentRules, type KeyCommand } from '@/modules/key-commands'
import { applyWebCredentials } from '@/modules/web-credentials'
import { useQuickActions } from '@/hooks/useQuickActions'
import { reaction } from 'mobx'
import { noteRequestOrigin } from '@/utils/siteSecurity'
import browserPrefsStore from '@/stores/browserPrefsStore'
import { clearUpgrade, fallbackAfterError, httpsFor, noteUpgrade } from '@/utils/httpsUpgrade'
import securityStore from '@/stores/securityStore'
import tipsStore from '@/stores/tipsStore'
import { spacing } from '@bsv/expo-wallet-toolbox/core/theme/tokens'
import { Button } from '@bsv/expo-wallet-toolbox/ui/components/ui/Button'
import { pageWalletArgLimits } from '@/utils/pageWalletArgLimits'
import { getPermissionScript } from '@/utils/permissionScript'
import { createWebViewMessageRouter } from '@/utils/webview/messageRouter'
import { handleUrlDownload, cleanupDownloadsCache } from '@/utils/webview/downloadHandler'
import { ANDROID_GESTURES_JS, PULL_REFRESH_THRESHOLD } from '@/utils/webview/gestureScripts'
import { backgroundMediaScript } from '@/utils/webview/mediaScript'
import {
  applyBackgroundPlayPref,
  onMediaState,
  setAppFullscreen,
  startBackgroundMedia,
  syncMediaTabs
} from '@/utils/backgroundMedia'
import { DESKTOP_UA_ANDROID, DESKTOP_UA_IOS, MOBILE_UA_ANDROID, MOBILE_UA_IOS } from '@/shared/userAgents'
import { PullRefreshIndicator } from '@/components/browser/PullRefreshIndicator'
import { ActionMenuHost } from '@/components/browser/ActionMenu'
import { showLinkMenu } from '@/components/browser/linkMenu'
import { captureThumbnail, cleanupOrphanedThumbnails, thumbnailExists } from '@/utils/thumbnailService'
import { nativeSpoofSetup, mediaSourcePolyfill } from '@/utils/webview/mediaSourcePolyfill'
import { buildWalletDocumentStartScript } from '@/utils/webview/documentStartScript'
import { resolveWalletFrameIdentity } from '@/utils/webview/walletOrigin'
import {
  buildSerializedWalletResponseScript,
  buildWalletResponseScript,
  serializeWalletResponse
} from '@/utils/webview/walletResponseScript'
import { buildWalletErrorEnvelope, buildWalletSuccessEnvelope } from '@/utils/webview/walletEnvelope'
import { normalizeWalletByteFields } from '@/utils/webview/walletByteJson'
import { getPaymentHandler } from '@/utils/webview/bsvPaymentHandler'
import {
  getErrorPage,
  paymentLoadingPage,
  escapeForTemplateLiteral,
  escapeForJsSingleQuote
} from '@/utils/webview/errorPages'
import { PAINT_MESSAGE, PAINT_SIGNAL_JS } from '@/utils/webview/paintSignal'
import { onPageEditingAnswer } from '@/utils/webview/pageEditing'

/**
 * A load has stopped: lift the load cover, a beat later on Android, which reports a failed load as
 * finished just before the error. An error for this page by then keeps the cover until the error
 * screen takes over (onError); one left from an earlier load doesn't count.
 */
/** How long a page waits for the wallet to start before it loads without it */
const WALLET_WAIT_MS = 4000
/** What wallet-toolbox's getVersion reports, for pages that probe before there's a wallet */
const WALLET_VERSION_BEFORE_SETUP = 'wallet-brc100-1.0.0'
/** How long a site's wallet request waits for the wallet to start or be set up (prompts included) */
const WALLET_START_MS = 60000

function liftLoadCover(tabId: number, finishedUrl: string) {
  setTimeout(
    () => {
      const failed = loadErrorStore.byTab[tabId]
      if (!failed || (finishedUrl && failed.url !== finishedUrl)) loadCoverStore.hide(tabId)
    },
    Platform.OS === 'android' ? 120 : 0
  )
}
import loadCoverStore from '@/stores/loadCoverStore'
import { LoadCover, Skeleton } from '@/components/browser/LoadCover'
import launchStore from '@/stores/launchStore'

import { AddressBar, AddressBarHandle } from '@/components/browser/AddressBar'
import { TabsOverview } from '@/components/browser/TabsOverview'
import { SheetRouter } from '@/components/browser/SheetRouter'
import { durations } from '@bsv/expo-wallet-toolbox/core/theme/motion'

import { useHistory } from '@/hooks/useHistory'
import { usePermissions } from '@/hooks/usePermissions'
import { useMemoryHygiene } from '@/hooks/useMemoryHygiene'
import { perf } from '@/utils/perf'
import { shouldForwardWebViewLogs } from '@bsv/expo-wallet-toolbox/core/logging'
import { useRenderCount } from '@/hooks/useRenderCount'
import { PerfProfiler } from '@/components/PerfProfiler'
import { mark } from '@/utils/perfMarks'
import { noteE2E } from '@/utils/e2e/status'
import { TaskBackupPush } from '@bsv/expo-wallet-toolbox/core/monitor/TaskBackupPush'
import { features } from '@/shared/features'

/**
 * Wallet calls that can write to the storage database.
 *
 * Used to nudge the encrypted backup log. Over-inclusion is harmless — an unnecessary pass
 * is one local getSyncChunk that returns empty — while omitting a writer means its changes
 * wait for the idle re-check.
 */
const WALLET_MUTATING_CALLS = new Set([
  'createAction',
  'signAction',
  'abortAction',
  'internalizeAction',
  'relinquishOutput',
  'acquireCertificate',
  'relinquishCertificate'
])

/* -------------------------------------------------------------------------- */
/*                                   CONSTS                                   */
/* -------------------------------------------------------------------------- */

// BRC-100 methods that must NOT pay the InteractionManager yield tax on the
// CWI hot path. L0 = fixed in-memory answers; L1 = pure crypto (no storage,
// no permission mutation). These are what dApps storm on page load.
const CWI_NO_YIELD = new Set<string>([
  // L0 — free
  'getVersion',
  'getNetwork',
  'isAuthenticated',
  'waitForAuthentication',
  // L1 — crypto
  'getPublicKey',
  'createHmac',
  'verifyHmac',
  'createSignature',
  'verifySignature',
  'encrypt',
  'decrypt'
])

/** Longest the interaction yield may delay a wallet call before it proceeds anyway. */
const CWI_YIELD_TIMEOUT_MS = 250

/* -------------------------------------------------------------------------- */
/*                               USER AGENTS                                  */
/* -------------------------------------------------------------------------- */

// MOBILE_UA_* / DESKTOP_UA_* live in shared/userAgents (downloads send them too)
/* -------------------------------------------------------------------------- */
/*                               WEBVIEW HOST                                 */
/* -------------------------------------------------------------------------- */
/**
 * Memoized owner of the native <WebView>. Extracted out of the Browser observer
 * so the page-load re-render storm (isLoading / canGoBack / title churn —
 * hundreds of MobX mutations per browse session) NO LONGER reconciles the
 * heavy WebView subtree. It re-renders only when one of its explicit props
 * changes: the active tab id, the URL (a real navigation), desktop/fullscreen
 * mode, or layout insets. All event handlers read the live tab imperatively via
 * tabStore at event time (not render time), so they never need the observable
 * tab object as a prop.
 */
interface WebViewHostProps {
  /** the native home page is drawn over this tab: keep the page out of VoiceOver */
  coveredByHome?: boolean
  tabId: number
  // When false this host is a warm-but-hidden tab: kept mounted (page state
  // intact) but visually behind the active tab and non-interactive. Only the
  // active host drives the switch-loading overlay and address-bar UI.
  isActive: boolean
  // True when this tab's WebView is in the warm pool — activation skips the
  // 200ms crossfade so recently-used tab switches feel instant.
  isWarm: boolean
  webviewRef: React.RefObject<any>
  containerRef?: React.RefObject<View | null>
  uri: string
  isDesktopMode: boolean
  // incognito WebView: nothing kept after the tab closes
  isPrivate: boolean
  // per-site text size, percent (100 = page default)
  textZoom: number
  // Settings → Block pop-ups / Autoplay media
  blockPopups: boolean
  // Settings → Keep playing in the background (the page is told it stays visible)
  backgroundPlay: boolean
  autoplayMedia: boolean
  /** Android: WebView's own darkening for pages without a dark theme */
  darkPages: boolean
  isFullscreen: boolean
  onExitFullscreen: () => void
  topInset: number
  /** the browser's bars at the bottom (address bar, toolbar, or the slim strip while scrolled) */
  bottomInset: number
  isDark: boolean
  acceptLanguage: string
  // Web2 mode turns on native Apple Pay (enableApplePay) which is mutually
  // exclusive with WKWebView script injection — RNCWebViewImpl.resetupScripts
  // skips injectedJavaScript/before-content/history when Apple Pay is on, and
  // evaluateJS is blocked. We have no wallet bridge in web2, so we drop the
  // injected scripts there and gain Apple Pay; web3 keeps the bridge, no Apple Pay.
  isWeb2Mode: boolean
  injectedJavaScript: string
  injectedJSBefore: string
  onMessage: (tabId: number, event: any) => void
  onNavStateChange: (tabId: number, navState: WebViewNavigation) => void
  paymentHandlerRef: React.MutableRefObject<any>
  paymentInFlightUrl: React.MutableRefObject<string | null>
  webviewScrollIndicatorInsets: any
  webviewContainerStyle: any
  webviewStyle: any
  loadProgress: SharedValue<number>
  // Fired once the ACTIVE tab's first load finishes, so the shell can defer
  // mounting the other warm-pool WebViews until the active page has painted
  // (avoids N concurrent cold-start loads contending for network/CPU).
  onActivePainted?: () => void
}

const WebViewHost = React.memo(function WebViewHost(props: WebViewHostProps) {
  const { t } = useTranslation()
  const {
    tabId,
    isActive,
    isWarm,
    webviewRef,
    containerRef,
    uri,
    isDesktopMode,
    isPrivate,
    textZoom,
    blockPopups,
    backgroundPlay,
    autoplayMedia,
    darkPages,
    isFullscreen,
    onExitFullscreen,
    topInset,
    bottomInset,
    acceptLanguage,
    isWeb2Mode,
    injectedJavaScript,
    injectedJSBefore,
    onMessage,
    onNavStateChange,
    paymentHandlerRef,
    paymentInFlightUrl,
    webviewScrollIndicatorInsets,
    webviewContainerStyle,
    webviewStyle,
    loadProgress,
    onActivePainted
  } = props

  const getTab = useCallback(() => tabStore.tabs.find(t => t.id === tabId), [tabId])
  const loadingUrl = useRef('')
  const lastScrollY = useRef(0)
  const scrollAnchorY = useRef(0)

  // Stable per-tab wrappers so the app-level handlers know which tab fired the
  // event (the warm pool mounts several WebViews; only the active one's events
  // drive the address bar / wallet bridge). useCallback keeps the prop identity
  // stable across re-renders so the native bridge isn't re-bound every frame.
  const onMessageForTab = useCallback((event: any) => onMessage(tabId, event), [onMessage, tabId])
  // playing in the background: pages stay "visible" and report what they play (utils/backgroundMedia.ts)
  const mediaJS = useMemo(() => backgroundMediaScript(backgroundPlay), [backgroundPlay])
  // Android: passkeys and password autofill, set on the new web view before its first page uses them
  useEffect(() => {
    const id = setTimeout(applyWebCredentials, 0)
    return () => clearTimeout(id)
  }, [])
  const onNavForTab = useCallback(
    (navState: WebViewNavigation) => onNavStateChange(tabId, navState),
    [onNavStateChange, tabId]
  )
  const lastProcessRecoveryAt = useRef(0)
  // Bounded crash-recovery: count consecutive renderer terminations so a page that
  // reliably kills its WebContent process can't drive an infinite reload loop —
  // which itself spikes memory/CPU and can OOM-kill the whole app on SE-class
  // hardware. Per-tab (useRef discarded on unmount); reset after a healthy gap.
  const processRecoveryCount = useRef(0)
  const recoverTerminatedProcess = useCallback(
    (reason: string) => {
      const tab = getTab()
      console.warn(`[WebView] ${reason}; tab=${tabId} active=${isActive} url=${tab?.url ?? uri}`)
      if (tab) tabStore.updateTab(tabId, { isLoading: false })
      if (!isActive) return

      tabStore.clearSwitchLoading()
      loadProgress.value = 0

      // Avoid a reload loop if WebKit repeatedly kills the same heavy page.
      const now = Date.now()
      const sinceLast = now - lastProcessRecoveryAt.current
      if (sinceLast < 5000) return
      // A long quiet gap means the previous reload ran healthily — treat the next
      // termination as a fresh incident, not part of the same loop.
      if (sinceLast > 60000) processRecoveryCount.current = 0
      lastProcessRecoveryAt.current = now
      processRecoveryCount.current += 1

      // Bound the retries: after 3 terminations in a row, stop reloading and show an
      // error page. An unbounded reload loop on a page that keeps killing its
      // renderer is itself a memory/CPU spike that can OOM-kill the whole app.
      if (processRecoveryCount.current > 3) {
        console.warn(
          `[WebView] renderer terminated ${processRecoveryCount.current}x; stopping reload loop for tab=${tabId}`
        )
        const crashPage = getErrorPage('crash')
        webviewRef.current?.injectJavaScript(
          `document.open();document.write(\`${escapeForTemplateLiteral(crashPage)}\`);document.close();true;`
        )
        return
      }

      setTimeout(() => {
        if (tabStore.activeTabId !== tabId) return
        const activeUrl = tabStore.activeTab?.url
        if (activeUrl?.startsWith('http')) tabStore.raiseLoadingForUrl(activeUrl)
        webviewRef.current?.reload()
      }, 100)
    },
    [getTab, isActive, loadProgress, tabId, uri, webviewRef]
  )

  const activeOpacity = useSharedValue(isActive ? 1 : 0)
  useEffect(() => {
    // Warm tabs already have a painted page — snap visible instantly so tab
    // switches stay under the 100ms interaction budget. Cold tabs (fresh mount)
    // fade in over the outgoing page to avoid a flash of empty chrome.
    if (isActive) {
      activeOpacity.value = isWarm ? 1 : withTiming(1, { duration: 100 })
    } else {
      activeOpacity.value = withDelay(isWarm ? 0 : 100, withTiming(0, { duration: 0 }))
    }
  }, [isActive, isWarm, activeOpacity])
  const fadeStyle = useAnimatedStyle(() => ({ opacity: activeOpacity.value }))

  return (
    <Animated.View
      ref={containerRef}
      collapsable={false}
      // Inactive warm tabs stay mounted (page alive) but hidden behind the
      // active one and non-interactive. Incoming tab fades in (200ms) over the
      // still-painted outgoing tab; outgoing snaps to opacity 0 only after the
      // fade completes — asymmetric to avoid background bleed from composite
      // coverage dipping mid-crossfade. pointerEvents and zIndex switch
      // instantly for interaction correctness.
      pointerEvents={isActive ? 'auto' : 'none'}
      // background tabs, and a page the home page covers, stay out of VoiceOver
      accessibilityElementsHidden={!isActive || !!props.coveredByHome}
      importantForAccessibility={!isActive || props.coveredByHome ? 'no-hide-descendants' : 'auto'}
      style={[
        {
          position: 'absolute',
          top: isFullscreen ? 0 : topInset,
          left: 0,
          right: 0,
          bottom: isFullscreen ? 0 : bottomInset,
          zIndex: isActive ? 1 : 0
        },
        fadeStyle
      ]}
    >
      {isFullscreen && (
        <TouchableOpacity
          style={styles.exitFullscreen}
          onPress={() => {
            onExitFullscreen()
            webviewRef.current?.injectJavaScript(`
              window.dispatchEvent(new MessageEvent('message', {
                data: JSON.stringify({ type: 'FULLSCREEN_CHANGE', isFullscreen: false })
              }));
            `)
          }}
          accessibilityRole="button"
          accessibilityLabel={t('a11y_exit_fullscreen')}
        >
          <Ionicons name="contract-outline" size={20} color="white" />
        </TouchableOpacity>
      )}
      <WebView
        ref={webviewRef}
        incognito={isPrivate}
        textZoom={textZoom}
        source={{
          uri: uri,
          headers: { 'Accept-Language': acceptLanguage }
        }}
        userAgent={
          isDesktopMode
            ? Platform.OS === 'ios'
              ? DESKTOP_UA_IOS
              : DESKTOP_UA_ANDROID
            : Platform.OS === 'ios'
              ? MOBILE_UA_IOS
              : MOBILE_UA_ANDROID
        }
        // sharedCookiesEnabled syncs the native NSHTTPCookieStorage into the
        // WKWebView cookie store on the iOS MAIN THREAD on every navigation —
        // on cookie/redirect-heavy pages this froze the whole app for 10s+
        // (Safari loaded the same URL in 200ms). Disabled: the WebView uses its
        // own persistent WKWebsiteDataStore (cookies + logins still persist and
        // are shared across tabs), we just don't bridge cookies to/from native
        // RN networking — which a browser doesn't need.
        sharedCookiesEnabled={false}
        // The default static WKProcessPool keeps old site processes alive even
        // after their tab's WebView unmounts. A per-WebView pool lets iOS release
        // those processes when external-link navigation replaces the active tab.
        useSharedProcessPool={Platform.OS !== 'ios'}
        originWhitelist={['https://*', 'http://*', 'blob:*', 'data:*', 'about:*']}
        onMessage={onMessageForTab}
        // Apple Pay (web2) is incompatible with WKWebView script injection, so
        // skip the injected scripts there. In web3 the wallet bridge needs them.
        enableApplePay={isWeb2Mode}
        // Android has no Apple Pay conflict, and needs the gesture script
        // (link long-press, pull to refresh) in both modes.
        injectedJavaScript={
          Platform.OS === 'android'
            ? injectedJavaScript + '\n' + ANDROID_GESTURES_JS + '\n' + mediaJS
            : isWeb2Mode
              ? undefined
              : injectedJavaScript + '\n' + mediaJS
        }
        // The paint signal (utils/webview/paintSignal) lifts the load cover at first paint. Not in
        // web2 mode on iOS, where any injected script breaks Apple Pay; the load's progress does it.
        injectedJavaScriptBeforeContentLoaded={
          // On Android the wallet bridge is there even with no wallet on the phone yet (web2 mode),
          // so a site can ask to connect and the wallet is set up on the spot. Not on iOS in web2
          // mode, where any injected script breaks Apple Pay.
          isWeb2Mode && Platform.OS === 'ios' ? undefined : injectedJSBefore + '\n' + PAINT_SIGNAL_JS
        }
        // Install the wallet provider in child frames too. A verifiable native
        // frame URL is the BRC-100 originator; missing/about:blank falls back
        // to the tab URL so main-frame getPublicKey still works.
        injectedJavaScriptBeforeContentLoadedForMainFrameOnly={false}
        // Default ["phoneNumber"] makes WebKit scan + auto-link phone numbers on
        // every page parse — pure cost, no benefit for a general-purpose browser.
        // iOS/WebKit-only feature: on New-Arch Android the RNCWebView codegen prop
        // parser aborts (SIGABRT: castValue assertion value.isObject()) on this
        // value, so only pass it on iOS.
        dataDetectorTypes={Platform.OS === 'ios' ? 'none' : undefined}
        onNavigationStateChange={onNavForTab}
        allowsFullscreenVideo={true}
        mediaPlaybackRequiresUserAction={!autoplayMedia}
        forceDarkOn={features.darkPages && darkPages}
        // WebKit's own rule: a page may open a window only from a tap
        javaScriptCanOpenWindowsAutomatically={!blockPopups}
        allowsInlineMediaPlayback={true}
        geolocationEnabled
        onPermissionRequest={
          Platform.OS === 'android'
            ? (event: any) => {
                const resources: string[] = event.nativeEvent?.resources ?? []
                ;(async () => {
                  try {
                    // Required lazily: importing react-native-permissions runs
                    // TurboModuleRegistry.getEnforcing at module scope, and this file
                    // is evaluated while expo-router builds its route manifest —
                    // before that registry exists.
                    // eslint-disable-next-line @typescript-eslint/no-require-imports
                    const { check, request, PERMISSIONS, RESULTS } =
                      require('react-native-permissions') as typeof import('react-native-permissions')
                    const toGrant: string[] = []
                    for (const resource of resources) {
                      if (resource.includes('VIDEO_CAPTURE')) {
                        const current = await check(PERMISSIONS.ANDROID.CAMERA)
                        const granted =
                          current === RESULTS.GRANTED || (await request(PERMISSIONS.ANDROID.CAMERA)) === RESULTS.GRANTED
                        if (granted) toGrant.push(resource)
                      } else if (resource.includes('AUDIO_CAPTURE')) {
                        const current = await check(PERMISSIONS.ANDROID.RECORD_AUDIO)
                        const granted =
                          current === RESULTS.GRANTED ||
                          (await request(PERMISSIONS.ANDROID.RECORD_AUDIO)) === RESULTS.GRANTED
                        if (granted) toGrant.push(resource)
                      }
                    }
                    if (toGrant.length > 0) {
                      event.nativeEvent.request.grant(toGrant)
                    } else {
                      event.nativeEvent.request.deny()
                    }
                  } catch {
                    event.nativeEvent.request.deny()
                  }
                })()
              }
            : () => false
        }
        onFileDownload={
          Platform.OS === 'ios'
            ? ({ nativeEvent }: any) => {
                handleUrlDownload(nativeEvent.downloadUrl).catch(() => {})
              }
            : undefined
        }
        onShouldStartLoadWithRequest={(request: any) => {
          const { url: reqUrl, navigationType } = request
          if (reqUrl.startsWith('blob:') || reqUrl.startsWith('data:')) {
            const escaped = escapeForJsSingleQuote(reqUrl)
            setTimeout(() => {
              webviewRef.current?.injectJavaScript(`(function(){
                try{
                  var url='${escaped}';
                  var reg=window.__blobReg;
                  var blob=reg&&reg.get(url);
                  window.ReactNativeWebView&&window.ReactNativeWebView.postMessage(JSON.stringify({
                    type:'DL_DEBUG',info:'reg='+!!reg+' blob='+!!blob+(blob?' sz='+blob.size:'')
                  }));
                  if(blob){
                    var fn=null;
                    var rd=new FileReader();
                    rd.onloadend=function(){
                      if(typeof rd.result!=='string')return;
                      var b64=rd.result.split(',')[1]||'';
                      window.ReactNativeWebView&&window.ReactNativeWebView.postMessage(JSON.stringify({
                        type:'FILE_DOWNLOAD_BLOB',base64:b64,
                        mimeType:blob.type||'application/octet-stream',filename:fn
                      }));
                    };
                    rd.readAsDataURL(blob);
                  }
                }catch(e){
                  window.ReactNativeWebView&&window.ReactNativeWebView.postMessage(JSON.stringify({
                    type:'DL_DEBUG',info:'err:'+e
                  }));
                }
              })();true;`)
            }, 0)
            return false
          }
          // a site on the phishing list: a warning instead of the page
          if (request.isTopFrame !== false && /^https?:/i.test(reqUrl) && dangerousSitesStore.isDangerous(hostOf(reqUrl))) {
            loadErrorStore.set(tabId, { kind: 'dangerous', url: reqUrl })
            if (isActive) tabStore.clearSwitchLoading()
            return false
          }
          // HTTPS by default: load an http:// page over https://, falling back if that fails
          if (browserPrefsStore.prefs.httpsUpgrade !== false && request.isTopFrame !== false) {
            const upgraded = httpsFor(reqUrl)
            if (upgraded) {
              noteUpgrade(tabId, reqUrl, upgraded)
              setTimeout(() => tabStore.updateTab(tabId, { url: upgraded }), 0)
              return false
            }
          }
          if (navigationType === 'click') {
            const fileExtPattern =
              /\.(pdf|zip|gz|tar|rar|7z|doc|docx|xls|xlsx|ppt|pptx|csv|mp3|mp4|avi|mov|dmg|exe|apk|ipa)(\?|$)/i
            if (fileExtPattern.test(reqUrl)) {
              handleUrlDownload(reqUrl).catch(() => {})
              return false
            }
          }
          return true
        }}
        // Without this, RNCWebView falls back to loadRequest on the SAME WebView
        // for target="_blank"/window.open — clobbering the current page. Open a
        // new tab instead (the native side cancels the in-place nav, preserving
        // this tab). Active-only so a backgrounded warm tab can't spawn tabs.
        onOpenWindow={(event: any) => {
          const targetUrl = event?.nativeEvent?.targetUrl
          // joins this tab's group, and stays private when this tab is
          if (isActive && targetUrl) tabStore.newTabFromOpener(targetUrl, tabId)
        }}
        androidLayerType="hardware"
        androidHardwareAccelerationDisabled={false}
        onError={(e: any) => {
          e.preventDefault()
          loadCoverStore.hide(tabId)
          if (isActive) tabStore.clearSwitchLoading()
          const tab = getTab()
          if (e.nativeEvent?.url?.includes('favicon.ico') && tab?.url === kNEW_TAB_URL) return
          const code = e.nativeEvent?.code
          // the dangerous-site warning stays: stopping that load reports an error too
          if (loadErrorStore.byTab[tabId]?.kind === 'dangerous') return
          // a native error screen (components/browser/ErrorPage) replaces the old injected HTML page;
          // -999 is a cancelled load (the person moved on), not a failure
          // Android reports a top-level certificate failure as a small positive SslError
          // code with an "SSL error:" description rather than a negative network code
          const sslError = /^SSL error/i.test(String(e.nativeEvent?.description ?? ''))
          if (typeof code === 'number' && ((code < 0 && code !== -999) || sslError)) {
            // an upgraded http:// page with no working https: go back to http:// quietly
            const httpUrl = fallbackAfterError(
              tabId,
              Platform.OS === 'android' ? e.nativeEvent?.url : loadingUrl.current || e.nativeEvent?.url
            )
            if (httpUrl) {
              tabStore.updateTab(tabId, { url: httpUrl })
              return
            }
            // Android reports the failing address; iOS reports the previous page, so use the
            // address its load started with
            const failedUrl =
              (Platform.OS === 'android' ? e.nativeEvent?.url : loadingUrl.current) ||
              e.nativeEvent?.url ||
              tab?.url ||
              ''
            loadErrorStore.set(tabId, { kind: sslError ? 'insecure' : errorKind(code), url: failedUrl })
            tabStore.dumpThumbnail(tabId)
            // the tab would otherwise keep the previous page's title
            if (failedUrl) tabStore.updateTab(tabId, { title: hostOf(failedUrl) || failedUrl })
          }
        }}
        onLoadStart={(e: any) => {
          // the address this load is for: on iOS a failed load reports the previous page's URL
          const startUrl = e?.nativeEvent?.url || ''
          // Android loads typed addresses without asking first: stop a listed site here
          if (/^https?:/i.test(startUrl) && dangerousSitesStore.isDangerous(hostOf(startUrl))) {
            webviewRef.current?.stopLoading()
            loadErrorStore.set(tabId, { kind: 'dangerous', url: startUrl })
            return
          }
          // tracker blocking: attach the compiled rules to this web view if it's new
          applyContentRules()
          // Android: passkeys and password autofill through the user's password manager
          applyWebCredentials()
          // Android loads its own error page for the failed address (another load start):
          // keep the error then. Try again clears it explicitly.
          const current = loadErrorStore.byTab[tabId]
          if (current && startUrl && current.url.replace(/\/$/, '') === startUrl.replace(/\/$/, '')) return
          loadingUrl.current = startUrl
          loadErrorStore.clear(tabId)
        }}
        onContentProcessDidTerminate={() => recoverTerminatedProcess('iOS WebContent process terminated')}
        // Brave-style chrome: scrolling down shrinks it to the site label,
        // scrolling up (or reaching the top or bottom of the page) restores it.
        onScroll={(event: any) => {
          if (!isActive) return
          const { contentOffset, contentSize, layoutMeasurement } = event.nativeEvent ?? {}
          const y = contentOffset?.y ?? 0
          const last = lastScrollY.current
          lastScrollY.current = y
          const atBottom = contentSize && layoutMeasurement && y + layoutMeasurement.height >= contentSize.height - 8
          if (y <= 0 || atBottom) {
            scrollAnchorY.current = y
            return uiStore.setChromeCompact(false)
          }
          // distance travelled since the scroll last changed direction, so a slow,
          // steady scroll (many small events) counts as much as a flick
          const dy = y - last
          if (Math.sign(dy) !== Math.sign(y - scrollAnchorY.current)) scrollAnchorY.current = last
          const travelled = y - scrollAnchorY.current
          if (travelled > 36 && y > 80) uiStore.setChromeCompact(true)
          else if (travelled < -36) uiStore.setChromeCompact(false)
        }}
        onRenderProcessGone={(event: any) =>
          recoverTerminatedProcess(
            event.nativeEvent?.didCrash ? 'Android WebView renderer crashed' : 'Android WebView renderer exited'
          )
        }
        onHttpError={(e: any) => {
          const tab = getTab()
          if (e.nativeEvent?.url?.includes('favicon.ico') && tab?.url === kNEW_TAB_URL) return
          const status = e.nativeEvent?.statusCode || 404
          const url = e.nativeEvent?.url || ''
          if (status === 402 && paymentHandlerRef.current) {
            if (paymentInFlightUrl.current === url) return
            paymentInFlightUrl.current = url
            if (webviewRef.current) {
              webviewRef.current.injectJavaScript(
                `document.open();document.write(\`${escapeForTemplateLiteral(paymentLoadingPage)}\`);document.close();`
              )
            }
            paymentHandlerRef.current
              .handle402(url, 402, e.nativeEvent.headers || {})
              .then((html: string | null) => {
                if (html && webviewRef.current) {
                  webviewRef.current.injectJavaScript(
                    `document.open();document.write(\`${escapeForTemplateLiteral(html)}\`);document.close();`
                  )
                } else if (webviewRef.current) {
                  const fallback = getErrorPage(402)
                  webviewRef.current.injectJavaScript(
                    `document.open();document.write(\`${escapeForTemplateLiteral(fallback)}\`);document.close();`
                  )
                }
              })
              .catch(() => {
                if (webviewRef.current) {
                  const fallback = getErrorPage(402)
                  webviewRef.current.injectJavaScript(
                    `document.open();document.write(\`${escapeForTemplateLiteral(fallback)}\`);document.close();`
                  )
                }
              })
              .finally(() => {
                paymentInFlightUrl.current = null
              })
          } else if (webviewRef.current) {
            if (status === 403) return
            const fallback = getErrorPage(status)
            webviewRef.current.injectJavaScript(
              `document.open();document.write(\`${escapeForTemplateLiteral(fallback)}\`);document.close();`
            )
          }
        }}
        onLoadProgress={({ nativeEvent }: any) => {
          if (!isActive) return
          // most of the page is in: lift the cover where no paint signal comes (iOS web2 mode).
          // Not on Android, where a failed load also reaches 100% (its own error page).
          if (Platform.OS === 'ios' && nativeEvent.progress >= 0.85) {
            tabStore.clearSwitchLoading()
            loadCoverStore.hide(tabId)
          }
          const next = nativeEvent.progress * 0.9
          if (next > loadProgress.value) loadProgress.value = withTiming(next, { duration: durations.quick })
        }}
        onLoadEnd={(event: any) => {
          // a finished load settles any https upgrade (a failure was handled in onError first)
          clearUpgrade(tabId, event?.nativeEvent?.url ?? '')
          // iOS has no textZoom: apply the site's text size to each page as it loads.
          if (textZoom !== DEFAULT_TEXT_SIZE || Platform.OS === 'ios') applyTextSize(webviewRef.current, textZoom, event?.nativeEvent?.url ?? uri)
          // Android reports a failed load as finished first and the error just after (react-native-
          // webview's order). Lifting the cover here would show Android's own error page in between,
          // so wait a beat: an error by then keeps it until our error screen is up (onError).
          liftLoadCover(tabId, event?.nativeEvent?.url ?? '')
          // Only the active tab's first paint should clear the switch overlay —
          // a warm background tab finishing a late load must not dismiss it.
          if (isActive) {
            // the same beat as the load cover above: an error keeps the skeleton until onError
            if (Platform.OS === 'android') {
              setTimeout(() => {
                if (!loadErrorStore.byTab[tabId]) tabStore.clearSwitchLoading()
              }, 120)
            } else {
              tabStore.clearSwitchLoading()
            }
            // Active page painted — let the shell mount the deferred warm hosts.
            onActivePainted?.()
          }
          if (isActive && loadProgress.value > 0) {
            loadProgress.value = withSequence(
              withTiming(1, { duration: durations.instant }),
              withDelay(300, withTiming(0, { duration: 0 }))
            )
          }
          if (paymentInFlightUrl.current) return
          // Only the ACTIVE tab drives nav-state (url/history/saveTabs). On cold
          // start the warm pool mounts several background WebViews that each fire
          // onLoadEnd; running the full handler (history recompute + saveTabs +
          // log) for every one floods the JS thread while the wallet is building
          // and the active tab is trying to paint. Background tabs keep their
          // persisted sourceUrl; their nav-state updates when they become active.
          if (isActive) {
            tabStore.handleNavigationStateChange(tabId, {
              ...(event.nativeEvent ?? event),
              loading: false
            })
          } else {
            // ...but a background tab still takes its page's title, cheaply, so the tabs
            // screen doesn't call a loaded page "New Tab"
            const native = event.nativeEvent ?? event
            tabStore.setLoadedTitle(tabId, native?.title, native?.url)
          }
        }}
        javaScriptEnabled
        domStorageEnabled
        allowsBackForwardNavigationGestures
        pullToRefreshEnabled
        allowsLinkPreview
        automaticallyAdjustContentInsets={false}
        contentInsetAdjustmentBehavior="never"
        scrollIndicatorInsets={webviewScrollIndicatorInsets}
        containerStyle={webviewContainerStyle}
        style={webviewStyle}
      />
    </Animated.View>
  )
})


/* -------------------------------------------------------------------------- */
/*                                  BROWSER                                   */
/* -------------------------------------------------------------------------- */

/**
 * Isolated manifest/PWA-redirect watcher. It reads the active tab's churny
 * `isLoading` (plus id/url) so the SUBSCRIPTION lives here, not in Browser — a
 * streaming page that toggles isLoading on every nav-state tick would otherwise
 * re-render the entire Browser tree (and starve the JS thread when the menu
 * popover is opening). Renders nothing.
 */
const ManifestWatcher = observer(function ManifestWatcher({ onRedirect }: { onRedirect: (startUrl: string) => void }) {
  const { fetchManifest, getStartUrl, shouldRedirectToStartUrl } = useWebAppManifest()
  const activeTab = tabStore.activeTab
  const tabId = activeTab?.id
  const tabUrl = activeTab?.url
  const isLoading = activeTab?.isLoading

  useEffect(() => {
    if (tabId === undefined || !tabUrl) return
    let isCancelled = false

    const handleManifest = async () => {
      const currentUrl = tabUrl
      if (currentUrl === kNEW_TAB_URL || !currentUrl.startsWith('http') || isLoading) return
      if (isCancelled) return
      try {
        const manifestData = await fetchManifest(currentUrl)
        if (isCancelled) return
        if (manifestData && shouldRedirectToStartUrl(manifestData, currentUrl)) {
          onRedirect(getStartUrl(manifestData, currentUrl))
        }
      } catch {}
    }

    const timeoutId = setTimeout(() => {
      if (!isLoading && tabUrl !== kNEW_TAB_URL && tabUrl.startsWith('http')) {
        // Defer manifest probing until chrome interactions settle — the fetch
        // + JSON parse on the JS thread was competing with tab-switch taps.
        InteractionManager.runAfterInteractions(() => {
          if (!isCancelled) handleManifest()
        })
      }
    }, 1000)

    return () => {
      isCancelled = true
      clearTimeout(timeoutId)
    }
  }, [tabId, isLoading, tabUrl, fetchManifest, getStartUrl, shouldRedirectToStartUrl, onRedirect])

  return null
})

const Browser = observer(function Browser() {
  useRenderCount('Browser') // dev-only: logs a re-render storm; zero-cost in prod
  /* --------------------------- theme / basic hooks -------------------------- */
  const { isDark, colors } = useTheme()
  const insets = useSafeAreaInsets()
  const { t, i18n } = useTranslation()
  const { isWeb2Mode } = useBrowserMode()
  const sheet = useSheet()
  // "App settings" in a profile's settings opens this screen's settings sheet
  useEffect(() => listenForAppSettings(() => sheet.push('settings')), [sheet])

  // Safe bottom inset: on Android, enforce a minimum to keep UI above OS nav bar
  // even when safe-area-context reports 0 on some devices
  const bottomInset = safeBottomInset(insets.bottom)

  const webviewContainerRef = useRef<View>(null)
  const thumbnailCaptureTimer = useRef<ReturnType<typeof setTimeout> | null>(null)

  useEffect(() => {
    tabStore.initializeTabs().then(() => {
      const ids = tabStore.tabs.map(t => t.id)
      cleanupOrphanedThumbnails(ids)
      // Validate persisted thumbnail URIs still exist on disk
      for (const tab of tabStore.tabs) {
        if (tab.thumbnailUri && !thumbnailExists(tab.thumbnailUri)) {
          tab.thumbnailUri = undefined
        }
      }
    })
    cleanupDownloadsCache()
    // the phishing list: load it, and refresh it in the background when it's a week old
    void dangerousSitesStore.start()
  }, [])

  /* ----------------------------- language headers ----------------------------- */
  const getAcceptLanguageHeader = useCallback(() => {
    const languageMap: Record<string, string> = {
      en: 'en-US,en;q=0.9',
      zh: 'zh-CN,zh;q=0.9,en;q=0.8',
      es: 'es-ES,es;q=0.9,en;q=0.8',
      hi: 'hi-IN,hi;q=0.9,en;q=0.8',
      fr: 'fr-FR,fr;q=0.9,en;q=0.8',
      ar: 'ar-SA,ar;q=0.9,en;q=0.8',
      pt: 'pt-BR,pt;q=0.9,en;q=0.8',
      bn: 'bn-BD,bn;q=0.9,en;q=0.8',
      ru: 'ru-RU,ru;q=0.9,en;q=0.8',
      id: 'id-ID,id;q=0.9,en;q=0.8'
    }
    const currentLanguage = i18n.language || 'en'
    return languageMap[currentLanguage] || 'en-US,en;q=0.9'
  }, [i18n.language])

  /* ----------------------------- wallet context ----------------------------- */
  const { managers, walletBuilding } = useWalletManagers()
  // The wallet's start can wait on its key unlock (a fingerprint prompt that was dismissed), which
  // may never finish. Pages wait for it at most WALLET_WAIT_MS, then load without it; a wallet
  // request in the meantime goes to the wallet's unlock screen.
  const [walletWaitOver, setWalletWaitOver] = useState(false)
  useEffect(() => {
    if (!walletBuilding) {
      setWalletWaitOver(false)
      return
    }
    const t = setTimeout(() => setWalletWaitOver(true), WALLET_WAIT_MS)
    return () => clearTimeout(t)
  }, [walletBuilding])
  const [wallet, setWallet] = useState<WalletInterface | undefined>()
  // Fed into the document-start script so pages get getVersion answered in the
  // page (see utils/webview/documentStartScript.ts). Undefined until the wallet
  // exists, which also disables the shortcut in Web2 mode and before setup.
  const [walletVersion, setWalletVersion] = useState<string | undefined>()
  useEffect(() => {
    if (!wallet) {
      // No wallet yet: on Android pages still get the bridge (a request sets the wallet up), and
      // @bsv/sdk's discovery gives each probe one second, so getVersion has to be answered now,
      // not after a setup with a fingerprint prompt. It's the version the wallet will report.
      setWalletVersion(Platform.OS === 'android' ? WALLET_VERSION_BEFORE_SETUP : undefined)
      return
    }
    let cancelled = false
    wallet
      .getVersion({})
      .then(result => {
        if (!cancelled) setWalletVersion(result.version)
      })
      .catch(() => {
        if (!cancelled) setWalletVersion(undefined)
      })
    return () => {
      cancelled = true
    }
  }, [wallet])
  const paymentHandlerRef = useRef<any>(null)
  const paymentInFlightUrl = useRef<string | null>(null)
  useEffect(() => {
    if (!isWeb2Mode && managers?.walletManager?.authenticated) {
      // Guard the wallet exposed to in-tab pages: privileged (vault) ops are
      // admin-only, so a page cannot enumerate or spend vault funds. The 402
      // payment handler keeps the raw manager — it only does non-privileged
      // createAction/signAction, which the guard passes through anyway.
      // capWalletArgs sits OUTSIDE the vault guard so an oversize payload is
      // refused before it can cost a permission prompt or a storage touch. See
      // services/capWalletArgs.ts for why the cap cannot live any lower.
      // Wrap the permissions manager, as the toolbox's own screens do: the
      // guard's vault-inventory scan runs as the admin originator, which the
      // walletManager refuses from any caller, so wrapping it denied every
      // page's createAction. The toolbox has already guarded this object, so
      // the call below returns its existing proxy. Pages get the tier's limits
      // with the unlocking-script caps at the aggregate, so a covenant witness
      // that carries data fits: see utils/pageWalletArgLimits.ts.
      setWallet(
        capWalletArgs(
          guardVaultAccess(managers.permissionsManager as any, ADMIN_ORIGINATOR),
          pageWalletArgLimits(getDeviceTier())
        )
      )
      paymentHandlerRef.current = getPaymentHandler(managers.walletManager)
    } else if (isWeb2Mode) {
      setWallet(undefined)
      paymentHandlerRef.current = null
    }
  }, [managers, isWeb2Mode])

  /* ---------------------------- storage helpers ----------------------------- */
  const { getItem, setItem, createMnemonic, hasStoredIdentity, unlock: unlockWalletKey } = useLocalStorage()
  const { buildWalletFromMnemonic } = useWallet()

  /*
   * A site's wallet request while there's no running wallet stays in the browser: the request
   * waits here, the wallet starts (asking to unlock its key if a prompt was dismissed) or, with
   * none on the phone yet, is created on the spot, and then the request carries on. Nothing
   * leaves for the wallet screen. A start that fails, or takes more than WALLET_START_MS,
   * answers the waiting requests with an error.
   */
  const waitingWalletCalls = useRef<{ tabId: number; data: string; url: string }[]>([])
  const startingWallet = useRef(false)
  const handleMessageRef = useRef<((tabId: number, data: string, url: string) => Promise<void>) | null>(null)

  const failWaitingWalletCalls = useCallback((reason: string) => {
    const calls = waitingWalletCalls.current
    waitingWalletCalls.current = []
    for (const c of calls) {
      const tab = tabStore.tabs.find(tb => tb.id === c.tabId)
      let id: string | undefined
      try {
        id = JSON.parse(c.data)?.id
      } catch {}
      if (!tab?.webviewRef?.current || !id) continue
      const frame = resolveWalletFrameIdentity(c.url, tab.url)
      tab.webviewRef.current.injectJavaScript(
        buildWalletResponseScript(buildWalletErrorEnvelope(id, reason), frame?.responseOrigin)
      )
    }
  }, [])

  const startWalletForSite = useCallback(async (alreadyStarting: boolean) => {
    if (startingWallet.current) return
    startingWallet.current = true
    const giveUp = setTimeout(() => failWaitingWalletCalls('Wallet did not start'), WALLET_START_MS)
    if (alreadyStarting) {
      // the wallet is already starting: wait for it (the effect below), or give up at WALLET_START_MS
      setTimeout(() => {
        startingWallet.current = false
      }, WALLET_START_MS)
      return
    }
    try {
      if (await hasStoredIdentity()) {
        // a wallet is stored but didn't start: its key stays locked after a dismissed prompt
        if (!isUnlocked() && (await unlockWalletKey()).status !== 'unlocked') {
          failWaitingWalletCalls('Wallet is locked')
          return
        }
        await buildWalletFromMnemonic()
      } else {
        // no wallet on the phone yet: make one now, as the wallet's first Pay or Get paid does
        showToast(t('wallet_setting_up_for_site'))
        const created = generateMnemonicWallet()
        if (!(await createMnemonic(created.mnemonic))) {
          failWaitingWalletCalls('Wallet was not set up')
          return
        }
        try {
          await backupAttestation.markPending(created.identityKey)
        } catch {}
        await buildWalletFromMnemonic(created.mnemonic)
      }
    } catch {
      failWaitingWalletCalls('Wallet did not start')
    } finally {
      clearTimeout(giveUp)
      startingWallet.current = false
    }
  }, [hasStoredIdentity, unlockWalletKey, buildWalletFromMnemonic, createMnemonic, failWaitingWalletCalls, t])

  // the wallet is up: the waiting requests carry on, as if they had just arrived
  useEffect(() => {
    if (!wallet || waitingWalletCalls.current.length === 0) return
    const calls = waitingWalletCalls.current
    waitingWalletCalls.current = []
    // after this render's effects, so the handler that sees the wallet is the one that runs
    const timer = setTimeout(() => {
      for (const c of calls) void handleMessageRef.current?.(c.tabId, c.data, c.url)
    }, 0)
    return () => clearTimeout(timer)
  }, [wallet])

  /* -------------------------------- history -------------------------------- */
  const {
    history,
    pushHistory,
    removeHistoryItem,
    restoreHistoryEntries,
    clearHistory: clearHistoryOnly,
    clearHistorySince: clearHistorySinceOnly,
    removeHistoryEntries
  } = useHistory(getItem, setItem)
  const clearHistorySince = useCallback(
    async (since: number) => {
      await clearHistorySinceOnly(since)
      paymentHandlerRef.current?.clearCache()
    },
    [clearHistorySinceOnly]
  )
  const clearHistory = useCallback(async () => {
    await clearHistoryOnly()
    paymentHandlerRef.current?.clearCache()
  }, [clearHistoryOnly])

  /* -------------------------------- bookmarks ------------------------------- */
  const [homepageUrl, setHomepageUrlState] = useState(DEFAULT_HOMEPAGE_URL)

  useEffect(() => {
    const load = async () => {
      try {
        const storedHomepage = await getItem('homepageUrl')
        if (storedHomepage) setHomepageUrlState(storedHomepage)
      } catch {}
    }
    load()
  }, [getItem])

  const addBookmark = useCallback((title: string, url: string) => {
    if (url && url !== kNEW_TAB_URL && isValidUrl(url) && !url.includes('about:blank')) {
      bookmarkStore.addBookmark(title, url)
    }
  }, [])

  /* ---------------------------------- tabs --------------------------------- */
  const activeTab = tabStore.activeTab

  const captureActiveThumbnail = useCallback(async () => {
    // the home page (new tab or default homepage) is drawn natively in the tab grid
    if (!activeTab || activeTab.url === kNEW_TAB_URL || isDefaultHomepage(activeTab.url)) return
    // a failed load would capture the platform's error text, not a page
    if (loadErrorStore.byTab[activeTab.id]) return
    // A private tab leaves no picture of itself on disk.
    if (activeTab.isPrivate) return
    // Defer the captureRef rasterization until the JS thread is idle so it never
    // competes with chrome animations or active page scrolls. The thumbnail is
    // only consumed when the tabs grid is opened or on backgrounding, so a few
    // hundred ms of latency is invisible to the user.
    await new Promise<void>(resolve => InteractionManager.runAfterInteractions(() => resolve()))
    // Snapshot the live url BEFORE the await chain so we tag the thumbnail with
    // the host that was actually on screen, not wherever the tab navigated to
    // mid-capture.
    const capturedHost = hostOf(activeTab.url)
    const uri = await captureThumbnail(webviewContainerRef, activeTab.id)
    if (uri) tabStore.setThumbnail(activeTab.id, uri, capturedHost)
  }, [activeTab])

  // Recapture policy: only the ACTIVE tab can be snapshotted (its container holds
  // the capture ref). While a tab stays on one host the existing thumbnail is
  // fine; when the host changes the old snapshot is wrong, so dump it and grab a
  // fresh one after the new page settles. Same-host in-page navigation (SPA
  // routes, fragments) is intentionally ignored — no churn.
  useEffect(() => {
    // the home page (new tab or default homepage) is drawn natively in the tab grid
    if (!activeTab || activeTab.url === kNEW_TAB_URL || isDefaultHomepage(activeTab.url)) return
    const host = hostOf(activeTab.url)
    if (!host || host === activeTab.thumbnailHost) return
    // Host changed → drop the stale snapshot, then recapture once the page paints.
    tabStore.dumpThumbnail(activeTab.id)
    if (thumbnailCaptureTimer.current) clearTimeout(thumbnailCaptureTimer.current)
    thumbnailCaptureTimer.current = setTimeout(() => {
      thumbnailCaptureTimer.current = null
      captureActiveThumbnail()
    }, 1200)
    return () => {
      if (thumbnailCaptureTimer.current) {
        clearTimeout(thumbnailCaptureTimer.current)
        thumbnailCaptureTimer.current = null
      }
    }
  }, [activeTab, activeTab?.url, activeTab?.thumbnailHost, captureActiveThumbnail])

  // iOS memory hygiene: on backgrounding capture the current tab thumbnail so the
  // user sees an up-to-date snapshot on return, and on memoryWarning purge inactive
  // tab WebView caches. Without this the app accumulates view-shot files and
  // unbounded WK caches until the OS terminates the process.
  useMemoryHygiene({
    onBackground: () => {
      captureActiveThumbnail()
      // Force any pending debounced tab persist to disk before the OS can
      // suspend/kill us, so state is never lost on a cold kill within the
      // saveTabs() debounce window.
      tabStore.flushTabs().catch(() => {})
    },
    onMemoryWarning: () => {
      tabStore.purgeInactiveTabResources()
    }
  })

  /* -------------------------- ui / animation state -------------------------- */
  // The entire nav-chrome subsystem (address state, popovers, collapse/glass,
  // find-in-page, gesture animation) now lives in <AddressBar/>. Browser keeps
  // only the shell-level flags it still owns and reads the two cross-cutting
  // booleans (addressFocused, addressBarAtTop) from uiStore as an observer.

  // Imperative handle into AddressBar so the new-tab / homepage lifecycle
  // effects below — which read tabStore + persisted homepageUrl and naturally
  // live here — can still focus/select the address input (whose ref + editing
  // flag are owned by AddressBar).
  const addressBarRef = useRef<AddressBarHandle>(null)

  const [showTabsView, setShowTabsView] = useState(false)

  // Page-load progress bar: 0 = idle/hidden, 0..0.9 = loading, 1 = done (fades
  // out). Webview load events set it (WebViewHost); passed to AddressBar for the
  // LoadProgressBar render.
  const loadProgress = useSharedValue(0)

  // Android pull to refresh (iOS uses the WebView's native control): finger
  // travel reported by the page script, and whether a reload is under way.
  const pullDistance = useSharedValue(0)
  const [pullRefreshing, setPullRefreshing] = useState(false)
  const pullTimer = useRef<ReturnType<typeof setTimeout> | null>(null)
  const endPullRefresh = useCallback(() => {
    if (pullTimer.current) clearTimeout(pullTimer.current)
    pullTimer.current = null
    setPullRefreshing(false)
    pullDistance.set(withTiming(0, { duration: 220 }))
  }, [pullDistance])
  const startPullRefresh = useCallback(() => {
    setPullRefreshing(true)
    pullDistance.set(withTiming(PULL_REFRESH_THRESHOLD, { duration: 160 }))
    // a page that never reports its load ending still lets go of the spinner
    if (pullTimer.current) clearTimeout(pullTimer.current)
    pullTimer.current = setTimeout(endPullRefresh, 8000)
  }, [pullDistance, endPullRefresh])

  const [isFullscreen, setIsFullscreen] = useState(false)
  // Stable identity so passing it to the memoized WebViewHost doesn't break memo.
  const onExitFullscreen = useCallback(() => setIsFullscreen(false), [])
  useEffect(() => setAppFullscreen(isFullscreen), [isFullscreen])
  // Keep playing in the background: the audio session, the notification's Pause, closed tabs
  useEffect(() => {
    const stop = startBackgroundMedia()
    const offPref = reaction(
      () => browserPrefsStore.prefs.backgroundPlay,
      () => applyBackgroundPlayPref()
    )
    const offTabs = reaction(
      () => tabStore.tabs.map(t => t.id),
      ids => syncMediaTabs(ids)
    )
    return () => {
      stop()
      offPref()
      offTabs()
    }
  }, [])

  // Deliberately NO close-sheet-on-focus here. Returning to Browser is not by
  // itself a reason to dismiss the wallet menu: back-chevron and swipe-back from
  // a pushed route (transactions, payments, …) mean "I'm switching menu section",
  // and closing the sheet forces the user to reopen and re-navigate every time.
  //
  // A focus effect cannot tell those apart from a real page load, because
  // `handleExplorerLink` also ends in `router.back()` — focus looks identical.
  // So closing is the job of whoever loads a URL: any screen that hands a URL to
  // the browser calls `sheet.close()` itself (see app/transactions.tsx). Plain
  // back-navigation leaves the menu exactly as the user left it.
  // (The menu-popover close + glass remount on focus live in AddressBar.)

  // The browser's bars: the web view sits between them (never under them, or a site's own fixed
  // bottom bar can't be reached) and grows into the room when they shrink to the slim strip.
  // Reads the address-bar position from uiStore (single source of truth, mirrored by the
  // animation hook).
  const chrome = chromeInsets({
    safeBottom: safeBottomInset(insets.bottom),
    atTop: uiStore.addressBarAtTop,
    compact: uiStore.chromeCompact && !uiStore.addressFocused && activeTab?.url !== kNEW_TAB_URL,
    fullscreen: isFullscreen
  })
  const bottomReservedHeight = chrome.bottom

  // Keep scroll bars visible around the floating chrome without changing the
  // webpage viewport or injecting layout styles into the document.
  // The page sits between the bars (WebViewHost's container), so its scroll bars need no insets
  const webviewScrollIndicatorInsets = useMemo(() => ({ top: 0, bottom: 0, left: 0, right: 0 }), [])
  const webviewContainerStyle = useMemo(() => ({ backgroundColor: isDark ? '#000' : '#fff' }), [isDark])
  const webviewStyle = useMemo(() => ({ flex: 1 }), [])

  const activeCameraStreams = useRef<Set<string>>(new Set())
  const historyDebounceTimer = useRef<ReturnType<typeof setTimeout> | null>(null)
  useEffect(() => {
    return () => {
      if (historyDebounceTimer.current) clearTimeout(historyDebounceTimer.current)
      if (thumbnailCaptureTimer.current) clearTimeout(thumbnailCaptureTimer.current)
    }
  }, [])

  /* -------------------------------- permissions ----------------------------- */
  const domainForUrl = useCallback((u: string): string => {
    try {
      if (u === kNEW_TAB_URL) return ''
      const { hostname } = new URL(u)
      return hostname
    } catch {
      return u
    }
  }, [])

  const {
    permissionModalVisible,
    pendingPermission,
    pendingDomain,
    permissionsDeniedForCurrentDomain,
    onDecision,
    handlePermissionChange,
    permissionRouterConfig
  } = usePermissions(activeTab, domainForUrl)

  /* -------------------------------------------------------------------------- */
  /*                                INITIAL SETUP                               */
  /* -------------------------------------------------------------------------- */

  // Safety: ensure at least one tab
  useEffect(() => {
    if (tabStore.isInitialized && !activeTab) {
      tabStore.newTab()
      Keyboard.dismiss()
      uiStore.setAddressFocused(false)
    }
  }, [activeTab])

  // When true, the next blank tab will skip homepage navigation (e.g. user explicitly opened new tab)
  const skipHomepageOnce = useRef(false)

  // When true, focus and highlight the address bar after the next homepage navigation
  const focusAddressBarOnNewTab = useRef(false)

  // The tab ID of a tab opened via the new tab button that can be "cancelled" (closed to go back)
  const cancelableNewTabId = useRef<number | null>(null)

  // Tabs whose last load was cancelled by the user. A cancelled provisional
  // navigation never commits, so the WKWebView's own URL still points at the
  // PREVIOUS document (about:blank on a fresh tab) while tab.url holds the
  // target the user actually wanted. Native reload() would re-show the stale
  // document — the refresh button must re-navigate to tab.url instead.
  // Written/read by AddressBar's cancel/reload handlers; cleared here in
  // handleNavStateChange (the WebView event source) the moment a new load starts.
  const cancelledLoadTabIds = useRef<Set<number>>(new Set())

  // Reset progress bar on tab switch so stale progress from the old tab never bleeds into the new one.
  useEffect(() => {
    loadProgress.value = 0
  }, [activeTab?.id]) // eslint-disable-line react-hooks/exhaustive-deps

  // Navigate to homepage whenever a blank tab becomes active
  useEffect(() => {
    if (!activeTab || activeTab.url !== kNEW_TAB_URL) return
    if (skipHomepageOnce.current) {
      skipHomepageOnce.current = false
      return
    }
    // Like Brave on Android, a new tab opens on the start page; Settings → Type in new tabs
    // brings back the keyboard-first new tab.
    const shouldFocusAddressBar = focusAddressBarOnNewTab.current && browserPrefsStore.prefs.typeOnNewTab
    focusAddressBarOnNewTab.current = false
    ;(async () => {
      const stored = await getItem('homepageUrl')
      const url = stored || DEFAULT_HOMEPAGE_URL
      if (url && url !== kNEW_TAB_URL && url !== 'about:blank') {
        // Navigating the tab updates tab.url; AddressBar's url-sync reflects it
        // into the input (no direct setAddressText needed across the boundary).
        tabStore.updateTab(tabStore.activeTabId, { url })
        setHomepageUrlState(url)
        if (shouldFocusAddressBar) {
          // The input ref + editing flag live in AddressBar — go through its
          // imperative handle to focus and select the homepage URL.
          setTimeout(() => {
            addressBarRef.current?.beginEditing(url)
          }, 150)
        }
      }
    })()
  }, [activeTab?.id]) // eslint-disable-line react-hooks/exhaustive-deps

  // Settings → Private tabs: close them when leaving the app, or lock them
  // behind Face ID / Touch ID / passcode until the person comes back.
  const [privateLocked, setPrivateLocked] = useState(false)
  useEffect(() => {
    const sub = AppState.addEventListener('change', state => {
      const { closePrivateOnLeave, lockPrivateTabs } = browserPrefsStore.prefs
      const hasPrivate = tabStore.tabs.some(t => t.isPrivate)
      if (state === 'background' && hasPrivate) {
        if (closePrivateOnLeave) {
          for (const t of tabStore.tabs.filter(t => t.isPrivate)) tabStore.closeTab(t.id)
        } else if (lockPrivateTabs) {
          setPrivateLocked(true)
        }
      }
    })
    return () => sub.remove()
  }, [])
  // Through securityStore so the app-switcher cover knows a system prompt is up.
  const unlockPrivate = useCallback(async () => {
    if (securityStore.locked) return
    if (await securityStore.authenticate(t('private_unlock_prompt'))) setPrivateLocked(false)
  }, [t])
  useEffect(() => {
    if (privateLocked && tabStore.activeTab?.isPrivate && AppState.currentState === 'active') void unlockPrivate()
  }, [privateLocked, unlockPrivate])
  // Unlocking the whole app also unlocks private tabs: one Face ID, not two.
  useEffect(
    () =>
      reaction(
        () => securityStore.locked,
        locked => {
          if (!locked) setPrivateLocked(false)
        }
      ),
    []
  )

  // A new page or another tab always starts with the full chrome showing.
  useEffect(() => {
    uiStore.setChromeCompact(false)
  }, [activeTab?.id, activeTab?.url])

  // Auto-focus on new tab (only if still blank — homepage navigation may have kicked in).
  // Once per tab: Cancel must leave the person on the start page, not refocus the bar.
  const autoFocusedTabId = useRef<number | null>(null)
  useEffect(() => {
    if (!browserPrefsStore.prefs.typeOnNewTab) return
    if (activeTab && activeTab.url === kNEW_TAB_URL && !uiStore.addressFocused) {
      const tabId = activeTab.id
      if (autoFocusedTabId.current === tabId) return
      const timer = setTimeout(() => {
        if (tabStore.activeTab?.id === tabId && tabStore.activeTab?.url === kNEW_TAB_URL) {
          autoFocusedTabId.current = tabId
          addressBarRef.current?.focusInput()
        }
      }, 100)
      return () => clearTimeout(timer)
    }
  }, [activeTab, activeTab?.id, activeTab?.url, uiStore.addressFocused, browserPrefsStore.prefs.typeOnNewTab])

  // Ensure at least one tab exists; never leave the user on an empty browser.
  useEffect(() => {
    if (tabStore.tabs.length === 0 && tabStore.isInitialized) {
      tabStore.newTab()
      uiStore.setAddressFocused(false)
      Keyboard.dismiss()
    }
  }, [])

  /* -------------------------------------------------------------------------- */
  /*                                 UTILITIES                                  */
  /* -------------------------------------------------------------------------- */

  const updateActiveTab = useCallback((patch: Partial<Tab>) => {
    const raw = patch.url?.trim()
    if (raw) {
      if (!isValidUrl(raw)) {
        const candidate =
          raw.startsWith('http://') || raw.startsWith('https://') ? raw : `https://${raw.replace(/^\/+/, '')}`
        if (candidate !== raw && isValidUrl(candidate)) {
          patch.url = candidate
        } else if (raw !== kNEW_TAB_URL) {
          patch.url = kNEW_TAB_URL
        }
      }
    }
    tabStore.updateTab(tabStore.activeTabId, patch)
  }, [])

  /**
   * A navigation the person started (address bar, suggestion, history, retry): the load cover over
   * the active tab until the new page paints. Over a page you can see it holds that page, faded
   * (Chrome's and Safari's paint holding); over nothing (a new tab, the start page) it shows the
   * site's last snapshot or a skeleton. `navigate` also sends the page there itself (a retry,
   * where the tab's source hasn't changed).
   */
  const showLoadCover = useCallback((url: string, navigate = false) => {
    const tab = tabStore.activeTab
    if (!tab || !/^https?:\/\//i.test(url)) return
    const nothingToHold = tab.url === kNEW_TAB_URL || isDefaultHomepage(tab.url) || !tab.url.startsWith('http')
    loadCoverStore.show(tab.id, url, nothingToHold ? 'skeleton' : 'hold')
    if (navigate) {
      try {
        tab.webviewRef?.current?.injectJavaScript(buildLocationHrefScript(url))
      } catch {}
    }
  }, [])

  /** The cover's Stop, after a slow while: stop the load and show what's there */
  const stopActiveLoad = useCallback(() => {
    const tab = tabStore.activeTab
    try {
      tab?.webviewRef?.current?.stopLoading()
    } catch {}
    if (tab) tabStore.updateTab(tab.id, { isLoading: false })
    tabStore.clearSwitchLoading()
    loadCoverStore.hide()
    loadProgress.value = 0
  }, [loadProgress])

  const handleNewTab = useCallback(() => {
    focusAddressBarOnNewTab.current = true
    tabStore.newTab()
    cancelableNewTabId.current = tabStore.activeTabId
    setShowTabsView(false)
    // The menu popover (if the new tab was opened from it) closes itself inside
    // AddressBar via its dismiss wrapper, so no cross-boundary close is needed.
  }, [])

  const handleNewPrivateTab = useCallback(() => {
    focusAddressBarOnNewTab.current = true
    tabStore.newPrivateTab()
    cancelableNewTabId.current = tabStore.activeTabId
    setShowTabsView(false)
  }, [])

  // Development builds only: a handle for driving the browser from a debugger
  // session (scripted simulator testing without taps). Never present in release.
  useEffect(() => {
    if (!__DEV__) return
    ;(globalThis as any).__bsvTest = {
      tabStore,
      uiStore,
      bookmarkStore,
      appearanceStore: require('@/stores/appearanceStore').default,
      router,
      openSheet: (route: any) => sheet.push(route),
      closeSheet: () => sheet.close(),
      newTab: handleNewTab,
      newPrivateTab: handleNewPrivateTab,
      showTabs: (v: boolean) => setShowTabsView(v),
      focusAddress: () => addressBarRef.current?.focusInput(),
      navigate: (url: string) => updateActiveTab({ url }),
      // show the site-permission prompt without a page having to ask
      askPermission: (permission: string, domain = 'example.com') => {
        permissionRouterConfig.setPendingDomain(domain)
        permissionRouterConfig.setPendingPermission(permission as any)
        permissionRouterConfig.setPendingCallback(() => {})
        permissionRouterConfig.setPermissionModalVisible(true)
      }
    }
  }, [sheet, handleNewTab, handleNewPrivateTab, updateActiveTab, permissionRouterConfig])

  /* -------------------------------------------------------------------------- */
  /*                   iPad KEYBOARD SHORTCUTS + QUICK ACTIONS                  */
  /* -------------------------------------------------------------------------- */

  // Safari's shortcuts where there is one, so they're already in people's hands.
  const keyCommands = useMemo<KeyCommand[]>(
    () => [
      { id: 'new_tab', input: 't', title: t('new_tab') },
      { id: 'private_tab', input: 'n', modifiers: ['command', 'shift'], title: t('new_private_tab') },
      { id: 'close_tab', input: 'w', title: t('a11y_close_tab') },
      { id: 'reopen_tab', input: 't', modifiers: ['command', 'shift'], title: t('reopen_tab') },
      { id: 'address', input: 'l', title: t('a11y_address_bar') },
      { id: 'palette', input: 'k', title: t('palette_actions') },
      { id: 'find', input: 'f', title: t('find_in_page') },
      { id: 'reload', input: 'r', title: t('a11y_reload') },
      { id: 'back', input: '[', title: t('back') },
      { id: 'forward', input: ']', title: t('a11y_forward') },
      { id: 'tabs', input: '\\', modifiers: ['command', 'shift'], title: t('tabs') },
      { id: 'settings', input: ',', title: t('settings') },
      ...Array.from({ length: 9 }, (_, i) => ({
        id: `tab_${i + 1}`,
        input: String(i + 1),
        title: t('a11y_tab_number', { index: i + 1 })
      }))
    ],
    [t]
  )

  const onKeyCommand = useCallback(
    (id: string) => {
      const tab = tabStore.activeTab
      switch (id) {
        case 'new_tab':
          return handleNewTab()
        case 'private_tab':
          return handleNewPrivateTab()
        case 'close_tab':
          return tab ? closeTabWithUndo(tab) : undefined
        case 'reopen_tab':
          return void tabStore.reopenClosedTab(0)
        case 'address':
        case 'palette':
          return addressBarRef.current?.focusInput()
        case 'find':
          return addressBarRef.current?.openFindInPage()
        case 'reload':
          return tab?.webviewRef.current?.reload()
        case 'back':
          return tab ? tabStore.goBack(tab.id) : undefined
        case 'forward':
          return tab ? tabStore.goForward(tab.id) : undefined
        case 'tabs':
          return setShowTabsView(true)
        case 'settings':
          return sheet.push('settings')
        default:
          if (id.startsWith('tab_')) {
            // ⌘1…⌘8 pick that tab; ⌘9 is always the last tab, as in Safari
            const n = Number(id.slice(4))
            const target = n === 9 ? tabStore.tabs[tabStore.tabs.length - 1] : tabStore.tabs[n - 1]
            if (target) tabStore.setActiveTab(target.id)
          }
      }
    },
    [handleNewTab, handleNewPrivateTab, sheet]
  )

  // Home-screen quick actions (long-press the app icon) and the widget's buttons:
  // Pay, Get paid, Scan, Copy payment link (hooks/useQuickActions).
  useQuickActions()

  /* -------------------------------------------------------------------------- */
  /*                           WEBVIEW MESSAGE HANDLER                          */
  /* -------------------------------------------------------------------------- */

  const injectedJavaScript = useMemo(
    () => buildInjectedJavaScript({ isDev: __DEV__, forwardConsoleLogs: shouldForwardWebViewLogs() }),
    []
  )

  // Standalone blob download intercept — plain JS string injected before content loads.
  // Must NOT rely on the polyfill (different WKWebView content world on iOS).
  // Memoized (deps: []) so this multi-KB script string is built once per mount
  // instead of on every render.
  const downloadInterceptScript = useMemo(
    () => `(function(){
    if(window.__blobDL) return;
    window.__blobDL=true;
    var reg=new Map();
    window.__blobReg=reg;
    var oc=URL.createObjectURL;
    URL.createObjectURL=function(o){
      var u=oc.call(URL,o);
      if(o instanceof Blob) reg.set(u,o);
      return u;
    };
    try{Object.defineProperty(URL.createObjectURL,'toString',{value:function(){return'function createObjectURL() { [native code] }'},writable:false,configurable:false});Object.defineProperty(URL.createObjectURL,'name',{value:'createObjectURL',configurable:true})}catch(e){}
    try{window.__spoofNative&&window.__spoofNative(URL.createObjectURL,'createObjectURL')}catch(e){}
    var or=URL.revokeObjectURL;
    URL.revokeObjectURL=function(u){
      setTimeout(function(){reg.delete(u);},30000);
      return or.call(URL,u);
    };
    try{Object.defineProperty(URL.revokeObjectURL,'toString',{value:function(){return'function revokeObjectURL() { [native code] }'},writable:false,configurable:false});Object.defineProperty(URL.revokeObjectURL,'name',{value:'revokeObjectURL',configurable:true})}catch(e){}
    try{window.__spoofNative&&window.__spoofNative(URL.revokeObjectURL,'revokeObjectURL')}catch(e){}
    var origClick=HTMLElement.prototype.click;
    HTMLElement.prototype.click=function(){
      var el=this;
      if(el.tagName==='A'){
        var href=el.href;
        if(typeof href==='string'&&href.indexOf('blob:')===0){
          var blob=reg.get(href);
          if(blob){
            var fn=el.getAttribute('download')||null;
            var rd=new FileReader();
            rd.onloadend=function(){
              if(typeof rd.result!=='string')return;
              var b64=rd.result.split(',')[1]||'';
              window.ReactNativeWebView&&window.ReactNativeWebView.postMessage(JSON.stringify({
                type:'FILE_DOWNLOAD_BLOB',base64:b64,
                mimeType:blob.type||'application/octet-stream',filename:fn
              }));
            };
            rd.readAsDataURL(blob);
            return;
          }
        }
      }
      return origClick.call(this);
    };
    try{Object.defineProperty(HTMLElement.prototype.click,'toString',{value:function(){return'function click() { [native code] }'},writable:false,configurable:false})}catch(e){}
    try{window.__spoofNative&&window.__spoofNative(HTMLElement.prototype.click,'click')}catch(e){}
  })();true;`,
    []
  )

  // Built once per change of permission state instead of on every render. Previously
  // this multi-KB concat (CWI provider + polyfills + permission script) ran on all
  // ~500 renders during a browse session, feeding a fresh string into the WebView
  // each time and forcing the whole WebView subtree to reconcile.
  const injectedJSBefore = useMemo(
    () =>
      buildWalletDocumentStartScript(
        nativeSpoofSetup +
          '\n' +
          mediaSourcePolyfill +
          '\n' +
          downloadInterceptScript +
          '\n' +
          getPermissionScript(permissionsDeniedForCurrentDomain, pendingPermission),
        walletVersion
      ),
    [downloadInterceptScript, permissionsDeniedForCurrentDomain, pendingPermission, walletVersion]
  )

  const routeWebViewMessage = useMemo(
    () =>
      createWebViewMessageRouter({
        getActiveTab: () => tabStore.activeTab,
        domainForUrl,
        getPermissionState,
        ...permissionRouterConfig,
        activeCameraStreams,
        setIsFullscreen: (v: boolean) => setIsFullscreen(v)
      }),
    [domainForUrl, permissionRouterConfig]
  )

  /**
   * The async worker takes the two values it needs, never the event.
   *
   * A WebViewMessageEvent captured in an async closure is retained for the whole
   * duration of the call, and nativeEvent.data is the entire message JSON — a
   * measured 3.6-4.0x the payload size in Hermes string memory, held across
   * every await in a wallet operation. onWebViewMessage below destructures it in
   * a synchronous wrapper so the event becomes collectable immediately.
   */
  const openLinkInTab = useCallback((url: string, isPrivate: boolean) => {
    // a link opened from a page in a group joins the group
    tabStore.newTabFromOpener(url, tabStore.activeTabId, isPrivate)
    setShowTabsView(false)
  }, [])

  const handleMessage = useCallback(
    async (tabId: number, eventData: string, eventUrl: string) => {
      if (!activeTab) return
      // Warm background tabs stay mounted and their pages keep running; ignore
      // their messages so only the visible tab can drive wallet/CWI calls and
      // address-bar UI. (Their messages would also resolve against the wrong
      // origin/webviewRef.) A backgrounded page's call simply waits until the
      // user returns to it.
      if (tabId !== activeTab.id) return

      // Prefer the native source-frame URL (iframes keep their own origin).
      // WKWebView often reports about:blank/empty for main-frame script
      // messages; the tab URL is the fallback so getPublicKey still works.
      const frameIdentity = resolveWalletFrameIdentity(eventUrl, activeTab.url)

      // Accepts a bare description or a thrown error; the envelope is normalized
      // so the page-side SDK can always parse it (see utils/webview/walletEnvelope.ts).
      const sendErrorToWebView = (id: string, error: unknown) => {
        if (!activeTab?.webviewRef?.current) return
        activeTab.webviewRef.current.injectJavaScript(
          buildWalletResponseScript(buildWalletErrorEnvelope(id, error), frameIdentity?.responseOrigin)
        )
      }

      const sendResponseToWebView = (id: string, result: any) => {
        if (!activeTab?.webviewRef?.current) return
        const serialized = serializeWalletResponse(buildWalletSuccessEnvelope(id, result))
        if (responseTooLarge(serialized)) {
          console.warn(`[webview] refused an oversize wallet response: ${serialized.length} chars`)
          sendErrorToWebView(id, WALLET_RESPONSE_TOO_LARGE)
          return
        }
        activeTab.webviewRef.current.injectJavaScript(
          buildSerializedWalletResponseScript(serialized, frameIdentity?.responseOrigin)
        )
      }

      // Absolute ceiling BEFORE the parse. A damage limiter, not a fix: the
      // native side has already built ~4 bytes per JSON character by the time
      // this runs (see utils/webview/messageSizeCeiling.ts). What it prevents is
      // the second, larger allocation — JSON.parse materialising the arrays.
      if (messageTooLarge(eventData)) {
        console.warn(`[webview] dropped an oversize message: ${eventData.length} chars`)
        // Tell the page the call was refused; the SDK's connected substrate has
        // no timeout, so silence would leave the caller waiting forever.
        const id = sniffWalletRequestId(eventData)
        if (id) sendErrorToWebView(id, WALLET_REQUEST_TOO_LARGE)
        return
      }

      let msg
      const endParse = perf.mark('webview.message.parse')
      try {
        msg = normalizeWalletByteFields(JSON.parse(eventData))
      } catch {
        endParse()
        return
      }
      endParse()
      // Records frequency-per-type so a chatty page (e.g. CONSOLE flood) is
      // obvious in perf.dump(). Zero-cost in production.
      perf.measure(`webview.message:${msg?.type}`, 0)

      if (msg.type === 'E2E' && process.env.EXPO_PUBLIC_E2E === '1' && typeof msg.status === 'string') {
        noteE2E(msg.status)
        return
      }

      if (msg.type === 'FIND_IN_PAGE_RESULT') {
        // Find-in-page state lives in AddressBar; forward the result through its
        // imperative handle (the WebView message bridge stays in the shell).
        addressBarRef.current?.onFindInPageResult(msg.current ?? 0, msg.total ?? 0, !!msg.capped)
        return
      }

      if (msg.type === 'LINK_LONG_PRESS') {
        showLinkMenu({ href: msg.href ?? null, src: msg.src ?? null, text: msg.text ?? '' }, openLinkInTab)
        return
      }

      if (msg.type === 'PULL_REFRESH') {
        if (msg.phase === 'move') pullDistance.set(Math.max(0, Number(msg.d) || 0))
        else if (msg.phase === 'release') {
          startPullRefresh()
          activeTab.webviewRef.current?.reload()
        } else pullDistance.set(withTiming(0, { duration: 180 }))
        return
      }

      if (msg.type === 'DL_DEBUG') {
        console.warn('[DL_DEBUG]', msg.info)
        return
      }

      if (msg.type === 'CONSOLE') {
        // Relaying every page console.* call onto the RN JS thread is a major
        // jank source on chatty pages (each call serializes args + crosses the
        // bridge). Off by default; toggle via the dev menu when debugging a page.
        if (!shouldForwardWebViewLogs()) return
        const logPrefix = '[WebView]'
        switch (msg.method) {
          case 'log':
            console.log(logPrefix, ...msg.args)
            break
          case 'warn':
            console.warn(logPrefix, ...msg.args)
            break
          case 'error':
            console.error(logPrefix, ...msg.args)
            break
          case 'info':
            console.info(logPrefix, ...msg.args)
            break
          case 'debug':
            console.debug(logPrefix, ...msg.args)
            break
        }
        return
      }

      if (await routeWebViewMessage(msg)) return

      if (msg.call && (!wallet || isWeb2Mode)) {
        if (isWeb2Mode && Platform.OS === 'ios') {
          // iOS web2 mode has no wallet bridge (Apple Pay); a stray call gets an error
          if (msg.type === 'CWI' && msg.id) {
            sendErrorToWebView(msg.id, 'Wallet is disabled in Web2 mode')
          }
          return
        }
        // No running wallet: hold the request in the browser and start (or create) one.
        if (msg.type === 'CWI' && msg.id) {
          waitingWalletCalls.current.push({ tabId, data: eventData, url: eventUrl })
          void startWalletForSite(walletBuilding)
        }
        return
      }

      if (!frameIdentity) {
        if (msg.type === 'CWI' && msg.id) {
          sendErrorToWebView(msg.id, 'Unable to verify the wallet request origin')
        }
        return
      }
      const origin = frameIdentity.originator
      // so a permission or payment sheet for this site can warn about http://
      noteRequestOrigin(origin, frameIdentity.responseOrigin)
      let response: any

      // Yield to any in-flight interaction (Reanimated spring on the address bar,
      // sheet open animation, scroll gesture) before kicking off ECDSA / KeyDeriver
      // work. Heavy wallet ops awaited inline on the JS thread used to compete with
      // chrome animations on iPhone SE. InteractionManager.runAfterInteractions
      // resolves immediately when the JS thread is idle, so auto-approved micros
      // pay no extra cost.
      //
      // Tiered scheduling: L0 (fixed in-memory answers) and L1 (crypto) methods
      // skip the yield entirely. dApps fire storms of getPublicKey / getNetwork /
      // isAuthenticated on page load; making each wait a frame for
      // runAfterInteractions adds latency for no benefit — they touch no storage
      // and don't contend with chrome the way an L3 createAction does. Only
      // L2 (reads) and L3 (mutations) keep the yield.
      // Bounded, because runAfterInteractions does not fire while ANY interaction
      // handle is open, and a handle that is never released waits forever. A
      // looping Animated.timing holds one for as long as it runs unless its
      // config passes `isInteraction: false` — AppLogo's rotate loop is exactly
      // that shape. Unbounded, a spinner somewhere on screen silently wedges
      // every L2/L3 wallet call a dApp makes, while L0/L1 keep answering because
      // they skip this yield: the page connects, then listOutputs never returns.
      // The yield is a scheduling nicety; it must never be able to outrank a
      // wallet call, so cap it and proceed.
      if (!CWI_NO_YIELD.has(msg.call)) {
        await new Promise<void>(resolve => {
          const done = () => {
            clearTimeout(timer)
            resolve()
          }
          const timer = setTimeout(done, CWI_YIELD_TIMEOUT_MS)
          InteractionManager.runAfterInteractions(done)
        })
      }

      const perfEnd = mark(`cwi.${msg.call}`)
      try {
        switch (msg.call) {
          case 'getPublicKey':
          case 'revealCounterpartyKeyLinkage':
          case 'revealSpecificKeyLinkage':
          case 'encrypt':
          case 'decrypt':
          case 'createHmac':
          case 'verifyHmac':
          case 'createSignature':
          case 'verifySignature':
          case 'createAction':
          case 'signAction':
          case 'abortAction':
          case 'listActions':
          case 'internalizeAction':
          case 'listOutputs':
          case 'relinquishOutput':
          case 'acquireCertificate':
          case 'listCertificates':
          case 'proveCertificate':
          case 'relinquishCertificate':
          case 'discoverByIdentityKey':
          case 'isAuthenticated':
          case 'waitForAuthentication':
          case 'getHeight':
          case 'getHeaderForHeight':
          case 'discoverByAttributes':
          case 'getNetwork':
          case 'getVersion':
            response = await (wallet as any)[msg.call](typeof msg.args !== 'undefined' ? msg.args : {}, origin)
            // A dApp writing to the wallet produces no status *transition*, so the
            // Monitor's onTransactionStatusChanged never fires for it and the backup task
            // would otherwise not learn there is anything new to send.
            if (WALLET_MUTATING_CALLS.has(msg.call)) TaskBackupPush.noteChanged()
            break
          default:
            throw new Error('Unsupported method.')
        }
        sendResponseToWebView(msg.id, response)
      } catch (error) {
        sendErrorToWebView(msg.id, error)
      } finally {
        perfEnd()
      }
    },
    [activeTab, wallet, routeWebViewMessage, isWeb2Mode, walletBuilding, startWalletForSite, openLinkInTab, pullDistance, startPullRefresh]
  )
  useEffect(() => {
    handleMessageRef.current = handleMessage
  }, [handleMessage])

  /**
   * Synchronous adapter: pulls the two values off the event and hands them on,
   * so the event object (and the whole message JSON it holds) is not reachable
   * from the async handler's closure. See handleMessage's doc comment.
   */
  const onWebViewMessage = useCallback(
    (tabId: number, event: WebViewMessageEvent) => {
      const { data, url } = event.nativeEvent
      // whether the page is taking typing, after the address bar let go (utils/webview/pageEditing)
      if (typeof data === 'string' && onPageEditingAnswer(data)) return
      // the new page has painted: lift the load cover (LoadCover)
      if (data === PAINT_MESSAGE) {
        if (tabId === tabStore.activeTabId) tabStore.clearSwitchLoading()
        loadCoverStore.hide(tabId)
        return
      }
      // what the page is playing (background play, picture in picture)
      if (typeof data === 'string' && data.startsWith('{"type":"MEDIA_STATE"')) {
        try {
          onMediaState(tabId, JSON.parse(data), url)
        } catch {}
        return
      }
      void handleMessage(tabId, data, url)
    },
    [handleMessage]
  )

  // Reload the active tab as soon as the wallet becomes available so any
  // page that loaded before the wallet was ready gets a fresh start with
  // the CWI provider backed by a ready wallet.
  const walletBecameReady = useRef(false)
  useEffect(() => {
    if (!wallet) return
    if (walletBecameReady.current) return
    walletBecameReady.current = true
    if (activeTab?.url && activeTab.url !== kNEW_TAB_URL) {
      activeTab.webviewRef?.current?.reload()
    }
  }, [wallet, activeTab])

  /* -------------------------------------------------------------------------- */
  /*                      NAV STATE CHANGE → HISTORY TRACKING                   */
  /* -------------------------------------------------------------------------- */
  // useCallback keeps the WebView's onNavigationStateChange prop identity stable
  // across Browser re-renders that don't touch activeTab — otherwise every chrome
  // animation tick reassigned this prop and the native WebView module had to
  // re-bind its bridge listener.
  const handleNavStateChange = useCallback(
    (tabId: number, navState: WebViewNavigation) => {
      // Any new load supersedes a user-cancelled one — refresh goes back to
      // meaning native reload() for this tab. Runs before the active-tab
      // filter so background tabs clear their flag too.
      if (navState.loading) cancelledLoadTabIds.current.delete(tabId)
      // stopped loading, whatever the way (a retry, a same-page navigation that sends no load end):
      // the cover's job is done. An error keeps it, for the error screen to take over (onError).
      if (!navState.loading) liftLoadCover(tabId, navState.url ?? '')
      if (!activeTab) return
      // Only the active tab drives the address bar / global history. Per-tab
      // navigation history is still recorded for every tab via the WebView's
      // onLoadEnd → tabStore.handleNavigationStateChange(tabId, …) path.
      if (tabId !== activeTab.id) return
      if (!navState.loading && pullTimer.current) endPullRefresh()
      if (paymentInFlightUrl.current) return
      if (navState.url?.includes('favicon.ico') && activeTab.url === kNEW_TAB_URL) return

      if (
        normalizeUrlForHistory(navState.url) !== activeTab.url &&
        activeCameraStreams.current.has(activeTab.id.toString())
      ) {
        activeCameraStreams.current.delete(activeTab.id.toString())
        activeTab.webviewRef?.current?.injectJavaScript(`
        (function() {
          if (window.__activeMediaStreams) {
            window.__activeMediaStreams.forEach(stream => {
              stream.getTracks().forEach(track => track.stop());
            });
            window.__activeMediaStreams = [];
          }
        })();
      `)
      }

      tabStore.handleNavigationStateChange(activeTab.id, navState)
      // tabStore writes the clean URL onto tab.url; AddressBar's url-sync effect
      // (which guards on its own editing flag) reflects it into the input.
      const cleanUrl = normalizeUrlForHistory(navState.url)

      // Debounce history push so that rapid onNavigationStateChange events
      // (which often carry stale titles from the *previous* page) settle before
      // we commit an entry.  Only the final event's metadata is recorded.
      if (!navState.loading && cleanUrl !== kNEW_TAB_URL) {
        if (historyDebounceTimer.current) clearTimeout(historyDebounceTimer.current)
        const url = cleanUrl
        // the "Loading…" placeholder's title is not the page's
        const title = navState.title && navState.title !== 'Loading…' ? navState.title : cleanUrl
        historyDebounceTimer.current = setTimeout(() => {
          // a page has settled: a good moment for a one-time tip
          tipsStore.onPageLoaded()
          // Private tabs keep no history, and a page that failed to load isn't a visit.
          const active = tabStore.activeTab
          if (active?.isPrivate || (active && loadErrorStore.byTab[active.id])) return
          pushHistory({ title, url, timestamp: Date.now() }).catch(() => {})
          historyDebounceTimer.current = null
        }, 500)
      }
    },
    [activeTab, pushHistory, endPullRefresh]
  )

  /* -------------------------------------------------------------------------- */
  /*                              MANIFEST HANDLING                             */
  /* -------------------------------------------------------------------------- */
  // The reactive isLoading/url subscription lives in <ManifestWatcher/> (rendered
  // below) so Browser doesn't re-render on every nav-state tick. This is just the
  // redirect sink it calls back into.
  const handleManifestRedirect = useCallback(
    (startUrl: string) => {
      // updateActiveTab writes tab.url; AddressBar's url-sync reflects it.
      updateActiveTab({ url: startUrl })
    },
    [updateActiveTab]
  )

  /* -------------------------------------------------------------------------- */
  /*                         ANDROID BACK (gesture / button)                    */
  /* -------------------------------------------------------------------------- */
  // Close what's on top first, then go back in the page, then let Android leave
  // the app (Brave / Chrome order). Reader view and the tour are native modals
  // and close themselves. Fullscreen video has its own handler below.
  // One subscription for the screen's lifetime, reading the latest state from a
  // ref: re-subscribing on every change would put this listener ahead of a sheet
  // or menu opened since (Android runs the newest listener first).
  // The route on show: this screen stays mounted under the wallet and every other screen, so its
  // Back must stand aside there, or Back in the wallet also steps this tab back through its history.
  const routeForBack = usePathname()
  const backState = useRef({ isFullscreen, showTabsView, sheet, routeForBack })
  useEffect(() => {
    backState.current = { isFullscreen, showTabsView, sheet, routeForBack }
  })
  useEffect(() => {
    if (Platform.OS !== 'android') return
    const onBack = () => {
      const { isFullscreen: fullscreen, showTabsView: tabsOpen, sheet: sh, routeForBack: route } = backState.current
      if (route !== '/') return false // another screen is on show: its Back, not this tab's
      if (fullscreen) return false // the fullscreen handler below owns Back then
      if (addressBarRef.current?.handleBack()) return true
      if (tabsOpen) {
        setShowTabsView(false)
        return true
      }
      if (sh.isOpen) {
        if (sh.history.length > 0) sh.pop()
        else sh.close()
        return true
      }
      const tab = tabStore.activeTab
      if (tab?.canGoBack) {
        tabStore.goBack(tab.id)
        return true
      }
      return false
    }
    const sub = BackHandler.addEventListener('hardwareBackPress', onBack)
    return () => sub.remove()
  }, [])

  /* -------------------------------------------------------------------------- */
  /*                              FULLSCREEN HANDLER                            */
  /* -------------------------------------------------------------------------- */
  useEffect(() => {
    if (isFullscreen) {
      const backHandler = () => {
        setIsFullscreen(false)
        activeTab?.webviewRef.current?.injectJavaScript(`
          window.dispatchEvent(new MessageEvent('message', {
            data: JSON.stringify({ type: 'FULLSCREEN_CHANGE', isFullscreen: false })
          }));
        `)
        return true
      }
      if (Platform.OS === 'android') {
        const subscription = BackHandler.addEventListener('hardwareBackPress', backHandler)
        return () => subscription.remove()
      }
    }
  }, [isFullscreen, activeTab?.webviewRef])

  /* -------------------------------------------------------------------------- */
  /*                                  RENDER                                    */
  /* -------------------------------------------------------------------------- */

  const [ready, setReady] = useState(false)
  useEffect(() => {
    const handle = InteractionManager.runAfterInteractions(() => setReady(true))
    return () => handle.cancel?.()
  }, [])
  // the launch logo waits for this, so nothing half-ready shows behind it
  const reducedMotion = useReducedMotion()
  const browserDrawn = tabStore.isInitialized && ready
  useEffect(() => {
    if (browserDrawn) launchStore.markBrowserReady()
  }, [browserDrawn])

  // Cold-start warm-pool stagger: mount only the ACTIVE tab's WebView first and
  // defer the other warm hosts until the active page has painted (markActivePainted,
  // fired from the active host's onLoadEnd) — so N WebViews don't load over the
  // network concurrently and starve the active tab's first paint (the 8s
  // tab.switch.toPaint watchdog). Once flipped it stays true, so warm-switching
  // remains instant. Fallback timer flips it even if the active page never fires
  // onLoadEnd (slow/stuck), so background tabs still warm.
  const [backgroundWarmReady, setBackgroundWarmReady] = useState(false)
  const markActivePainted = useCallback(() => setBackgroundWarmReady(true), [])
  useEffect(() => {
    if (isWeb2Mode || !walletBuilding || walletWaitOver) {
      const t = setTimeout(() => setBackgroundWarmReady(true), 5000)
      return () => clearTimeout(t)
    }
  }, [isWeb2Mode, walletBuilding, walletWaitOver])

  // a private tab's home page is dark in both themes, so its status bar is light
  const statusBarStyle =
    isDark || (activeTab?.isPrivate && (activeTab?.url === kNEW_TAB_URL || isDefaultHomepage(activeTab?.url))) ? 'light' : 'dark'
  // Re-assert it after every change: a style set while a sheet or the address
  // palette owned the status bar can be left behind (light text on a white page
  // after opening a private tab from the menu).
  const pathname = usePathname()
  useEffect(() => {
    if (pathname !== '/') return
    const timers = [60, 500].map(ms => setTimeout(() => setStatusBarStyle(statusBarStyle, true), ms))
    return () => timers.forEach(clearTimeout)
  }, [statusBarStyle, sheet.isOpen, activeTab?.id, activeTab?.url, pathname])

  if (!tabStore.isInitialized || !ready) {
    // the launch logo is over this (components/LaunchCover): plain canvas, no spinner of its own
    return <View style={[styles.loaderContainer, { backgroundColor: colors.background }]} />
  }

  // In web3 mode, don't render the WebView until the wallet has finished
  // building so the page never issues CWI calls before the wallet can
  // handle them.
  const walletReady = isWeb2Mode || !walletBuilding || walletWaitOver
  const isNewTab = activeTab?.url === kNEW_TAB_URL

  const renderHost = (tab: Tab, active: boolean) => (
    <WebViewHost
      key={tab.id}
      tabId={tab.id}
      isActive={active}
      coveredByHome={active && isDefaultHomepage(tab.url)}
      isWarm={tabStore.isWarm(tab.id)}
      webviewRef={tab.webviewRef}
      // Only the active host feeds the thumbnail-capture ref — a shared ref
      // across mounted hosts would clobber and capture the wrong tab.
      containerRef={active ? webviewContainerRef : undefined}
      uri={(() => {
        // Drive the WebView source from sourceUrl (the last explicitly-commanded
        // URL), NOT the live tab.url. This is what stops passive nav-state
        // updates — SPA fragment/route changes WK reports as the base URL — from
        // reloading the WebView and navigating the page away. Fall back to url
        // for any tab persisted before the split.
        const src = tab.sourceUrl ?? tab.url
        return typeof src === 'string' && src.length > 0 ? src : 'about:blank'
      })()}
      isDesktopMode={tab.isDesktopMode ?? false}
      isPrivate={!!tab.isPrivate}
      textZoom={textSizeStore.percentFor(hostOf(tab.url))}
      blockPopups={browserPrefsStore.prefs.blockPopups}
      backgroundPlay={browserPrefsStore.prefs.backgroundPlay !== false}
      autoplayMedia={browserPrefsStore.prefs.autoplayMedia}
      darkPages={browserPrefsStore.prefs.darkPages}
      isFullscreen={active && isFullscreen}
      onExitFullscreen={onExitFullscreen}
      // the page sits between the browser's bars, never under them: a site's own fixed top or
      // bottom bar (bsvradar.com's navigation) stays reachable
      topInset={insets.top + chrome.top}
      bottomInset={bottomReservedHeight}
      isDark={isDark}
      acceptLanguage={getAcceptLanguageHeader()}
      isWeb2Mode={isWeb2Mode}
      injectedJavaScript={injectedJavaScript}
      injectedJSBefore={injectedJSBefore}
      onMessage={onWebViewMessage}
      onNavStateChange={handleNavStateChange}
      paymentHandlerRef={paymentHandlerRef}
      paymentInFlightUrl={paymentInFlightUrl}
      webviewScrollIndicatorInsets={webviewScrollIndicatorInsets}
      webviewContainerStyle={webviewContainerStyle}
      webviewStyle={webviewStyle}
      loadProgress={loadProgress}
      onActivePainted={active ? markActivePainted : undefined}
    />
  )

  const renderMainContent = () => {
    // Block on the wallet only when the ACTIVE tab is a web page in web3 mode —
    // mounting it before the wallet is ready would let the page issue CWI calls
    // too early. The homepage (new tab) needs no wallet, so it never blocks.
    // While it waits: the site's skeleton (as a page loads, LoadCover), not a spinner. The default
    // homepage needs no wallet (the start page covers it), so it never waits.
    if (!walletReady && !isNewTab && !isDefaultHomepage(activeTab?.url)) {
      return (
        <View style={[styles.loaderContainer, { backgroundColor: colors.background }]}>
          <Skeleton url={activeTab?.url ?? ''} reduced={reducedMotion} />
        </View>
      )
    }

    // Warm pool: keep a WebView mounted for each recently-used web-page tab so
    // switching between them is instant (no source reload). Only the active one
    // is visible & interactive; the rest stay alive but hidden. Gated on
    // walletReady so no warm tab mounts before the CWI provider is ready.
    const warmWebTabs = walletReady
      ? tabStore.warmTabIds
          .map(id => tabStore.tabs.find(t => t.id === id))
          .filter((t): t is Tab => !!t && t.url !== kNEW_TAB_URL && t.url.startsWith('http'))
      : []

    // Stagger cold-start mounting: until the active page has painted, render
    // ONLY the active warm host so it doesn't compete with 1-2 background loads.
    // After backgroundWarmReady flips, render the full warm pool (and keep it
    // mounted) so subsequent tab switches stay instant.
    const activeId = activeTab?.id
    const hostsToRender = backgroundWarmReady ? warmWebTabs : warmWebTabs.filter(tab => tab.id === activeId)

    return (
      <>
        {hostsToRender.map(tab => renderHost(tab, tab.id === activeId))}
        {Platform.OS === 'android' && !isNewTab ? (
          <PullRefreshIndicator top={insets.top + chrome.top} pull={pullDistance} refreshing={pullRefreshing} />
        ) : null}
        {/* Start page: when the active tab is a new tab it paints over the warm
            background WebViews (still mounted, just hidden) with favourites,
            recently closed tabs and suggestions. */}
        {(isNewTab || isDefaultHomepage(activeTab?.url)) && (
          <StartPage
            topInset={insets.top + chrome.top}
            bottomInset={bottomReservedHeight}
            onNavigate={url => updateActiveTab({ url })}
            history={history}
            onShowHistory={() => sheet.push('history')}
            onShowBookmarks={() => sheet.push('bookmarks')}
            onShowTabs={() => setShowTabsView(true)}
          />
        )}
        {activeTab && loadErrorStore.byTab[activeTab.id] && !isNewTab ? (
          <ErrorPage
            error={loadErrorStore.byTab[activeTab.id]}
            topInset={insets.top + chrome.top}
            bottomInset={bottomReservedHeight}
            canGoBack={!!activeTab.canGoBack}
            onRetry={() => {
              loadErrorStore.clear(activeTab.id)
              activeTab.webviewRef.current?.reload()
            }}
            onBack={() => {
              loadErrorStore.clear(activeTab.id)
              tabStore.goBack(activeTab.id)
            }}
            onLeave={() => {
              loadErrorStore.clear(activeTab.id)
              if (activeTab.canGoBack) tabStore.goBack(activeTab.id)
              else tabStore.updateTab(activeTab.id, { url: kNEW_TAB_URL })
            }}
            onContinue={() => {
              const err = loadErrorStore.byTab[activeTab.id]
              if (!err) return
              dangerousSitesStore.allow(hostOf(err.url))
              loadErrorStore.clear(activeTab.id)
              if (activeTab.sourceUrl === err.url) {
                // already the source (a typed address that was stopped): load it again in place
                activeTab.webviewRef.current?.injectJavaScript(
                  `window.location.href='${escapeForJsSingleQuote(err.url)}';true;`
                )
              } else tabStore.updateTab(activeTab.id, { url: err.url })
            }}
          />
        ) : null}
        {/* While the active tab loads: the old page held, or the site's skeleton (LoadCover) */}
        <LoadCover
          topInset={insets.top}
          bottomReservedHeight={bottomReservedHeight}
          addressBarIsAtTop={uiStore.addressBarAtTop}
          isFullscreen={isFullscreen}
          onStop={stopActiveLoad}
        />
      </>
    )
  }

  return (
    <View style={[styles.container, { backgroundColor: isDark ? '#000' : '#fff' }]}>
      {/* iPad keyboard shortcuts: invisible, attaches to the root view controller */}
      <KeyCommandsView commands={keyCommands} onKeyCommand={onKeyCommand} />
      <ReaderView />
      <WhatsNew />
      {/* a private tab's home page is dark in both themes, so its status bar is light.
          Remounted when a sheet closes: a theme change made inside the sheet (Settings)
          reaches the status bar while the sheet owns it, and isn't re-applied after. */}
      <StatusBar
        key={sheet.isOpen ? 'sheet' : 'page'}
        style={statusBarStyle}
        hidden={isFullscreen}
      />
      <ManifestWatcher onRedirect={handleManifestRedirect} />

      {/* ---- Main content: WebView lives between the safe-area bars ----
          Deliberately OUTSIDE the KeyboardAvoidingView below. When the KAV
          wrapped the whole tree, focusing the address bar padded the entire
          screen by the keyboard height — synchronously resizing every warm
          WKWebView (up to WARM_POOL_SIZE full pages reflowing on the main
          thread, one possibly mid-load). That was a multi-second UI hang on
          address-bar tap. Only the chrome needs to avoid the keyboard; the
          page can sit under it, exactly like Safari. */}
      {renderMainContent()}

      {/* ---- Chrome layer: everything that must rise above the keyboard ---- */}
      <KeyboardAvoidingView
        style={StyleSheet.absoluteFill}
        pointerEvents="box-none"
        enabled={Platform.OS === 'ios' && uiStore.addressFocused}
        behavior="padding"
        keyboardVerticalOffset={0}
      >
        <View style={styles.chromeLayer} pointerEvents="box-none">
          {/* ---- Nav-chrome subsystem (address bar, popovers, find-in-page,
            collapse/glass) — extracted so keystrokes / page-load churn re-render
            only this component, not the 2000-line shell. */}
          <AddressBar
            ref={addressBarRef}
            loadProgress={loadProgress}
            isFullscreen={isFullscreen}
            updateActiveTab={updateActiveTab}
            showLoadCover={showLoadCover}
            cancelableNewTabId={cancelableNewTabId}
            cancelledLoadTabIds={cancelledLoadTabIds}
            onShowTabs={async () => {
              await captureActiveThumbnail()
              setShowTabsView(true)
            }}
            onNewTab={handleNewTab}
            onNewPrivateTab={handleNewPrivateTab}
            onSignIns={() => router.push(WALLET_SETTINGS_ROUTES.walletAccess)}
            onOpenSheet={route => sheet.push(route)}
            history={history}
            addBookmark={addBookmark}
          />

          {/* ---- Tabs Overview ---- */}
          {!isFullscreen && showTabsView && (
            <TabsOverview
              onDismiss={() => setShowTabsView(false)}
              setAddressFocused={uiStore.setAddressFocused}
              onNewTab={handleNewTab}
              onNewPrivateTab={handleNewPrivateTab}
            />
          )}

          {/* ---- Unified Sheet System ---- */}
          <SheetRouter
            sheet={sheet}
            activeTab={activeTab}
            domainForUrl={domainForUrl}
            homepageUrl={homepageUrl}
            updateActiveTab={updateActiveTab}
            history={history}
            clearHistory={clearHistory}
            removeHistoryItem={removeHistoryItem}
            restoreHistoryEntries={restoreHistoryEntries}
            removeHistoryEntries={removeHistoryEntries}
            clearHistorySince={clearHistorySince}
            handlePermissionChange={handlePermissionChange}
            addBookmark={addBookmark}
          />

          {/* ---- Long-press action menu (bookmarks, history, tabs, start page) ---- */}
          <ActionMenuHost />

          {/* ---- Private tabs locked (Settings → Lock private tabs) ---- */}
          {privateLocked && activeTab?.isPrivate ? (
            <View
              style={[
                StyleSheet.absoluteFill,
                {
                  zIndex: 200,
                  backgroundColor: colors.background,
                  alignItems: 'center',
                  justifyContent: 'center',
                  padding: spacing.xxl
                }
              ]}
              accessibilityViewIsModal
            >
              <Ionicons name="eye-off-outline" size={40} color={colors.textPrimary} />
              <Text
                style={{ color: colors.textPrimary, fontSize: 20, fontWeight: '700', marginTop: spacing.lg }}
                accessibilityRole="header"
              >
                {t('private_locked_title')}
              </Text>
              <Button
                label={t('private_unlock')}
                icon="lock-open-outline"
                onPress={unlockPrivate}
                style={{ marginTop: spacing.xl }}
              />
              <Button
                label={t('private_switch_normal')}
                variant="plain"
                size="medium"
                onPress={() => {
                  const normal = [...tabStore.tabs].reverse().find(t => !t.isPrivate)
                  if (normal) tabStore.setActiveTab(normal.id)
                  else tabStore.newTab()
                  setPrivateLocked(false)
                }}
                style={{ marginTop: spacing.md }}
              />
            </View>
          ) : null}

          {/* ---- One-time tips for hidden gestures ---- */}
          <TipBubble
            topOffset={insets.top + chrome.top + spacing.sm}
            bottomOffset={bottomReservedHeight + spacing.sm}
          />

          {/* ---- Permission Modal ---- */}
          {pendingPermission && pendingDomain && (
            <PermissionModal
              key={pendingPermission}
              visible={permissionModalVisible}
              domain={pendingDomain}
              permission={pendingPermission}
              onDecision={onDecision}
              insecure={!!activeTab?.url?.toLowerCase().startsWith('http:')}
            />
          )}
        </View>
      </KeyboardAvoidingView>
      {/* last, so it draws over the tab grid and sheets */}
      <OfflineBanner />
    </View>
  )
})

/* -------------------------------------------------------------------------- */
/*                                   EXPORT                                   */
/* -------------------------------------------------------------------------- */

const BrowserWithSheet = observer(() => (
  <SheetProvider>
    <PerfProfiler id="Browser">
      <Browser />
    </PerfProfiler>
    <ProfileSwitchToast />
  </SheetProvider>
))

export default BrowserWithSheet

/* -------------------------------------------------------------------------- */
/*                                    CSS                                     */
/* -------------------------------------------------------------------------- */

const styles = StyleSheet.create({
  loaderContainer: {
    flex: 1,
    justifyContent: 'center',
    alignItems: 'center'
  },
  container: {
    flex: 1
  },
  // Fills the keyboard-avoiding chrome overlay; box-none so page touches pass
  // through everywhere the chrome isn't.
  chromeLayer: {
    flex: 1
  },
  exitFullscreen: {
    position: 'absolute',
    top: 50,
    right: 20,
    zIndex: 1000,
    backgroundColor: 'rgba(0,0,0,0.5)',
    borderRadius: 22,
    width: 44,
    height: 44,
    justifyContent: 'center',
    alignItems: 'center'
  },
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
