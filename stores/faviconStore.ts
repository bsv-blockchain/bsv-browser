// stores/faviconStore.ts
import AsyncStorage from '@react-native-async-storage/async-storage'
import { makeAutoObservable, runInAction } from 'mobx'

const STORAGE_KEY = 'faviconCache_v1'
const WEEK = 7 * 24 * 60 * 60 * 1000
const MAX_ENTRIES = 300

type Entry = { icon: string | null; at: number }

/**
 * Site icons for bookmarks, history, tiles and the menu, found the way browsers
 * do: from the page's own <link rel="icon"> / apple-touch-icon tags, not a
 * guessed /favicon.ico (many sites answer that with an HTML page or a 404).
 *
 * The page is fetched once, directly from the site (no third-party favicon
 * service, so no list of your sites goes anywhere else), and the answer is kept
 * per host for a week, including "no icon", so lists don't refetch.
 */
class FaviconStore {
  byHost: Record<string, Entry> = {}
  private inflight = new Set<string>()
  private loaded = false

  constructor() {
    makeAutoObservable<FaviconStore, 'inflight' | 'loaded'>(this, { inflight: false, loaded: false })
    void this.load()
  }

  private async load() {
    try {
      const raw = await AsyncStorage.getItem(STORAGE_KEY)
      if (raw) {
        const parsed = JSON.parse(raw)
        if (parsed && typeof parsed === 'object') runInAction(() => (this.byHost = { ...parsed, ...this.byHost }))
      }
    } catch {}
    this.loaded = true
  }

  private save() {
    const entries = Object.entries(this.byHost)
      .sort((a, b) => b[1].at - a[1].at)
      .slice(0, MAX_ENTRIES)
    AsyncStorage.setItem(STORAGE_KEY, JSON.stringify(Object.fromEntries(entries))).catch(() => {})
  }

  /** The icon for a page's site: a URL, null when the site has none, undefined while unknown. */
  iconFor(pageUrl: string): string | null | undefined {
    let host = ''
    try {
      const u = new URL(pageUrl)
      if (!/^https?:$/.test(u.protocol)) return null
      host = u.host
    } catch {
      return null
    }
    const entry = this.byHost[host]
    if (!entry || Date.now() - entry.at > WEEK) void this.resolve(pageUrl, host)
    return entry?.icon
  }

  /** The icon broke when shown (wrong type, gone): remember the site as having none. */
  markBroken(pageUrl: string) {
    try {
      const host = new URL(pageUrl).host
      this.byHost = { ...this.byHost, [host]: { icon: null, at: Date.now() } }
      this.save()
    } catch {}
  }

  private async resolve(pageUrl: string, host: string) {
    if (this.inflight.has(host)) return
    this.inflight.add(host)
    let icon: string | null = null
    try {
      icon = await findIcon(pageUrl)
    } catch {}
    this.inflight.delete(host)
    runInAction(() => {
      this.byHost = { ...this.byHost, [host]: { icon, at: Date.now() } }
    })
    this.save()
  }
}

const withTimeout = (ms: number) => {
  const controller = new AbortController()
  const timer = setTimeout(() => controller.abort(), ms)
  return { signal: controller.signal, done: () => clearTimeout(timer) }
}

/** Is this URL an image (not an HTML error page dressed as one)? */
async function isImage(url: string): Promise<boolean> {
  const t = withTimeout(5000)
  try {
    const res = await fetch(url, { method: 'GET', signal: t.signal })
    const type = res.headers.get('content-type') ?? ''
    return (
      res.ok && (type.startsWith('image/') || (/\.(ico|png|svg|jpe?g|webp)(\?|$)/i.test(url) && !type.includes('html')))
    )
  } catch {
    return false
  } finally {
    t.done()
  }
}

/** Best icon declared by the page: apple-touch-icon, then the largest rel=icon; then the usual paths. */
async function findIcon(pageUrl: string): Promise<string | null> {
  const page = new URL(pageUrl)
  const candidates: { href: string; score: number }[] = []
  const t = withTimeout(6000)
  try {
    const res = await fetch(page.href, { signal: t.signal, headers: { Accept: 'text/html' } })
    if (res.ok) {
      const html = (await res.text()).slice(0, 200_000)
      const base = html.match(/<base[^>]+href=["']([^"']+)["']/i)?.[1]
      const baseUrl = base ? new URL(base, res.url || page.href) : new URL(res.url || page.href)
      for (const tag of html.match(/<link\b[^>]*>/gi) ?? []) {
        const rel = tag.match(/\brel=["']?([^"'>]+)/i)?.[1]?.toLowerCase() ?? ''
        const href = tag.match(/\bhref=["']?([^"'\s>]+)/i)?.[1]
        if (!href || !/icon/.test(rel) || /mask-icon/.test(rel)) continue
        const size = Number(tag.match(/\bsizes=["']?(\d+)x\d+/i)?.[1] ?? 0)
        // touch icons are large and opaque; then bigger sizes win; svg scales but can be odd, so a little lower
        let score = /apple-touch-icon/.test(rel) ? 1000 : size || 32
        if (/\.svg(\?|$)/i.test(href)) score -= 8
        try {
          candidates.push({ href: new URL(href, baseUrl).href, score })
        } catch {}
      }
    }
  } catch {
  } finally {
    t.done()
  }
  candidates.sort((a, b) => b.score - a.score)
  candidates.push(
    { href: `${page.origin}/apple-touch-icon.png`, score: 0 },
    { href: `${page.origin}/favicon.ico`, score: 0 }
  )
  const seen = new Set<string>()
  for (const c of candidates) {
    if (seen.has(c.href)) continue
    seen.add(c.href)
    if (await isImage(c.href)) return c.href
  }
  return null
}

const faviconStore = new FaviconStore()
export default faviconStore
