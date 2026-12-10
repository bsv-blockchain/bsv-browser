/**
 * The tabs screen's logic, kept pure so it runs in tests: groups, ordering, the inactive split,
 * grouping by site (Arc's Tidy, without AI), search, migration of saved tabs, wallet badges and
 * the drag-and-drop grid maths. The store (stores/TabStore.tsx) and the screen
 * (components/browser/TabsOverview.tsx) call these; nothing here touches React or storage.
 */
import {
  PROFILE_COLOR_IDS,
  isProfileColorId,
  type ProfileColorId
} from '@bsv/expo-wallet-toolbox/core/profiles/profileColors'
import { normalizeHost } from '@/utils/lookalike'

/** The fields of a tab this module reads. */
export interface TabLike {
  id: number
  url: string
  title?: string
  isPrivate?: boolean
  lastActiveAt?: number
  groupId?: string
  pinned?: boolean
}

/** A named set of tabs, coloured from the profile palette. Private tabs are never in one. */
export interface TabGroup {
  id: string
  name: string
  color: ProfileColorId
  createdAt: number
}

/** One cell of the tabs screen: a tab, or a group drawn as one card. */
export type TabItem<T extends TabLike = TabLike> =
  { kind: 'tab'; key: string; tab: T } | { kind: 'group'; key: string; group: TabGroup; tabs: T[] }

// ── Hosts ───────────────────────────────────────────────────────────────────────────────────

/** The site a tab shows, folded the way wallet grants are ("www." and ports dropped); '' for non-web pages. */
export function siteHost(url: string | undefined | null): string {
  if (!url || !/^https?:\/\//i.test(url)) return ''
  return normalizeHost(url)
}

/** A short site name for a group made from a host: "news.example.co.uk" → "news.example.co.uk", "example.com" → "example.com". */
export function siteGroupName(host: string): string {
  return host.replace(/^www\./, '')
}

// ── Search ──────────────────────────────────────────────────────────────────────────────────

/** Tabs whose title or address contains the query, in their order. Searches inside groups too. */
export function filterTabs<T extends TabLike>(tabs: readonly T[], query: string): T[] {
  const q = query.trim().toLowerCase()
  if (!q) return tabs.slice()
  return tabs.filter(tab => (tab.title || '').toLowerCase().includes(q) || (tab.url || '').toLowerCase().includes(q))
}

// ── Inactive tabs (Chrome) ──────────────────────────────────────────────────────────────────

export type InactiveFoldAfter = 'never' | 'days7' | 'days14' | 'days21'

const DAY_MS = 24 * 60 * 60 * 1000
export const INACTIVE_FOLD_MS: Record<InactiveFoldAfter, number> = {
  never: Infinity,
  days7: 7 * DAY_MS,
  days14: 14 * DAY_MS,
  days21: 21 * DAY_MS
}

/**
 * Tabs not opened for `afterMs` fold into "Inactive tabs". Never the active tab, a private tab or
 * a tab in a group (a group is something the person arranged on purpose). A tab with no
 * `lastActiveAt` (saved by an older version) counts as just used.
 */
export function splitInactive<T extends TabLike>(
  tabs: readonly T[],
  opts: { now: number; afterMs: number; activeId: number }
): { recent: T[]; inactive: T[] } {
  const recent: T[] = []
  const inactive: T[] = []
  const cutoff = opts.now - opts.afterMs
  for (const tab of tabs) {
    const stale =
      Number.isFinite(opts.afterMs) &&
      tab.id !== opts.activeId &&
      !tab.isPrivate &&
      !tab.groupId &&
      !tab.pinned &&
      (tab.lastActiveAt ?? opts.now) < cutoff
    ;(stale ? inactive : recent).push(tab)
  }
  return { recent, inactive }
}

// ── Groups ──────────────────────────────────────────────────────────────────────────────────

/**
 * The screen's cells in tab order: an ungrouped tab is one cell; a group is one cell, placed
 * where its first tab is. A tab whose group is unknown shows on its own.
 */
export function buildTabItems<T extends TabLike>(tabs: readonly T[], groups: readonly TabGroup[]): TabItem<T>[] {
  const byId = new Map(groups.map(g => [g.id, g]))
  const members = new Map<string, T[]>()
  for (const tab of tabs) {
    if (tab.groupId && byId.has(tab.groupId)) {
      const list = members.get(tab.groupId) ?? []
      list.push(tab)
      members.set(tab.groupId, list)
    }
  }
  const items: TabItem<T>[] = []
  const placed = new Set<string>()
  for (const tab of tabs) {
    const group = tab.groupId ? byId.get(tab.groupId) : undefined
    if (!group) {
      items.push({ kind: 'tab', key: `t${tab.id}`, tab })
    } else if (!placed.has(group.id)) {
      placed.add(group.id)
      items.push({ kind: 'group', key: `g${group.id}`, group, tabs: members.get(group.id) ?? [] })
    }
  }
  return items
}

/** Pinned tabs first, each part keeping its order (Safari and Chrome keep pinned tabs at the front). */
export function pinnedFirst<T extends Pick<TabLike, 'pinned'>>(tabs: readonly T[]): T[] {
  return [...tabs.filter(t => t.pinned), ...tabs.filter(t => !t.pinned)]
}

export type ArrangeBy = 'site' | 'title'

/**
 * Safari's Arrange tabs: by site (then title) or by title. Pinned tabs stay first, in their own
 * order; a group's tabs stay together, placed by their first tab. Returns tab ids in the new order.
 */
export function arrangeTabs<T extends TabLike>(tabs: readonly T[], by: ArrangeBy): number[] {
  const label = (t: T) => (t.title || t.url || '').toLocaleLowerCase()
  const key = (t: T) => (by === 'site' ? `${siteHost(t.url)}\u0000${label(t)}` : label(t))
  const pinned = tabs.filter(t => t.pinned)
  const blocks: T[][] = []
  const byGroup = new Map<string, T[]>()
  for (const tab of tabs) {
    if (tab.pinned) continue
    if (tab.groupId) {
      const block = byGroup.get(tab.groupId)
      if (block) {
        block.push(tab)
        continue
      }
      const fresh = [tab]
      byGroup.set(tab.groupId, fresh)
      blocks.push(fresh)
    } else blocks.push([tab])
  }
  const sorted = blocks
    .map((block, i) => ({ block, i, k: key(block[0]) }))
    .sort((a, b) => (a.k < b.k ? -1 : a.k > b.k ? 1 : a.i - b.i))
  return [...pinned, ...sorted.flatMap(s => s.block)].map(t => t.id)
}

/** The tabs a cell stands for. */
export const itemTabs = <T extends TabLike>(item: TabItem<T>): T[] => (item.kind === 'tab' ? [item.tab] : item.tabs)

/** The first colour no live group wears yet, or the least used one. */
export function nextGroupColor(groups: readonly TabGroup[], tabs: readonly TabLike[]): ProfileColorId {
  const live = new Set(tabs.map(t => t.groupId).filter(Boolean))
  const used = new Map<ProfileColorId, number>()
  for (const g of groups) if (live.has(g.id)) used.set(g.color, (used.get(g.color) ?? 0) + 1)
  let best: ProfileColorId = PROFILE_COLOR_IDS[0]
  let bestCount = Infinity
  for (const id of PROFILE_COLOR_IDS) {
    const n = used.get(id) ?? 0
    if (n < bestCount) {
      best = id
      bestCount = n
    }
  }
  return best
}

let groupSeq = 0
/** A group id unique on this device. */
export function newGroupId(now = Date.now()): string {
  groupSeq = (groupSeq + 1) % 1e6
  return `g${now.toString(36)}${groupSeq.toString(36)}`
}

/**
 * Sites with `min` or more ungrouped, non-private tabs, biggest first: the "Group tabs by site"
 * suggestions. Each lists its tabs in tab order.
 */
export function clusterByHost<T extends TabLike>(tabs: readonly T[], min = 3): { host: string; tabIds: number[] }[] {
  const byHost = new Map<string, number[]>()
  for (const tab of tabs) {
    if (tab.isPrivate || tab.groupId) continue
    const host = siteHost(tab.url)
    if (!host) continue
    const list = byHost.get(host) ?? []
    list.push(tab.id)
    byHost.set(host, list)
  }
  return [...byHost.entries()]
    .filter(([, ids]) => ids.length >= min)
    .map(([host, tabIds]) => ({ host, tabIds }))
    .sort((a, b) => b.tabIds.length - a.tabIds.length || a.host.localeCompare(b.host))
}

// ── Ordering ────────────────────────────────────────────────────────────────────────────────

/** `list` with the element at `from` moved to `to` (both clamped). Returns a new array. */
export function moveIndex<T>(list: readonly T[], from: number, to: number): T[] {
  const out = list.slice()
  if (from < 0 || from >= out.length) return out
  const target = Math.max(0, Math.min(out.length - 1, to))
  const [moved] = out.splice(from, 1)
  out.splice(target, 0, moved)
  return out
}

/**
 * Reorders tabs after a cell was dragged from cell `from` to cell `to` of `items`. A group moves
 * with all its tabs, kept together. Tabs not in `items` (another page, folded inactive tabs) keep
 * their places relative to each other, after the moved block's neighbours. Returns tab ids in
 * their new order.
 */
export function reorderByItems<T extends TabLike>(
  allTabs: readonly T[],
  items: readonly TabItem<T>[],
  from: number,
  to: number
): number[] {
  const ids = allTabs.map(t => t.id)
  if (from === to || from < 0 || to < 0 || from >= items.length || to >= items.length) return ids
  const moving = new Set(itemTabs(items[from]).map(t => t.id))
  const rest = ids.filter(id => !moving.has(id))
  const block = ids.filter(id => moving.has(id))
  // Insert before the target cell's first tab when moving up, after its last tab when moving down.
  const targetTabs = itemTabs(items[to]).map(t => t.id)
  let at: number
  if (to < from) at = rest.indexOf(targetTabs[0])
  else at = rest.indexOf(targetTabs[targetTabs.length - 1]) + 1
  if (at < 0) at = to < from ? 0 : rest.length
  return [...rest.slice(0, at), ...block, ...rest.slice(at)]
}

/** The index a cell sits at once one cell is lifted from `from` and hovers over `to`. */
export function shiftedIndex(index: number, from: number, to: number): number {
  'worklet'
  if (from < 0 || to < 0 || index === from) return index
  if (from < to && index > from && index <= to) return index - 1
  if (to < from && index >= to && index < from) return index + 1
  return index
}

/**
 * The cell under a dragged card's centre: the card started at cell `start` of a grid with `cols`
 * columns and cells `pitchX` by `pitchY` apart, and has moved by (dx, dy). Also says whether the
 * centre is near the middle of that cell (`inner`), which is how a drop onto a card is told apart
 * from a drop between cards.
 */
export function cellAt(
  start: number,
  dx: number,
  dy: number,
  grid: { cols: number; pitchX: number; pitchY: number; count: number }
): { index: number; inner: boolean } {
  'worklet'
  const cols = Math.max(1, grid.cols)
  const col0 = start % cols
  const row0 = Math.floor(start / cols)
  const fx = col0 + dx / Math.max(1, grid.pitchX)
  const fy = row0 + dy / Math.max(1, grid.pitchY)
  const col = Math.max(0, Math.min(cols - 1, Math.round(fx)))
  const rows = Math.max(1, Math.ceil(grid.count / cols))
  const row = Math.max(0, Math.min(rows - 1, Math.round(fy)))
  const index = Math.max(0, Math.min(grid.count - 1, row * cols + col))
  const inner = Math.abs(fx - col) < 0.3 && Math.abs(fy - row) < 0.3
  return { index, inner }
}

// ── Persistence ─────────────────────────────────────────────────────────────────────────────

/**
 * Saved groups as they come off disk, cleaned: bad entries dropped, colours checked, and only
 * groups some saved tab still points at. Older versions saved no groups at all.
 */
export function migrateGroups(raw: unknown, tabs: readonly { groupId?: unknown }[]): TabGroup[] {
  if (!Array.isArray(raw)) return []
  const used = new Set(tabs.map(t => (typeof t.groupId === 'string' ? t.groupId : '')).filter(Boolean))
  const seen = new Set<string>()
  const out: TabGroup[] = []
  for (const g of raw) {
    if (!g || typeof g !== 'object') continue
    const { id, name, color, createdAt } = g as Record<string, unknown>
    if (typeof id !== 'string' || !id || seen.has(id) || !used.has(id)) continue
    seen.add(id)
    out.push({
      id,
      name: typeof name === 'string' ? name.slice(0, 60) : '',
      color: isProfileColorId(color) ? color : PROFILE_COLOR_IDS[out.length % PROFILE_COLOR_IDS.length],
      createdAt: Number.isFinite(createdAt) ? (createdAt as number) : 0
    })
  }
  return out
}

/**
 * A saved tab made current: tabs from older versions carry no group, and a private tab or a tab
 * whose group is gone loses its group.
 */
export function migrateTabGroup<T extends object>(
  tab: T,
  groupIds: ReadonlySet<string>
): Omit<T, 'groupId'> & { groupId?: string } {
  const { groupId, ...rest } = tab as T & { groupId?: unknown }
  const isPrivate = (tab as { isPrivate?: unknown }).isPrivate
  if (typeof groupId === 'string' && groupId && !isPrivate && groupIds.has(groupId)) return { ...rest, groupId }
  return rest
}

// ── Wallet ──────────────────────────────────────────────────────────────────────────────────

export type TabWalletStatus = 'none' | 'connected' | 'waiting' | 'blocked'

/**
 * What a tab's badge says about its site and the wallet: a request waiting for an answer beats
 * blocked, which beats has access ("connected"). Hosts in the sets are folded with `siteHost`.
 */
export function walletStatusFor(
  host: string,
  sets: { waiting: ReadonlySet<string>; blocked: ReadonlySet<string>; connected: ReadonlySet<string> }
): TabWalletStatus {
  if (!host) return 'none'
  if (sets.waiting.has(host)) return 'waiting'
  if (sets.blocked.has(host)) return 'blocked'
  if (sets.connected.has(host)) return 'connected'
  return 'none'
}

/**
 * Closing `tab` should offer Disconnect when its site holds an "Until I lock" approval and no
 * other open tab is on the same site. Private tabs end theirs by themselves (see the store).
 */
export function shouldOfferDisconnect(
  tab: TabLike,
  openTabs: readonly TabLike[],
  sessionHosts: ReadonlySet<string>
): boolean {
  if (tab.isPrivate) return false
  const host = siteHost(tab.url)
  if (!host || !sessionHosts.has(host)) return false
  return !openTabs.some(other => other.id !== tab.id && siteHost(other.url) === host)
}
