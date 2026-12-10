/**
 * Ranking for the address bar's search (components/browser/AddressBar.tsx) and the wallet
 * Settings tab's search field. Ported from desktop (components/shell/paletteSearch.ts and the
 * content half of paletteContent.ts). Pure, so it can be tested without a device.
 *
 * Ranking, best first, within each field (title, then keywords, then subtitle):
 *   1. the field starts with the query          "pay"    → "Payments"
 *   2. a word in the field starts with it       "net"    → "Switch network"
 *   3. every query word starts a word           "sw net" → "Switch network"
 *   4. the query appears anywhere               "work"   → "Switch network"
 *   5. the query's letters appear in order      "bkup"   → "Backup and recovery"
 * Case and accents are ignored. Keywords and subtitles count only from 3 up (word starts).
 * Keys, addresses and txids match only from their start, from MIN_PREFIX characters; amounts
 * from two digits.
 */

export interface Searchable {
  id: string
  title: string
  subtitle?: string
  keywords?: string[]
  /** search-only rows (each setting) are held to word starts on their title too */
  searchOnly?: boolean
}

const normalise = (text: string) =>
  text
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .toLowerCase()
    .trim()
const words = (text: string) => text.split(/[^\p{L}\p{N}]+/u).filter(Boolean)

/** How well one field matches: 0 for no match; higher is better (tiers 1 to 5, plus a fraction for fuzzy). */
export function fieldScore(field: string, query: string): number {
  const text = normalise(field)
  const q = normalise(query)
  if (!q || !text) return 0
  if (text.startsWith(q)) return 5
  const fieldWords = words(text)
  if (fieldWords.some(word => word.startsWith(q))) return 4
  const queryWords = words(q)
  if (queryWords.length > 1 && queryWords.every(qw => fieldWords.some(word => word.startsWith(qw)))) return 3
  if (text.includes(q)) return 2
  const letters = q.replace(/\s+/g, '')
  let at = -1
  let gaps = 0
  for (const ch of letters) {
    const next = text.indexOf(ch, at + 1)
    if (next < 0) return 0
    if (at >= 0 && next > at + 1) gaps++
    at = next
  }
  return 1 + 0.5 / (1 + gaps)
}

const WORD_TIER = 3
const atWordStart = (score: number) => (score >= WORD_TIER ? score : 0)

/** A row's score for a query, title first. 0 = not a match. */
export function scoreCommand(command: Searchable, query: string): number {
  const looseTitle = fieldScore(command.title, query)
  const title = command.searchOnly ? atWordStart(looseTitle) : looseTitle
  const keyword = Math.max(0, ...(command.keywords || []).map(k => atWordStart(fieldScore(k, query))))
  const subtitle = command.subtitle ? atWordStart(fieldScore(command.subtitle, query)) : 0
  return Math.max(title ? title * 10 + 2 : 0, keyword ? keyword * 10 + 1 : 0, subtitle ? subtitle * 10 : 0)
}

/** Rows matching the query, best first (equal scores keep their order). */
export function searchCommands<T extends Searchable>(commands: T[], query: string): T[] {
  if (!query.trim()) return commands.filter(c => !c.searchOnly)
  return commands
    .map((command, index) => ({ command, index, score: scoreCommand(command, query) }))
    .filter(entry => entry.score > 0)
    .sort((a, b) => b.score - a.score || a.index - b.index)
    .map(entry => entry.command)
}

/* ------------------------------------------ content ------------------------------------------ */

export const MIN_PREFIX = 4

export interface ContentItem extends Searchable {
  /** matched only from their start: keys, addresses, txids, amounts */
  prefixes?: string[]
  /** breaks ties between equal matches, higher first */
  rank?: number
}

/** How a prefix-only field matches (as a keyword's word-start match), 0 for none. */
export function prefixScore(prefixes: string[] | undefined, query: string): number {
  if (!prefixes?.length) return 0
  const q = normalise(query).replace(/^@/, '')
  const digits = q.replace(/[\s,._'+\-−]/g, '')
  const numeric = /^\d+$/.test(digits)
  return prefixes.some(prefix => {
    const value = normalise(prefix)
    if (/^\d+$/.test(value)) return numeric && digits.length >= 2 && value.startsWith(digits)
    return q.length >= MIN_PREFIX && value.startsWith(q)
  })
    ? 41
    : 0
}

/** The item's score on the commands' scale; a fuzzy-only match counts on the title alone. */
export function scoreContent(item: ContentItem, query: string): number {
  if (!normalise(query)) return 0
  const prefix = prefixScore(item.prefixes, query)
  const full = scoreCommand({ id: item.id, title: item.title, keywords: item.keywords }, query)
  const best = Math.max(full, prefix)
  if (best >= 20) return best
  const title = fieldScore(item.title, query)
  return title > 0 && normalise(query).replace(/\s+/g, '').length >= 2 ? title * 10 + 2 : 0
}

/** Matches in one section, best first; equal matches by rank, then in the given order. */
export function searchContent<T extends ContentItem>(items: T[], query: string): T[] {
  const seen = new Set<string>()
  return items
    .filter(item => (seen.has(item.id) ? false : (seen.add(item.id), true)))
    .map((item, index) => ({ item, index, score: scoreContent(item, query) }))
    .filter(entry => entry.score > 0)
    .sort((a, b) => b.score - a.score || (b.item.rank ?? 0) - (a.item.rank ?? 0) || a.index - b.index)
    .map(entry => entry.item)
}

/* ----------------------------------------- builders ----------------------------------------- */

const shortValue = (value: string) => (value.length > 16 ? `${value.slice(0, 8)}…${value.slice(-6)}` : value)

export type PaletteTarget = { type: 'route'; path: string } | { type: 'url'; url: string }

export interface PaletteContent extends ContentItem {
  target: PaletteTarget
  /** what the leading tile shows: a site's icon */
  iconUrl?: string
}

export interface ContactLike {
  kind: 'identity' | 'address'
  recipient: string
  name: string
  favourite?: boolean
  handle?: string
}

/** The Contact screen for one saved contact (as ContactsScreen opens it). */
export const contactPath = (contact: Pick<ContactLike, 'kind' | 'recipient'>) =>
  contact.kind === 'address'
    ? `/contact?address=${encodeURIComponent(contact.recipient)}`
    : `/contact?identityKey=${encodeURIComponent(contact.recipient)}`

export function contactItems(contacts: ContactLike[], words: { address: string }): PaletteContent[] {
  return contacts
    .filter(contact => contact?.recipient)
    .map(contact => {
      const name = contact.name?.trim()
      return {
        id: `contact:${contact.recipient.toLowerCase()}`,
        title: name || shortValue(contact.recipient),
        subtitle:
          [contact.handle, contact.kind === 'address' ? words.address : '', name ? shortValue(contact.recipient) : '']
            .filter(Boolean)
            .join(' · ') || undefined,
        keywords: [contact.handle].filter((word): word is string => !!word),
        prefixes: [contact.recipient],
        rank: contact.favourite ? 1 : 0,
        target: { type: 'route', path: contactPath(contact) }
      }
    })
}

export interface AppLike {
  name?: string
  domain: string
  url?: string
  icon?: string
  category?: string
  tags?: string[]
}

const bareDomain = (value = '') =>
  value
    .trim()
    .toLowerCase()
    .replace(/^[a-z][a-z0-9+.-]*:\/\//, '')
    .replace(/\/+$/, '')

/** The address an app opens at (http or https only). */
export function appLaunchUrl(app: { url?: string; domain: string }): string | null {
  try {
    const url = new URL(app.url || `https://${bareDomain(app.domain)}`)
    return ['http:', 'https:'].includes(url.protocol) ? url.href : null
  } catch {
    return null
  }
}

/** Directory apps as rows; apps that can't be opened (not http or https) are left out. */
export function appItems(directory: AppLike[]): PaletteContent[] {
  const rows: PaletteContent[] = []
  for (const app of directory) {
    if (!app?.domain) continue
    const url = appLaunchUrl(app)
    if (!url) continue
    const name = app.name?.trim() || bareDomain(app.domain)
    rows.push({
      id: `app:${bareDomain(app.domain)}`,
      title: name,
      subtitle: [bareDomain(app.domain), app.category].filter(Boolean).join(' · '),
      keywords: [bareDomain(app.domain), app.category, ...(app.tags ?? [])].filter((w): w is string => !!w),
      target: { type: 'url', url },
      iconUrl: url
    })
  }
  return rows
}

export interface ActivityLike {
  txid?: string
  satoshis: number
  title: string
  /** the amount as shown, or '' when amounts are hidden */
  amount?: string
}

/** Activity on one transaction: its detail view (Activity reads ?open=<txid>). */
export const activityPath = (txid: string) => `/wallet/activity?open=${encodeURIComponent(txid)}`

/** Recent actions as rows, newest first. Amounts match only when shown. */
export function activityItems(actions: ActivityLike[]): PaletteContent[] {
  return actions
    .filter(action => !!action?.txid)
    .map((action, index) => ({
      id: `activity:${action.txid}`,
      title: action.title,
      subtitle: action.amount || undefined,
      prefixes: [action.txid!, ...(action.amount ? [String(Math.abs(action.satoshis))] : [])],
      rank: -index,
      target: { type: 'route', path: activityPath(action.txid!) }
    }))
}
