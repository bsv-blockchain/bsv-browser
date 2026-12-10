/**
 * HTTPS by default, the way Brave and Chrome do it: an http:// address is loaded over https://
 * instead. If the site has no working https (a certificate error, or nothing answering), the tab
 * falls back to http:// and that site is left on http:// for the rest of the session.
 *
 * Local and private addresses are never upgraded (localhost, IP addresses, .local, .onion, a
 * non-default port): they rarely have certificates and nothing travels over the internet.
 */

const fallbackHosts = new Set<string>()
/** tab id → the upgrade it's waiting on, so a failed https load can fall back */
const pending = new Map<number, { httpUrl: string; httpsHost: string }>()

function parse(url: string): URL | null {
  try {
    return new URL(url)
  } catch {
    return null
  }
}

function isLocalHost(host: string): boolean {
  const h = host.toLowerCase().replace(/^\[|\]$/g, '')
  return (
    h === 'localhost' ||
    h.endsWith('.localhost') ||
    h.endsWith('.local') ||
    h.endsWith('.onion') ||
    h.endsWith('.test') ||
    h.endsWith('.internal') ||
    h.endsWith('.lan') ||
    !h.includes('.') ||
    /^\d{1,3}(\.\d{1,3}){3}$/.test(h) ||
    h.includes(':') // an IPv6 address
  )
}

/** The https:// address to load instead of this http:// one, or null when it stays as it is. */
export function httpsFor(url: string): string | null {
  if (!/^http:\/\//i.test(url)) return null
  const u = parse(url)
  if (!u || !u.hostname) return null
  if (u.port && u.port !== '80') return null
  if (isLocalHost(u.hostname)) return null
  if (fallbackHosts.has(u.hostname.toLowerCase())) return null
  u.protocol = 'https:'
  u.port = ''
  return u.toString()
}

/** Remember that this tab is trying the https version of `httpUrl`. */
export function noteUpgrade(tabId: number, httpUrl: string, httpsUrl: string) {
  const host = parse(httpsUrl)?.hostname.toLowerCase()
  if (host) pending.set(tabId, { httpUrl, httpsHost: host })
}

/**
 * A load failed in this tab. If it was an upgraded address, returns the http:// address to load
 * instead (and keeps that site on http:// from now on); otherwise null.
 */
export function fallbackAfterError(tabId: number, failedUrl: string | undefined): string | null {
  const entry = pending.get(tabId)
  if (!entry) return null
  const host = failedUrl ? parse(failedUrl)?.hostname.toLowerCase() : undefined
  // iOS may report the previous page's address for a failed load: a missing host still counts
  if (host && host !== entry.httpsHost) return null
  pending.delete(tabId)
  fallbackHosts.add(entry.httpsHost)
  return entry.httpUrl
}

/**
 * A load finished. If it was the upgraded site, the upgrade worked: forget it a moment later
 * (Android can report a load as finished just before its error arrives). Other loads (the page
 * being left, the navigation splash) leave it alone.
 */
export function clearUpgrade(tabId: number, finishedUrl?: string, delayMs = 1500) {
  const entry = pending.get(tabId)
  if (!entry) return
  const host = finishedUrl ? parse(finishedUrl)?.hostname.toLowerCase() : undefined
  if (finishedUrl !== undefined && host !== entry.httpsHost) return
  if (delayMs <= 0) {
    pending.delete(tabId)
    return
  }
  setTimeout(() => {
    if (pending.get(tabId) === entry) pending.delete(tabId)
  }, delayMs)
}

/** For tests. */
export function resetHttpsUpgrade() {
  fallbackHosts.clear()
  pending.clear()
}
