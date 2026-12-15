import { useCallback, useEffect, useRef } from 'react'
import { Linking } from 'react-native'
import { isInviteLinkUrl, pairingSchemeOf } from '@/utils/deepLinkSchemes'
import { router, usePathname } from 'expo-router'
import tabStore from '@/stores/TabStore'
import {
  consumePendingInitialBrowserUrl,
  externalUrlsMatch,
  isExternalBrowserUrl,
  shouldHandleExternalBrowserUrl
} from '@/utils/externalUrlRouter'
import { e2eDeepLinkTarget } from '@/utils/e2e/policy'

/**
 * Simplified deep linking: when app receives http/https URL, navigate browser directly to it.
 * Also handles bsv-browser://pair?... and bsv-wallet://pair?... URIs for wallet pairing QR codes scanned via the camera app.
 */
export function useDeepLinking() {
  const browserLinkQueue = useRef<Promise<void>>(Promise.resolve())
  const pathname = usePathname()
  const pathnameRef = useRef(pathname)

  useEffect(() => {
    pathnameRef.current = pathname
  }, [pathname])

  const handleBrowserLink = useCallback(async (url: string) => {
    try {
      // Wait for tabStore to initialize before attempting to handle deep link
      if (!tabStore.isInitialized) {
        console.log('[Deep Link] Waiting for tabStore to initialize...')
        // Wait up to 15 seconds for initialization. On a slow cold start (large
        // persisted tab/history JSON contending with the wallet build on the one
        // JS thread) init can exceed a few seconds; the old 5s cap silently DROPPED
        // the tapped link — the exact default-browser launch this app exists for.
        // The poll yields the thread each tick, so waiting longer is harmless.
        let attempts = 0
        while (!tabStore.isInitialized && attempts < 150) {
          await new Promise(resolve => setTimeout(resolve, 100))
          attempts++
        }

        if (!tabStore.isInitialized) {
          console.error('[Deep Link] TabStore failed to initialize, dropping URL')
          return
        }
      }

      // Go to the browser if not already there. NOT push(): +native-intent
      // already routes http launches to '/', so push() would mount a SECOND
      // Browser on top (a duplicate that re-renders forever on every
      // WalletContext/SSE tick = the storm). /index is declared
      // `dangerouslySingular` in app/_layout so the existing Browser is the one
      // matched rather than a new one appended.
      //
      // dismissTo() NOT navigate(): a bare NAVIGATE onto a route already in the
      // stack re-pushes it on top instead of walking back to it, so opening a
      // link from, say, a half-finished payment left `[wallet, pay, index]` —
      // the browser on screen with the abandoned flow one edge-swipe behind it.
      // POP_TO truncates at the target, which makes the browser the root it is
      // supposed to be: there is nothing to go back to from a link tap.
      if (pathnameRef.current !== '/') {
        router.dismissTo('/')
      }

      // Create new tab or update active tab with the URL
      const activeTab = tabStore.activeTab
      if (activeTab && externalUrlsMatch(activeTab.url, url)) {
        // The same cold-start URL can arrive through both native-intent and
        // Linking. Keep the already-open page instead of spawning another tab.
        return
      }

      // Show the loading overlay while the WebView fetches the page, instead of
      // a blank screen (or the +not-found flash before this handler runs).
      tabStore.raiseLoadingForUrl(url)

      if (activeTab && activeTab.url === 'about:blank') {
        // Update existing blank tab
        tabStore.updateTab(activeTab.id, { url })
      } else {
        // Create new tab with URL
        tabStore.newTab(url)
      }
    } catch (error) {
      console.error('[Deep Link] Error handling URL:', error)
      // Same reasoning as above: land on the browser as the root, not on top of
      // whatever the failed link interrupted.
      router.dismissTo('/')
    }
  }, [])

  const enqueueBrowserLink = useCallback(
    (url: string) => {
      if (!shouldHandleExternalBrowserUrl(url)) {
        console.log('[Deep Link] Ignoring duplicate URL delivery:', url)
        return
      }

      // Serialize URL deliveries so two nearly-simultaneous app-open events
      // cannot both inspect the same active tab and create duplicate WebViews.
      browserLinkQueue.current = browserLinkQueue.current.catch(() => {}).then(() => handleBrowserLink(url))
    },
    [handleBrowserLink]
  )

  const handlePeerPayLink = useCallback((url: string) => {
    router.replace({ pathname: '/pay', params: { cell: 'pay-handle', peerpay: url } })
  }, [])

  /**
   * Handle bsv-browser://pair?topic= (and the bsv-wallet:// equivalent)...&backendIdentityKey=...&protocolID=...&origin=...&expiry=...&sig=...
   *
   * Used by external QR codes (e.g. scanned via the iOS/Android camera app). Parses pairing
   * parameters from the URI and navigates directly to /pair, bypassing the connections screen.
   * The connections screen is reserved for pairing initiated manually within the app.
   */
  const handlePairingLink = useCallback((url: string) => {
    try {
      // <scheme>://pair?topic=... — URL constructor needs a valid base
      const scheme = pairingSchemeOf(url)
      if (!scheme) return
      const parsed = new URL(url.replace(new RegExp(`^${scheme}`, 'i'), `${scheme}host/`))
      const get = (key: string) => parsed.searchParams.get(key) ?? undefined

      const topic = get('topic')
      const backendIdentityKey = get('backendIdentityKey')
      const protocolID = get('protocolID')
      const origin = get('origin')
      const expiry = get('expiry')
      const sig = get('sig')

      if (!topic || !backendIdentityKey || !protocolID || !origin || !expiry) {
        console.warn('[Deep Link] Pairing link missing required params, ignoring:', url)
        return
      }

      router.push({
        pathname: '/pair',
        params: { topic, backendIdentityKey, protocolID, origin, expiry, sig }
      })
    } catch (error) {
      console.error('[Deep Link] Error handling pairing link:', error)
    }
  }, [])

  /** bsv-browser://join?w=…&i=…&t=…: an invite link to a workspace (Messages). The screen checks it and asks before joining. */
  const handleJoinLink = useCallback((url: string) => {
    router.push({ pathname: '/messages/join', params: { link: url } })
  }, [])

  useEffect(() => {
    let active = true

    const handleUrl = (url: string) => {
      if (!url) return
      // E2E-only. Production bundles inline the flag to something other than
      // "1", so this branch is dead there. The target is restricted to the
      // loopback fixture origin.
      if (process.env.EXPO_PUBLIC_E2E === '1') {
        const fixtureUrl = e2eDeepLinkTarget(url)
        if (fixtureUrl) {
          console.log('[Deep Link] Opening e2e fixture:', fixtureUrl)
          enqueueBrowserLink(fixtureUrl)
          return
        }
      }
      if (isExternalBrowserUrl(url)) {
        console.log('[Deep Link] Opening URL directly:', url)
        enqueueBrowserLink(url)
      } else if (pairingSchemeOf(url)) {
        console.log('[Deep Link] Opening pairing screen:', url)
        handlePairingLink(url)
      } else if (isInviteLinkUrl(url)) {
        console.log('[Deep Link] Opening workspace invite')
        handleJoinLink(url)
      } else if (url.toLowerCase().startsWith('peerpay:')) {
        console.log('[Deep Link] Opening payments screen:', url)
        handlePeerPayLink(url)
      }
    }

    // Expo Router captures the initial browser URL first. Consume that value
    // when available; retain Linking.getInitialURL as a fallback for platforms
    // where redirectSystemPath did not run.
    const pendingInitialUrl = consumePendingInitialBrowserUrl()
    if (pendingInitialUrl) {
      handleUrl(pendingInitialUrl)
    } else {
      Linking.getInitialURL()
        .then(url => {
          if (active && url) handleUrl(url)
        })
        .catch(error => console.error('[Deep Link] Failed to read initial URL:', error))
    }

    const subscription = Linking.addEventListener('url', event => handleUrl(event.url))
    return () => {
      active = false
      subscription.remove()
    }
  }, [enqueueBrowserLink, handlePairingLink, handlePeerPayLink, handleJoinLink])
}

// Legacy exports - no longer used but kept for backward compatibility
export const setPendingUrl = async (_url: string) => {
  console.warn('[Deep Link] setPendingUrl is deprecated - URLs are now opened directly')
}

export const getPendingUrl = async (): Promise<string | null> => {
  return null // Always return null - no more pending URLs
}

export const clearPendingUrl = async () => {
  // No-op - nothing to clear
}
