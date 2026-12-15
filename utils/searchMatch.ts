/**
 * Matching for the Bookmarks & history search field. Pure, so it can be tested
 * without a device.
 */

/** "https://www.Example.com/a" → "example.com/a": what people actually type. */
export function urlForMatch(url: string): string {
  return (url || '')
    .trim()
    .toLowerCase()
    .replace(/^[a-z][a-z0-9+.-]*:\/\//, '')
    .replace(/^www\./, '')
}

/**
 * True when every word of the query appears in the title or the address
 * (scheme and "www." ignored), case-insensitively. An empty query matches all.
 */
export function matchesSearch(item: { title?: string; url: string }, query: string): boolean {
  const words = query.trim().toLowerCase().split(/\s+/).filter(Boolean)
  if (words.length === 0) return true
  const title = (item.title || '').toLowerCase()
  const url = urlForMatch(item.url)
  return words.every(w => {
    const bare = urlForMatch(w)
    return title.includes(w) || url.includes(bare)
  })
}
