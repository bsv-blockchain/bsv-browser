/**
 * Whether the page behind a wallet request was loaded over plain http://.
 *
 * The wallet's PermissionSheet only sees the requesting site's host name
 * (the BRC-100 originator). The browser knows the frame's full origin when the
 * request arrives (utils/webview/walletOrigin.ts), so it records the scheme
 * here and answers the sheet through the toolbox's permissionSiteInfo hook:
 * an http:// page could have been altered on its way to the phone, and the
 * sheet warns before anything is allowed.
 */
import { setPermissionSiteInfoProvider } from '@bsv/expo-wallet-toolbox/ui/components/ui/permissionSiteInfo'

const insecureHosts = new Map<string, boolean>()

/** Record the origin a wallet request came from, e.g. "http://shop.example". */
export function noteRequestOrigin(originator: string, responseOrigin: string) {
  if (!originator) return
  insecureHosts.set(originator, responseOrigin.toLowerCase().startsWith('http:'))
}

export function registerSiteSecurityProvider() {
  setPermissionSiteInfoProvider(originator => ({ insecure: insecureHosts.get(originator) === true }))
}
