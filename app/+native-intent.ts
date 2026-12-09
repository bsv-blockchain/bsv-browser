import { isExternalBrowserUrl, setPendingInitialBrowserUrl } from '@/utils/externalUrlRouter'
import { queueQuickAction, quickActionFromUrl } from '@/utils/quickActions'

export function redirectSystemPath({ path, initial }: { path: string; initial: boolean }): string | null {
  try {
    // The home-screen widget's buttons (bsv-browser://quick/pay and so on): hooks/useQuickActions
    // runs them once the app is unlocked. A cold start lands on the browser; a warm one stays put.
    const quick = quickActionFromUrl(path)
    if (quick) {
      queueQuickAction(quick)
      return initial ? '/' : null
    }

    // Copy from BSV Desktop codes (bsv-browser://copy?…) only work in the app's own scanner: a
    // code reaching the app any other way (the system camera, a link) opens the copy screen to scan
    // it there (docs/copy-to-phone.md §4.3, QR phishing). Test builds made with
    // EXPO_PUBLIC_WALLET_COPY_TEST_LINKS=1 (a simulator has no camera) hand the code over instead.
    if (/^bsv-browser:\/\/copy\?/i.test(path ?? '')) {
      const testLink = process.env.EXPO_PUBLIC_WALLET_COPY_TEST_LINKS === '1'
      return testLink ? `/auth/copy-from-desktop?testCode=${encodeURIComponent(path)}` : '/auth/copy-from-desktop'
    }
    if (path?.toLowerCase().startsWith('peerpay:')) {
      return `/pay?cell=pay-handle&peerpay=${encodeURIComponent(path)}`
    }

    // http/https links are opened in-browser by useDeepLinking, which reads the
    // raw URL via Linking.getInitialURL / the 'url' event and opens a tab itself.
    // Returning the raw URL here makes Expo Router try to match it as an app
    // route, fail, and flash the +not-found screen ("Page could not be found.")
    // before the tab loads. Send Expo Router to index so the browser renders
    // immediately and the tab shows its own loading state.
    if (isExternalBrowserUrl(path)) {
      if (initial) setPendingInitialBrowserUrl(path)
      return '/'
    }

    return path || '/'
  } catch {
    return '/'
  }
}
