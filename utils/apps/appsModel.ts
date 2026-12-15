/**
 * What the start page's app directory shows, kept apart from the screen so it can be tested.
 * Ported from desktop (pages/Dashboard/Apps/appsModel.ts): the directory's cards, categories
 * (largest first, labels tidied), the New shelf (published in the last 30 days), sorting
 * (Featured = as listed, Newest, A–Z), search, and the one-line subtitle under a name.
 */
import type { PublishedApp } from '@/utils/apps/appCatalog'

export interface AppCard {
  name: string
  description: string
  domain: string
  url?: string
  icon?: string
  category?: string
  tags?: string[]
  /** the publisher's identity key */
  publisher?: string
  /** when it was published (ms), if the listing says */
  releasedAt?: number
  /** a wide picture and screenshots, if the publisher gave them (https only) */
  banner?: string
  screenshots?: string[]
  changelog?: string
}

/** For comparing names, domains and descriptions: no protocol, case or trailing slash. */
export const bare = (value = '') =>
  value
    .trim()
    .toLowerCase()
    .replace(/^[a-z][a-z0-9+.-]*:\/\//, '')
    .replace(/\/+$/, '')

/** The address an app opens at: its listed website, or its domain. */
export const appAddress = (app: { url?: string; domain: string }) => app.url || `https://${bare(app.domain)}`

/** The address to open, only when it is a web address (http or https); anything else is refused. */
export function launchableUrl(app: { url?: string; domain: string }): string | null {
  try {
    const url = new URL(appAddress(app))
    return ['http:', 'https:'].includes(url.protocol) ? url.href : null
  } catch {
    return null
  }
}

/** Whether the card's description says more than its title and domain. */
export const describes = (app: AppCard) =>
  !!bare(app.description) && bare(app.description) !== bare(app.name) && bare(app.description) !== bare(app.domain)

/** A picture from a listing, only over https (a listing can't point the app at local files or other schemes). */
export function safeImage(url: string | undefined | null): string | undefined {
  if (!url) return undefined
  try {
    return new URL(url).protocol === 'https:' ? url : undefined
  } catch {
    return undefined
  }
}

/** The directory's listings as cards, with blank categories dropped and launchable ones only. */
export function catalogCards(catalog: PublishedApp[]): AppCard[] {
  const cards: AppCard[] = []
  const seen = new Set<string>()
  for (const { metadata } of catalog) {
    const released = metadata.release_date ? Date.parse(metadata.release_date) : NaN
    const card: AppCard = {
      name: metadata.name?.trim() || bare(metadata.domain),
      description: metadata.description ?? '',
      domain: metadata.domain,
      url: metadata.httpURL,
      icon: safeImage(metadata.icon),
      category: metadata.category?.trim() || undefined,
      tags: metadata.tags,
      publisher: metadata.publisher || undefined,
      releasedAt: Number.isFinite(released) ? released : undefined,
      banner: safeImage(metadata.banner_image_url),
      screenshots: (metadata.screenshot_urls ?? [])
        .map(safeImage)
        .filter((url): url is string => !!url)
        .slice(0, 8),
      changelog: metadata.changelog?.trim() || undefined
    }
    // One card per site: a later listing for a site already shown is a duplicate.
    const key = bare(card.domain)
    if (!key || seen.has(key) || !launchableUrl(card)) continue
    seen.add(key)
    cards.push(card)
  }
  return cards
}

/** Every word typed appears in the app's name, domain, description, category or tags. */
export function matchesSearch(app: AppCard, query: string): boolean {
  const words = query.trim().toLowerCase().split(/\s+/).filter(Boolean)
  if (!words.length) return true
  const haystack = [app.name, app.domain, app.description, app.category, ...(app.tags ?? [])]
    .filter(Boolean)
    .join(' ')
    .toLowerCase()
  return words.every(word => haystack.includes(word))
}

export interface AppCategory {
  key: string
  label: string
  count: number
}

/**
 * A category as people read it: spaces tidied, and a word written all in lower case given its
 * capital ("news" → "News"); "AI" and "Books & Publishing" stay as they are.
 */
export function categoryLabel(raw: string): string {
  return raw
    .trim()
    .replace(/\s+/g, ' ')
    .split(' ')
    .map(word => (/^[a-z]/.test(word) && word === word.toLowerCase() ? word[0].toUpperCase() + word.slice(1) : word))
    .join(' ')
}

/** The categories in the directory, largest first (then by name), ignoring case and spacing. */
export function appCategories(cards: AppCard[]): AppCategory[] {
  const found = new Map<string, AppCategory>()
  for (const card of cards) {
    if (!card.category?.trim()) continue
    const label = categoryLabel(card.category)
    const key = label.toLowerCase()
    const entry = found.get(key)
    if (entry) entry.count++
    else found.set(key, { key, label, count: 1 })
  }
  return [...found.values()].sort((a, b) => b.count - a.count || a.label.localeCompare(b.label))
}

export const ALL_CATEGORIES = 'all'

/** The category chosen, while the directory still has it; otherwise all. */
export function effectiveCategory(chosen: string, categories: AppCategory[]): string {
  return categories.some(category => category.key === chosen) ? chosen : ALL_CATEGORIES
}

export function inCategory(app: AppCard, category: string): boolean {
  return category === ALL_CATEGORIES || (!!app.category && categoryLabel(app.category).toLowerCase() === category)
}

/** The categories shown as chips (at least `min` apps, at most `max`), and the rest for More. */
export function splitCategories(categories: AppCategory[], min = 3, max = 6): { shown: AppCategory[]; more: AppCategory[] } {
  const shown = categories.filter(category => category.count >= min).slice(0, max)
  return { shown, more: categories.filter(category => !shown.includes(category)) }
}

/** A listing's one-line subtitle: its description's first sentence, as the stores show under a name. */
export function subtitleOf(app: Pick<AppCard, 'description'>): string {
  const text = (app.description || '').replace(/\s+/g, ' ').trim()
  const end = text.search(/[.!?](\s|$)/)
  return end > 0 && end < 140 ? text.slice(0, end + 1) : text
}

export const NEW_DAYS = 30
/** Published in the last month. */
export const isNew = (app: Pick<AppCard, 'releasedAt'>, now = Date.now()) =>
  !!app.releasedAt && app.releasedAt <= now && now - app.releasedAt < NEW_DAYS * 86_400_000

/** The latest listings, newest first, for the New shelf. */
export function newestApps(cards: AppCard[], count = 8, now = Date.now()): AppCard[] {
  return cards
    .filter(card => isNew(card, now))
    .sort((a, b) => (b.releasedAt ?? 0) - (a.releasedAt ?? 0))
    .slice(0, count)
}

export type DiscoverSort = 'featured' | 'newest' | 'name'
export const DISCOVER_SORTS: readonly DiscoverSort[] = ['featured', 'newest', 'name']

export const isDiscoverSort = (value: unknown): value is DiscoverSort =>
  typeof value === 'string' && (DISCOVER_SORTS as readonly string[]).includes(value)

/** The directory in the chosen order: as listed, newest first, or A–Z. */
export function sortDiscover(cards: AppCard[], sort: DiscoverSort, locale?: string): AppCard[] {
  if (sort === 'newest') return [...cards].sort((a, b) => (b.releasedAt ?? 0) - (a.releasedAt ?? 0))
  if (sort === 'name') {
    let collator: Intl.Collator
    try {
      collator = new Intl.Collator(locale, { sensitivity: 'base', numeric: true })
    } catch {
      collator = new Intl.Collator(undefined, { sensitivity: 'base', numeric: true })
    }
    return [...cards].sort((a, b) => collator.compare(a.name, b.name))
  }
  return cards
}

/** The directory for one screen: in a category, matching a search, in the chosen order. */
export function directoryView(cards: AppCard[], opts: { category: string; search?: string; sort: DiscoverSort; locale?: string }): AppCard[] {
  return sortDiscover(
    cards.filter(app => inCategory(app, opts.category) && matchesSearch(app, opts.search ?? '')),
    opts.sort,
    opts.locale
  )
}

/** The directory listing for a site, if it has one (the site's host, `www.` aside). */
export function cardForHost(cards: AppCard[], host: string): AppCard | undefined {
  const site = bare(host).replace(/[/?#].*$/, '').replace(/^www\./, '')
  if (!site) return undefined
  return cards.find(card => {
    if (bare(card.domain).replace(/^www\./, '') === site) return true
    try {
      return !!card.url && new URL(card.url).hostname.toLowerCase().replace(/^www\./, '') === site
    } catch {
      return false
    }
  })
}
