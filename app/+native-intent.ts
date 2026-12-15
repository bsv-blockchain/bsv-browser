import { setTestDirectHost } from '@/modules/wallet-copy-transport'
import { isExternalBrowserUrl, setPendingInitialBrowserUrl } from '@/utils/externalUrlRouter'
import { classifyNativePath } from '@/utils/nativeIntentPolicy'
import { queueQuickAction, quickActionFromUrl } from '@/utils/quickActions'

export function redirectSystemPath({ path, initial }: { path: string; initial: boolean }): string | null {
  try {
    const testLinks = process.env.EXPO_PUBLIC_WALLET_COPY_TEST_LINKS === '1'
    // Only links the app means to handle get through; any other path would be matched by Expo
    // Router to an internal screen, and any web page can open bsv-browser://<anything>. A cold start
    // lands on the Browser; a running app ignores the link and stays where it is (null: no navigation),
    // so a page can't close the screen the user is on, such as Pay.
    const kind = classifyNativePath(path, { testLinks, dev: __DEV__ })
    if (kind === 'other') return initial ? '/' : null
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
      // test builds: `xh=host:port` connects there without discovery (an emulator behind NAT)
      if (testLink) setTestDirectHost(new URLSearchParams(path.split('?')[1] ?? '').get('xh'))
      // d=push: the computer is waiting for this phone's wallet (Copy to computer)
      const screen = /[?&]d=push(&|$)/i.test(path) ? '/copy-to-computer' : '/auth/copy-from-desktop'
      return testLink ? `${screen}?testCode=${encodeURIComponent(path)}` : screen
    }
    // Test builds only: open a copy screen at one of its steps with sample data, for screenshots
    // (bsv-browser://copy-preview?screen=to|from&state=…). Shipped builds never match this.
    if (process.env.EXPO_PUBLIC_WALLET_COPY_TEST_LINKS === '1' && /^bsv-browser:\/\/copy-preview\?/i.test(path ?? '')) {
      const q = new URLSearchParams(path.split('?')[1] ?? '')
      const state = encodeURIComponent(q.get('state') ?? '')
      return q.get('screen') === 'to' ? `/copy-to-computer?preview=${state}` : `/auth/copy-from-desktop?preview=${state}`
    }
    // Workspace invite links (bsv-browser://join?...): useDeepLinking opens the Join screen once the
    // app is up; Expo Router has no route to match the raw link to.
    if (kind === 'invite') return initial ? '/' : null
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

    // pairing codes, and the development art gallery (bsv-browser://dev-art): a route of the same name
    return path
  } catch {
    return '/'
  }
}
