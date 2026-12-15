/**
 * The dangerous-site list, kept small on the phone: each listed host becomes one 52-bit hash (two
 * FNV-1a hashes packed into a double), sorted, so 400,000 hosts take about 3 MB and a lookup is a
 * binary search. Two hashes make a false match vanishingly rare (about 1 in 10^10 per lookup).
 *
 * A host matches when it, or the same host without "www.", is on the list. Parent domains are not
 * checked: the lists name individual hosts, often single accounts on shared services.
 *
 * Big platforms are never flagged as a whole (the lists name some, such as docs.google.com,
 * because one document on them was a phishing page): those are left to the platform to remove.
 */

/** Never flagged, nor anything under them. */
export const NEVER_FLAG = [
  'google.com',
  'microsoft.com',
  'sharepoint.com',
  'live.com',
  'office.com',
  'microsoftonline.com',
  'apple.com',
  'icloud.com',
  'amazon.com',
  'github.com',
  'linkedin.com',
  'facebook.com',
  'instagram.com',
  'whatsapp.com',
  'youtube.com',
  'dropbox.com',
  'paypal.com',
  'wikipedia.org',
  'bsvblockchain.org',
  'bsvassociation.org',
  'whatsonchain.com'
]

const NEVER_FLAG_SUFFIXES = NEVER_FLAG.map(d => '.' + d)

function isNeverFlagged(host: string): boolean {
  for (let i = 0; i < NEVER_FLAG.length; i++) {
    if (host === NEVER_FLAG[i] || host.endsWith(NEVER_FLAG_SUFFIXES[i])) return true
  }
  return false
}

const TWO_20 = 1048576

/** The packed hash of s[start, end), lowercased (ASCII). */
function hashRange(s: string, start: number, end: number): number {
  let h1 = 0x811c9dc5
  let h2 = 0x01000193 ^ 0x5bd1e995
  for (let i = start; i < end; i++) {
    let c = s.charCodeAt(i)
    if (c >= 65 && c <= 90) c += 32
    h1 = Math.imul(h1 ^ c, 0x01000193)
    h2 = Math.imul(h2 ^ c, 0x01000193) ^ (h2 >>> 15)
  }
  return (h1 >>> 0) * TWO_20 + ((h2 >>> 0) >>> 12)
}

export function hostKey(host: string): number {
  return hashRange(host, 0, host.length)
}

/**
 * Build the sorted key table from a list with one host per line ("#" comments and blank lines
 * skipped, a hosts-file "0.0.0.0 host" form accepted). `yieldEvery` lines, it awaits `pause` so a
 * big list doesn't hold up the app.
 */
export async function buildTable(
  text: string,
  pause: () => Promise<void> = () => Promise.resolve(),
  yieldEvery = 4000
): Promise<Float64Array> {
  const keys: number[] = []
  let lineStart = 0
  let lines = 0
  const n = text.length
  while (lineStart < n) {
    let lineEnd = text.indexOf('\n', lineStart)
    if (lineEnd < 0) lineEnd = n
    let a = lineStart
    let b = lineEnd
    // trim spaces and \r
    while (a < b && text.charCodeAt(a) <= 32) a++
    while (b > a && text.charCodeAt(b - 1) <= 32) b--
    if (b > a && text.charCodeAt(a) !== 35 /* # */) {
      // "0.0.0.0 host" → host (look for the space within this line only: indexOf would scan
      // the rest of a multi-megabyte list on every line)
      let space = a
      while (space < b && text.charCodeAt(space) !== 32 && text.charCodeAt(space) !== 9) space++
      if (space < b) {
        a = space + 1
        while (a < b && text.charCodeAt(a) <= 32) a++
      }
      if (text.startsWith('www.', a)) a += 4
      if (b > a && b - a <= 253) {
        const host = text.slice(a, b).toLowerCase()
        if (host.includes('.') && !isNeverFlagged(host)) keys.push(hashRange(host, 0, host.length))
      }
    }
    lineStart = lineEnd + 1
    if (++lines % yieldEvery === 0) await pause()
  }
  const table = Float64Array.from(keys)
  table.sort()
  return table
}

function contains(table: Float64Array, key: number): boolean {
  let lo = 0
  let hi = table.length - 1
  while (lo <= hi) {
    const mid = (lo + hi) >>> 1
    const v = table[mid]
    if (v === key) return true
    if (v < key) lo = mid + 1
    else hi = mid - 1
  }
  return false
}

/** Whether this host is on the list. */
export function isListed(table: Float64Array | null, host: string | undefined | null): boolean {
  if (!table || table.length === 0 || !host) return false
  let h = host.toLowerCase().replace(/\.$/, '')
  if (h.startsWith('www.')) h = h.slice(4)
  if (!h.includes('.') || isNeverFlagged(h)) return false
  return contains(table, hostKey(h))
}
