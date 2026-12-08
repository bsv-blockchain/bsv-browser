/**
 * Search suggestions as you type, from the search engine you chose (Chrome, Brave and Safari all
 * show these). Each engine's OpenSearch suggestion endpoint answers ["query", ["s1", "s2", …]].
 *
 * What you type goes to that engine, so this is a setting (Search suggestions, on by default as in
 * other browsers) and never runs in a private tab. Bing has no open endpoint, so it suggests nothing.
 */
const SUGGEST_URLS: Record<string, string> = {
  brave: 'https://search.brave.com/api/suggest?q=%s',
  google: 'https://suggestqueries.google.com/complete/search?client=firefox&q=%s',
  duckduckgo: 'https://duckduckgo.com/ac/?q=%s&type=list',
  startpage: 'https://www.startpage.com/osuggestions?q=%s'
}

export const MAX_SUGGESTIONS = 4
const TIMEOUT_MS = 2500
const CACHE_MAX = 60

/** The suggestion URL for an engine and query, or null when the engine has none. */
export function suggestUrl(engineId: string | undefined, query: string): string | null {
  const template = engineId ? SUGGEST_URLS[engineId] : undefined
  const q = query.trim()
  if (!template || !q) return null
  return template.replace('%s', encodeURIComponent(q))
}

/**
 * The suggestions in an OpenSearch answer: strings only, without the query itself, without
 * duplicates (ignoring case), at most MAX_SUGGESTIONS.
 */
export function parseSuggestions(body: unknown, query: string): string[] {
  if (!Array.isArray(body) || !Array.isArray(body[1])) return []
  const typed = query.trim().toLowerCase()
  const seen = new Set<string>([typed])
  const out: string[] = []
  for (const raw of body[1]) {
    if (typeof raw !== 'string') continue
    const s = raw.trim()
    const key = s.toLowerCase()
    if (!s || s.length > 120 || seen.has(key)) continue
    seen.add(key)
    out.push(s)
    if (out.length >= MAX_SUGGESTIONS) break
  }
  return out
}

/** Whether what's typed should be sent for suggestions: not an address, not a quicklink, not too long. */
export function wantsSuggestions(text: string): boolean {
  const q = text.trim()
  if (q.length < 1 || q.length > 100) return false
  if (/^[a-z][a-z0-9+.-]*:/i.test(q)) return false // a URL or a scheme (http:, bsv:, about:)
  if (/^(www\.|([A-Za-z0-9-]+\.)+[A-Za-z]{2,})(\/|$)/i.test(q)) return false // looks like a site
  return true
}

const cache = new Map<string, string[]>()

/** Fetch suggestions; resolves [] on any failure. Pass an AbortSignal to cancel a stale request. */
export async function fetchSuggestions(engineId: string | undefined, query: string, signal?: AbortSignal): Promise<string[]> {
  const url = suggestUrl(engineId, query)
  if (!url) return []
  const hit = cache.get(url)
  if (hit) return hit
  const timeout = new AbortController()
  const timer = setTimeout(() => timeout.abort(), TIMEOUT_MS)
  const onAbort = () => timeout.abort()
  signal?.addEventListener('abort', onAbort)
  try {
    const res = await fetch(url, {
      signal: timeout.signal,
      headers: { Accept: 'application/json, application/x-suggestions+json' },
      credentials: 'omit'
    })
    if (!res.ok) return []
    const list = parseSuggestions(await res.json(), query)
    cache.set(url, list)
    if (cache.size > CACHE_MAX) cache.delete(cache.keys().next().value as string)
    return list
  } catch {
    return []
  } finally {
    clearTimeout(timer)
    signal?.removeEventListener('abort', onAbort)
  }
}
