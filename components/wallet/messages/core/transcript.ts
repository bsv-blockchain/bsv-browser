/**
 * Chat history on this device, in encrypted pages (kv.ts seals every value).
 *
 * Per chat:
 * - `idx/<chat>`: the page list, oldest first: `{ n, first, last, count }` per page;
 * - `page/<chat>/<n>`: up to about PAGE_MAX messages, oldest first;
 * - `sum/<chat>`: what the chat list shows (last message, unread count, how many messages).
 *
 * Opening Messages reads the summaries only; a thread loads its newest pages, and earlier ones as
 * the person scrolls up. A message keeps its id, so writing it again (history from another device,
 * a reaction) merges instead of duplicating.
 *
 * Everything that touches one chat runs one at a time (`locked`): messages, history and reactions
 * arrive concurrently, and each write reads and rewrites a whole page.
 *
 * Kept in memory only, so the hot paths stay cheap with big chats: the id → page map of the chat
 * last written in bulk (history arrives as many parts of one chat; without it, every part would
 * decrypt the whole chat again), the read marker each unread count was counted against (a new
 * message adds to it instead of recounting), and each chat's loaded messages as one list, rebuilt
 * only when that chat changes.
 */
import type { Kv } from './kv'
import { getJson, setJson } from './kv'

export interface StoredMessage {
  id: string
  chat: string
  at: string
  own: boolean
  person: string
  reactions?: Record<string, string[]>
  /** a reply in the thread under this message (shown in the thread, not the chat) */
  thread?: string
  /** a thread reply also posted to the chat */
  alsoChat?: boolean
  /** changed by its sender (ISO) */
  edited?: string
  /** removed by its sender or an admin */
  deleted?: boolean
}

export interface PageRef { n: number; first: string; last: string; count: number }

export interface ChatTotals {
  /** the newest message */
  last?: StoredMessage
  /** messages not from me, newer than the read marker */
  unread: number
  count: number
}

/** A page splits in two above this; new pages start empty. */
export const PAGE_MAX = 300
const PAGE_SPLIT = 200
/** Writes of more messages than this (history, backups) look ids up across the whole chat. */
const BULK = 20

/** Devices stamp a message when it reaches them, so one message's times can differ a little. */
const MERGE_WINDOW_MS = 3 * 86_400_000
const shift = (iso: string, ms: number): string => {
  const t = Date.parse(iso)
  return Number.isFinite(t) ? new Date(t + ms).toISOString() : iso
}

const pageKey = (chat: string, n: number) => `page/${chat}/${String(n).padStart(6, '0')}`

interface Loaded {
  index: PageRef[]
  pages: Map<number, StoredMessage[]>
  /** the oldest page in the thread's window (index position) */
  oldest: number
  /** the thread asked for its pages at least once */
  shown: boolean
}

/** Shown in the chat itself: not a reply kept in a thread. */
export const inChat = (m: StoredMessage): boolean => !m.thread || !!m.alsoChat
/** Thread replies count in the thread (and the Threads view), not in the chat's unread. */
const isUnread = (m: StoredMessage, readAt: string): boolean => !m.own && m.at > readAt && inChat(m)
/** A chat with nothing stored: one object, so a summary built from it can be kept by identity. */
const NO_TOTALS: ChatTotals = Object.freeze({ unread: 0, count: 0 })

export class Transcript<M extends StoredMessage = StoredMessage> {
  private sums = new Map<string, ChatTotals>()
  private loaded = new Map<string, Loaded>()
  private locks = new Map<string, Promise<unknown>>()
  /** The chat last written in bulk, and where each of its messages is (kept up to date by later writes). */
  private bulkIds: { chat: string; ids: Map<string, number> } | null = null
  /** The read marker each chat's stored unread count was counted against. */
  private countedAt = new Map<string, string>()
  /** Bumps whenever a chat's loaded messages may have changed. */
  private versions = new Map<string, number>()
  private views = new Map<string, { version: number; list: StoredMessage[] }>()

  constructor (private readonly kv: Kv) {}

  /** Runs `fn` after everything else queued for this chat. `writes`: it may change the chat's messages. */
  private locked<T> (chat: string, fn: () => Promise<T>, writes = true): Promise<T> {
    const before = this.locks.get(chat) ?? Promise.resolve()
    const body = writes
      ? async () => { try { return await fn() } finally { this.versions.set(chat, (this.versions.get(chat) ?? 0) + 1) } }
      : fn
    const run = before.then(body, body)
    const tail = run.catch(() => undefined)
    this.locks.set(chat, tail)
    void tail.then(() => { if (this.locks.get(chat) === tail) this.locks.delete(chat) })
    return run
  }

  /** Reads the summaries (and, once, moves history stored the old way, one row per message, into pages). */
  async open (readAtOf: (chat: string) => string | undefined): Promise<void> {
    this.readAtOf = readAtOf
    const legacy = await this.kv.keys('msg/')
    if (legacy.length) await this.migrate(legacy, readAtOf)
    for (const key of await this.kv.keys('sum/')) {
      const sum = await getJson<ChatTotals>(this.kv, key)
      if (sum) this.sums.set(key.slice(4), sum)
    }
  }

  private async migrate (keys: string[], readAtOf: (chat: string) => string | undefined) {
    const byChat = new Map<string, StoredMessage[]>()
    for (const key of keys) {
      const m = await getJson<StoredMessage>(this.kv, key)
      if (!m || typeof m.chat !== 'string') continue
      const list = byChat.get(m.chat) ?? []
      list.push(m)
      byChat.set(m.chat, list)
    }
    for (const [chat, list] of byChat) await this.putMany(chat, list as M[], readAtOf(chat))
    for (const key of keys) await this.kv.delete(key)
  }

  totals (chat: string): ChatTotals { return this.sums.get(chat) ?? NO_TOTALS }

  /** Bumps whenever the chat's stored messages may have changed (for caching reads). */
  versionOf (chat: string): number { return this.versions.get(chat) ?? 0 }

  // ── Reading (callers hold the chat's lock) ─────────────────────────────────

  private async entryOf (chat: string): Promise<Loaded> {
    let entry = this.loaded.get(chat)
    if (!entry) {
      const index = await getJson<PageRef[]>(this.kv, `idx/${chat}`) ?? []
      // A chat with nothing stored yet has nothing to load: it shows what's written from now on.
      entry = { index, pages: new Map(), oldest: index.length, shown: index.length === 0 }
      this.loaded.set(chat, entry)
    }
    return entry
  }

  private async page (chat: string, entry: Loaded, n: number): Promise<StoredMessage[]> {
    let list = entry.pages.get(n)
    if (!list) {
      list = await getJson<StoredMessage[]>(this.kv, pageKey(chat, n)) ?? []
      entry.pages.set(n, list)
    }
    return list
  }

  /** Drops cached pages outside the thread's window (after a bulk write or a full read). */
  private evict (entry: Loaded) {
    const keep = new Set(entry.index.slice(entry.oldest).map(r => r.n))
    for (const n of [...entry.pages.keys()]) if (!keep.has(n)) entry.pages.delete(n)
  }

  /** Loads the newest pages of a chat (at least `min` messages, when there are that many). */
  load (chat: string, min = 100): Promise<void> {
    return this.locked(chat, async () => {
      const entry = await this.entryOf(chat)
      entry.shown = true
      let have = 0
      for (let i = entry.index.length - 1; i >= 0; i--) {
        if (i < entry.oldest) entry.oldest = i
        have += (await this.page(chat, entry, entry.index[i].n)).length
        if (have >= min) break
      }
    })
  }

  /** Loads one more page of earlier messages. False when there are none left. */
  loadOlder (chat: string): Promise<boolean> {
    return this.locked(chat, async () => {
      const entry = await this.entryOf(chat)
      entry.shown = true
      if (entry.oldest <= 0) return false
      entry.oldest -= 1
      await this.page(chat, entry, entry.index[entry.oldest].n)
      return entry.oldest > 0
    })
  }

  /** Every message of a chat, oldest first, read without keeping it in memory. */
  readAll (chat: string): Promise<M[]> {
    return this.locked(chat, async () => {
      const entry = await this.entryOf(chat)
      const out: StoredMessage[] = []
      for (const ref of entry.index) out.push(...(entry.pages.get(ref.n) ?? await getJson<StoredMessage[]>(this.kv, pageKey(chat, ref.n)) ?? []))
      return out as M[]
    }, false)
  }

  hasOlder (chat: string): boolean {
    const entry = this.loaded.get(chat)
    return entry ? entry.oldest > 0 : (this.sums.get(chat)?.count ?? 0) > 0
  }

  /** The thread asked for this chat's pages (`load`) already. */
  isLoaded (chat: string): boolean { return !!this.loaded.get(chat)?.shown }

  /**
   * The loaded messages of a chat, oldest first. The same list (don't change it) until the chat
   * changes, so a screen can tell nothing changed by identity.
   */
  loadedOf (chat: string): M[] {
    const entry = this.loaded.get(chat)
    if (!entry || !entry.shown) return []
    const version = this.versions.get(chat) ?? 0
    const view = this.views.get(chat)
    if (view && view.version === version) return view.list as M[]
    const out: StoredMessage[] = []
    for (let i = entry.oldest; i < entry.index.length; i++) {
      const list = entry.pages.get(entry.index[i].n)
      if (list) for (const m of list) out.push(m)
    }
    this.views.set(chat, { version, list: out })
    return out as M[]
  }

  /**
   * Messages by id, read only from the pages whose time span covers each one's time (a copy's
   * stored time can differ a little, hence the window). Pages read here stay cached, so reading the
   * same thread again after a change is memory only. Ids not found are left out. A thread in a chat
   * of 50,000 messages reads 2 or 3 pages instead of all 167 (`readAll`, about 300 ms).
   */
  pick (chat: string, refs: Array<{ id: string; at: string }>): Promise<M[]> {
    return this.locked(chat, async () => {
      const entry = await this.entryOf(chat)
      const want = new Set(refs.map(r => r.id))
      const found = new Map<string, StoredMessage>()
      const scan = async (window: number) => {
        for (const ref of entry.index) {
          if (found.size === want.size) return
          if (!refs.some(r => !found.has(r.id) && ref.last >= shift(r.at, -window) && ref.first <= shift(r.at, window))) continue
          for (const m of await this.page(chat, entry, ref.n)) if (want.has(m.id)) found.set(m.id, m)
        }
      }
      await scan(10 * 60_000)
      if (found.size < want.size) await scan(MERGE_WINDOW_MS)
      return [...found.values()].sort((a, b) => a.at.localeCompare(b.at)) as M[]
    }, false)
  }

  /** Finds a message by id, newest pages first. */
  find (chat: string, id: string, maxPages = 20): Promise<M | undefined> {
    return this.locked(chat, async () => (await this.locate(chat, await this.entryOf(chat), id, maxPages))?.message as M | undefined, false)
  }

  private async locate (chat: string, entry: Loaded, id: string, maxPages: number): Promise<{ ref: PageRef; list: StoredMessage[]; at: number; message: StoredMessage } | undefined> {
    for (let i = entry.index.length - 1, seen = 0; i >= 0 && seen < maxPages; i--, seen++) {
      const list = await this.page(chat, entry, entry.index[i].n)
      const at = list.findIndex(m => m.id === id)
      if (at >= 0) return { ref: entry.index[i], list, at, message: list[at] }
    }
    return undefined
  }

  // ── Writing ────────────────────────────────────────────────────────────────

  /** Adds a message, or replaces the stored copy with the same id (its reactions included). */
  async put (m: M, readAt?: string): Promise<void> { await this.putMany(m.chat, [m], readAt, true) }

  /** Changes one stored message (read and write under the chat's lock). False when it isn't here. */
  update (chat: string, id: string, fn: (m: M) => M, readAt?: string): Promise<boolean> {
    return this.locked(chat, async () => {
      const entry = await this.entryOf(chat)
      const hit = await this.locate(chat, entry, id, 20)
      if (!hit) return false
      const next = { ...fn(hit.message as M), id: hit.message.id, chat, at: hit.message.at }
      hit.list[hit.at] = next
      await setJson(this.kv, pageKey(chat, hit.ref.n), hit.list)
      // No marker given: keep counting against the last one. None would drop it, and the next message
      // would recount every unread page (37 ms instead of 1.8 ms at 10,000 unread).
      const marker = readAt ?? this.countedAt.get(chat)
      await this.updateTotals(chat, entry, marker, 0, marker ? Number(isUnread(next, marker)) - Number(isUnread(hit.message, marker)) : 0)
      return true
    })
  }

  /**
   * Adds messages, keeping pages in time order. One already stored (same id) is merged (its stored
   * time and reactions kept), or with `replace`, overwritten (its stored time kept).
   */
  putMany (chat: string, messages: M[], readAt?: string, replace = false): Promise<{ added: number }> {
    if (!messages.length) return Promise.resolve({ added: 0 })
    return this.locked(chat, () => this.putManyNow(chat, messages, readAt, replace))
  }

  private async putManyNow (chat: string, messages: M[], readAt: string | undefined, replace: boolean): Promise<{ added: number }> {
    try {
      return await this.putManyIn(chat, messages, readAt, replace)
    } catch (error) {
      // Memory may now be ahead of what was stored: build the map again next time.
      if (this.bulkIds?.chat === chat) this.bulkIds = null
      throw error
    }
  }

  private async putManyIn (chat: string, messages: M[], readAt: string | undefined, replace: boolean): Promise<{ added: number }> {
    const entry = await this.entryOf(chat)
    const dirty = new Set<number>()
    let added = 0
    let unreadAdded = 0
    /** how the unread count under `readAt` changed (merged copies included) */
    let unreadChange = 0
    // Big writes: an exact id → page map over the whole chat (one read of every page, kept for the
    // next part of the same chat). Small writes look near their time, and keep a kept map current.
    const exact = messages.length > BULK
    let ids: Map<string, number> | null = this.bulkIds?.chat === chat ? this.bulkIds.ids : null
    if (exact && !ids) {
      ids = new Map()
      for (const ref of entry.index) for (const m of await this.page(chat, entry, ref.n)) ids.set(m.id, ref.n)
      this.bulkIds = { chat, ids }
    }
    const sorted = [...messages].sort((a, b) => a.at.localeCompare(b.at))
    for (const m of sorted) {
      let list: StoredMessage[] | undefined
      let at = -1
      let n = -1
      if (exact && ids) {
        const where = ids.get(m.id)
        if (where !== undefined) { n = where; list = await this.page(chat, entry, n); at = list.findIndex(x => x.id === m.id) }
      } else {
        const lo = shift(m.at, -MERGE_WINDOW_MS)
        const hi = shift(m.at, MERGE_WINDOW_MS)
        for (let i = entry.index.length - 1; i >= 0; i--) {
          const ref = entry.index[i]
          if (ref.first > hi) continue
          if (ref.last < lo) break
          const candidate = await this.page(chat, entry, ref.n)
          const found = candidate.findIndex(x => x.id === m.id)
          if (found >= 0) { list = candidate; at = found; n = ref.n; break }
        }
      }
      if (list && at >= 0) {
        const stored = list[at]
        list[at] = replace ? { ...stored, ...m, at: stored.at } : mergeMessage(stored, m)
        if (readAt) unreadChange += Number(isUnread(list[at], readAt)) - Number(isUnread(stored, readAt))
        dirty.add(n)
        continue
      }
      // New: into the last page whose first message isn't after it.
      let slot = entry.index.length - 1
      while (slot > 0 && entry.index[slot].first > m.at) slot--
      if (slot < 0 || (slot === entry.index.length - 1 && entry.index[slot].count >= PAGE_MAX && m.at >= entry.index[slot].last)) {
        const fresh = entry.index.reduce((max, r) => Math.max(max, r.n), -1) + 1
        entry.index.push({ n: fresh, first: m.at, last: m.at, count: 0 })
        entry.pages.set(fresh, [])
        slot = entry.index.length - 1
      }
      const ref = entry.index[slot]
      const target = await this.page(chat, entry, ref.n)
      let pos = target.length
      while (pos > 0 && target[pos - 1].at > m.at) pos--
      target.splice(pos, 0, m)
      ref.count = target.length
      if (pos === 0) ref.first = m.at
      if (pos === target.length - 1) ref.last = m.at
      ids?.set(m.id, ref.n)
      dirty.add(ref.n)
      added++
      if (!m.own && inChat(m) && (!readAt || m.at > readAt)) { unreadAdded++; unreadChange++ }
      if (target.length > PAGE_MAX + 100) {
        const tail = this.split(entry, slot, target, dirty)
        if (ids) for (const x of tail.list) ids.set(x.id, tail.n)
      }
    }
    // Refresh the page refs and write what changed.
    for (const ref of entry.index) {
      if (!dirty.has(ref.n)) continue
      const list = entry.pages.get(ref.n) ?? []
      ref.count = list.length
      ref.first = list[0]?.at ?? ref.first
      ref.last = list[list.length - 1]?.at ?? ref.last
      await setJson(this.kv, pageKey(chat, ref.n), list)
    }
    await setJson(this.kv, `idx/${chat}`, entry.index)
    await this.updateTotals(chat, entry, readAt, unreadAdded, unreadChange)
    if (exact) this.evict(entry)
    return { added }
  }

  private split (entry: Loaded, slot: number, list: StoredMessage[], dirty: Set<number>): { n: number; list: StoredMessage[] } {
    const n = entry.index.reduce((max, r) => Math.max(max, r.n), -1) + 1
    const tail = list.splice(PAGE_SPLIT)
    entry.pages.set(n, tail)
    entry.index.splice(slot + 1, 0, { n, first: tail[0].at, last: tail[tail.length - 1].at, count: tail.length })
    const head = entry.index[slot]
    head.count = list.length
    head.last = list[list.length - 1]?.at ?? head.last
    if (entry.oldest > slot) entry.oldest += 1
    dirty.add(n)
    return { n, list: tail }
  }

  /**
   * Refreshes the chat's summary. Without a read marker, the new messages not from me add to the
   * count. With one, the count is the messages not from me after it: recounted when the marker
   * differs from the last count's, else the last count plus `unreadChange` (the same number,
   * without reading pages again).
   */
  private async updateTotals (chat: string, entry: Loaded, readAt: string | undefined, unreadAdded: number, unreadChange: number) {
    const lastRef = entry.index[entry.index.length - 1]
    const lastPage = lastRef ? await this.page(chat, entry, lastRef.n) : []
    const prev = this.sums.get(chat)
    const count = entry.index.reduce((n, r) => n + r.count, 0)
    let unread: number
    if (!readAt) {
      unread = (prev?.unread ?? 0) + unreadAdded
      this.countedAt.delete(chat)
    } else if (prev && this.countedAt.get(chat) === readAt) {
      unread = prev.unread + unreadChange
    } else {
      unread = await this.countUnread(chat, entry, readAt)
      this.countedAt.set(chat, readAt)
    }
    // The chat list shows the newest message of the chat itself (a thread reply only if also sent there).
    let last: StoredMessage | undefined
    for (let i = lastPage.length - 1; i >= 0 && !last; i--) if (inChat(lastPage[i])) last = lastPage[i]
    if (!last && prev?.last && inChat(prev.last)) last = prev.last
    const sum: ChatTotals = { last, unread, count }
    this.sums.set(chat, sum)
    await setJson(this.kv, `sum/${chat}`, sum)
  }

  /**
   * Messages not from me after `readAt`. Pages not already in memory are read without keeping
   * them: in a chat nobody opened, that can be every page, and the count is kept up after this.
   */
  private async countUnread (chat: string, entry: Loaded, readAt: string): Promise<number> {
    let n = 0
    for (let i = entry.index.length - 1; i >= 0; i--) {
      const ref = entry.index[i]
      if (ref.last <= readAt) break
      const list = entry.pages.get(ref.n) ?? await getJson<StoredMessage[]>(this.kv, pageKey(chat, ref.n)) ?? []
      for (const m of list) if (isUnread(m, readAt)) n++
    }
    return n
  }

  /** The read marker moved: recount unread. */
  markRead (chat: string, readAt: string): Promise<void> {
    return this.locked(chat, async () => {
      const sum = this.sums.get(chat)
      if (!sum) return
      const entry = await this.entryOf(chat)
      const next = { ...sum, unread: await this.countUnread(chat, entry, readAt) }
      this.sums.set(chat, next)
      this.countedAt.set(chat, readAt)
      await setJson(this.kv, `sum/${chat}`, next)
    }, false)
  }

  /** Drops messages older than `before` (ISO). Returns how many went. */
  async prune (before: string): Promise<number> {
    let removed = 0
    for (const chat of [...this.sums.keys()]) removed += await this.locked(chat, () => this.pruneChat(chat, before))
    return removed
  }

  private readAtOf?: (chat: string) => string | undefined

  private async pruneChat (chat: string, before: string): Promise<number> {
    const entry = await this.entryOf(chat)
    if (!entry.index.length || entry.index[0].first >= before) return 0
    // Messages go: the kept map is out of date, and the stored unread count is recounted next time.
    if (this.bulkIds?.chat === chat) this.bulkIds = null
    this.countedAt.delete(chat)
    let removed = 0
    let droppedBeforeWindow = 0
    const keep: PageRef[] = []
    for (const [i, ref] of entry.index.entries()) {
      if (ref.last < before) {
        removed += ref.count
        if (i < entry.oldest) droppedBeforeWindow++
        entry.pages.delete(ref.n)
        await this.kv.delete(pageKey(chat, ref.n))
        continue
      }
      if (ref.first < before) {
        const list = await this.page(chat, entry, ref.n)
        const kept = list.filter(m => m.at >= before)
        removed += list.length - kept.length
        entry.pages.set(ref.n, kept)
        await setJson(this.kv, pageKey(chat, ref.n), kept)
        Object.assign(ref, { first: kept[0]?.at ?? ref.first, count: kept.length })
      }
      keep.push(ref)
    }
    entry.index = keep
    entry.oldest = Math.max(0, Math.min(entry.oldest - droppedBeforeWindow, keep.length))
    await setJson(this.kv, `idx/${chat}`, keep)
    const sum = this.sums.get(chat)
    if (sum) {
      const lastRef = keep[keep.length - 1]
      const lastPage = lastRef ? await this.page(chat, entry, lastRef.n) : []
      // The newest message shown in the chat itself (a thread reply isn't), and the unread count again:
      // what was pruned can't stay counted.
      const lastShown = [...lastPage].reverse().find(m => inChat(m))
      const readAt = this.readAtOf?.(chat)
      const unread = readAt ? await this.countUnread(chat, entry, readAt) : sum.unread
      if (readAt) this.countedAt.set(chat, readAt)
      const next: ChatTotals = { ...sum, count: keep.reduce((n, r) => n + r.count, 0), last: lastShown, unread }
      this.sums.set(chat, next)
      await setJson(this.kv, `sum/${chat}`, next)
    }
    return removed
  }

  /** Forgets a chat's history on this device. */
  drop (chat: string): Promise<void> {
    return this.locked(chat, async () => {
      const entry = await this.entryOf(chat)
      for (const ref of entry.index) await this.kv.delete(pageKey(chat, ref.n))
      await this.kv.delete(`idx/${chat}`)
      await this.kv.delete(`sum/${chat}`)
      this.loaded.delete(chat)
      this.sums.delete(chat)
      this.views.delete(chat)
      this.countedAt.delete(chat)
      if (this.bulkIds?.chat === chat) this.bulkIds = null
    })
  }
}

/**
 * Two copies of one message (the stored one first). The stored time and position stay; the other
 * copy fills in what the stored one lacks. Reactions stay as stored here (so a reaction removed
 * here doesn't come back from an older copy), unless none are stored yet.
 */
export function mergeMessage<T extends StoredMessage> (stored: T, other: T): T {
  const merged = { ...other, ...stored } as T
  merged.at = stored.at
  if (!stored.reactions && other.reactions) merged.reactions = other.reactions
  // The copy that supplies the text supplies its formatting too: an edit to plain text leaves
  // `markdown` and `mentions` off, and an older copy's must not fill them back in.
  const textFrom = (source: any, base: any) => { const { markdown: _m, mentions: _n, ...rest } = base; return { ...rest, ...(source.markdown ? { markdown: source.markdown } : {}), ...(source.mentions ? { mentions: source.mentions } : {}) } as T }
  // A removal always wins, and keeps nothing of what was removed.
  if (other.deleted || stored.deleted) {
    const { markdown: _m, mentions: _n, payment: _p, ...rest } = { ...merged, ...(other.deleted ? other : stored) } as any
    return { ...rest, body: '', at: stored.at, deleted: true } as T
  }
  // Of two edits, the later one (a copy from history may be older).
  if (other.edited && (!stored.edited || other.edited > stored.edited)) return textFrom(other, { ...merged, ...other, at: stored.at, reactions: merged.reactions })
  if (stored.edited) return textFrom(stored, merged)
  return merged
}
