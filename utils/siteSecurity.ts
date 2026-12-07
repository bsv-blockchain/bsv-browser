/**
 * Whether the page behind a wallet request was loaded over plain http://.
 *
 * The wallet's PermissionSheet only sees the requesting site's host name
 * (the BRC-100 originator). The browser knows the frame's full origin when the
 * request arrives (utils/webview/walletOrigin.ts), so it records the scheme
 * here and answers the sheet through the toolbox's permissionSiteInfo hook:
 * an http:// page could have been altered on its way to the phone, and the
 * sheet warns before anything is allowed.
 *
 * Two more answers for the sheet:
 *
 *  - firstConnection: the wallet holds no saved permission token for the site
 *    in any of its admin permission baskets (protocol, basket, certificate,
 *    spending). Read fresh each time a sheet opens, with the wallet the sheet
 *    passes in, so a grant made a moment ago counts. "Just this time" answers
 *    save no token, so a site only ever allowed once still reads as first.
 *  - lookalikeOf: the site's address imitates a site the user has granted
 *    something to, or a featured site (utils/lookalike.ts). The featured-site
 *    and IDN checks answer at once; the check against granted sites arrives
 *    with the grant lookup, as `pending`.
 */
import {
  setPermissionSiteInfoProvider,
  type PermissionSiteInfo,
  type PermissionSiteInfoContext
} from '@bsv/expo-wallet-toolbox/ui/components/ui/permissionSiteInfo'
import { FEATURED_SITES } from '@/shared/featuredSites'
import { findLookalike, normalizeHost } from '@/utils/lookalike'

const insecureHosts = new Map<string, boolean>()

/** The wallet's admin baskets holding permission tokens, each tagged "originator <host>". */
const PERMISSION_BASKETS = [
  'admin protocol-permission',
  'admin basket-access',
  'admin certificate-access',
  'admin spending-authorization'
]

function featuredHosts(): string[] {
  const hosts: string[] = []
  for (const site of FEATURED_SITES) {
    try {
      hosts.push(new URL(site.url).hostname)
    } catch {}
  }
  return hosts
}

/**
 * Every host the wallet holds a permission token for, or null when the
 * lookup could not be completed (so "first time" is never claimed on a
 * partial answer).
 */
export async function grantedHosts(context: PermissionSiteInfoContext): Promise<Set<string> | null> {
  const { wallet, adminOriginator } = context
  if (!wallet || !adminOriginator) return null
  try {
    const results = await Promise.all(
      PERMISSION_BASKETS.map(basket =>
        wallet.listOutputs({ basket, includeTags: true, limit: 10000 }, adminOriginator)
      )
    )
    const hosts = new Set<string>()
    for (const { outputs } of results) {
      for (const output of outputs ?? []) {
        for (const tag of output.tags ?? []) {
          if (tag.startsWith('originator ')) {
            const host = normalizeHost(tag.slice('originator '.length))
            if (host) hosts.add(host)
          }
        }
      }
    }
    return hosts
  } catch {
    return null
  }
}

/** What the sheet is told about `originator`; exported for tests. */
export function siteInfoFor(originator: string, context?: PermissionSiteInfoContext): PermissionSiteInfo {
  const featured = featuredHosts()
  const info: PermissionSiteInfo = { insecure: insecureHosts.get(originator) === true }
  const quickLookalike = findLookalike(originator, featured)
  if (quickLookalike) info.lookalikeOf = quickLookalike
  if (context?.wallet && context.adminOriginator) {
    info.pending = grantedHosts(context).then(granted => {
      if (!granted) return {}
      const host = normalizeHost(originator)
      const later: PermissionSiteInfo = { firstConnection: !granted.has(host) }
      const lookalikeOf = findLookalike(originator, [...granted, ...featured])
      if (lookalikeOf) later.lookalikeOf = lookalikeOf
      return later
    })
  }
  return info
}

/** Record the origin a wallet request came from, e.g. "http://shop.example". */
export function noteRequestOrigin(originator: string, responseOrigin: string) {
  if (!originator) return
  insecureHosts.set(originator, responseOrigin.toLowerCase().startsWith('http:'))
}

export function registerSiteSecurityProvider() {
  setPermissionSiteInfoProvider(siteInfoFor)
}
