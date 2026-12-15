/**
 * Workspaces and channels, on top of chats (messenger.ts).
 *
 * Every chat is an MLS group. A chat with no `x` is a DM (one person, or a group DM). A
 * workspace is a chat whose members are the workspace's members; it carries the directory of its
 * open channels. A channel is a chat in a workspace, with a name, a topic and admins.
 *
 * Shared state travels as hidden messages in the chat itself:
 * - `bsv.state` ({ state: SpaceState }): name, topic, private, admins, archived. A newer `rev`
 *   wins (ties: the higher sender key), and only an admin of the state it replaces may send it.
 * - `bsv.dir` ({ entry: DirEntry }) in a workspace: one open channel in the directory. Its
 *   creator or a workspace admin may change it.
 * - `bsv.join` ({ channel }) in a workspace: "add me to this open channel". A device of a member
 *   of that channel adds the sender (the channel's creator first, then admins, then anyone).
 * - `bsv.kick` ({ person }) in a channel or workspace: an admin removed someone.
 * - `bsv.link` ({ link }) in a workspace: an invite link (only a hash of its secret).
 * - `bsv.pin` ({ message, on }) in any chat: a message pinned or unpinned (by anyone in it).
 * - `bsv.edit` ({ message, body, markdown? }) and `bsv.delete` ({ message }) in any chat: its sender
 *   changes or removes a message; a channel's or workspace's admins may remove anyone's.
 *
 * Nothing here talks to the network: these are the rules both sides apply.
 */

export type ChatKind = 'dm' | 'channel' | 'workspace'

export interface SpaceState {
  kind: 'channel' | 'workspace'
  /** a channel's workspace */
  ws?: string
  name: string
  topic?: string
  /** a channel only invited people can see and join */
  private?: boolean
  /** people (wallet identities) who may change this state and remove people */
  admins: string[]
  archived?: boolean
  /** a workspace: a few words about it */
  about?: string
  /** a workspace: its picture, a small square image as a data URL (see cleanIcon) */
  icon?: string
  /** a workspace: open channels new members join by themselves (#general to start with) */
  defaults?: string[]
  /** Fields from newer app versions, carried as they came, so an older admin's change keeps them. New fields go here. */
  more?: Record<string, unknown>
  rev: number
  /** who made this revision, and when (ISO) */
  by: string
  at: string
}

/** One open channel in a workspace's directory. */
export interface DirEntry {
  id: string
  name: string
  topic?: string
  archived?: boolean
  /** who listed it (its creator) */
  by: string
  rev: number
  at: string
  /** fields from newer app versions, carried unchanged */
  more?: Record<string, unknown>
}

/** An invite link to a workspace: who made it and a hash of its secret. */
export interface InviteLink {
  h: string
  by: string
  /** a workspace admin lets each person in */
  approve?: boolean
  /** ISO; none: until revoked */
  until?: string
  revoked?: boolean
  /** fields from newer app versions, carried unchanged */
  more?: Record<string, unknown>
}

/** A `more` object as it came (plain JSON, at most `max` characters), or undefined. */
export function cleanMore (value: unknown, max = 8_000): Record<string, unknown> | undefined {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return undefined
  try {
    const json = JSON.stringify(value)
    return json.length <= max && json !== '{}' ? JSON.parse(json) as Record<string, unknown> : undefined
  } catch { return undefined }
}

const PERSON = /^0[23][0-9a-f]{64}$/i
const CHAT = /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/
const ISO = /^\d{4}-\d\d-\d\dT\d\d:\d\d:\d\d(\.\d+)?Z$/
const HASH = /^[0-9a-f]{64}$/

export const isPerson = (value: unknown): value is string => typeof value === 'string' && PERSON.test(value)

/**
 * A channel name the way Slack writes them: lower case, no spaces (dashes instead), letters,
 * digits, dashes and underscores, at most 80 characters. Letters of any script are kept.
 */
export function channelName (input: string): string {
  return input.normalize('NFC').toLocaleLowerCase().trim()
    .replace(/^#+/, '')
    .replace(/[\s.]+/g, '-')
    .replace(/[^\p{L}\p{N}_-]/gu, '')
    .replace(/-{2,}/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 80)
}

/**
 * What reorders or hides text, never kept in names, topics or about (lobby.ts cleanName drops the
 * same from chat names): bidi embeddings, overrides and isolates, zero-width space, word joiner, BOM.
 */
export const HIDDEN_CHARS = /[\u061c\u115f\u1160\u200b\u200e\u200f\u202a-\u202e\u2060-\u2064\u2066-\u2069\u3164\ufeff\uffa0]/g

/** A workspace name: free text, one line, at most 60 characters. */
export const workspaceName = (input: string): string => input.replace(/[\u0000-\u001f\u007f]/g, ' ').replace(HIDDEN_CHARS, '').replace(/\s+/g, ' ').trim().slice(0, 60)

const text = (value: unknown, max: number): string | undefined => {
  if (typeof value !== 'string') return undefined
  const t = value.replace(/[\u0000-\u0008\u000b-\u001f\u007f]/g, '').replace(HIDDEN_CHARS, '').trim().slice(0, max)
  return t || undefined
}

/** A workspace picture: a PNG, JPEG or WebP data URL of at most MAX_ICON_CHARS (about 48 KB). */
export const MAX_ICON_CHARS = 64_000
/** Pictures are made 128 px square (messagesModel ICON_SIZE); a few KB can still claim 16 000 px, which decodes to a gigabyte. */
export const MAX_ICON_SIDE = 512
const ICON = /^data:image\/(png|jpeg|webp);base64,[A-Za-z0-9+/]+={0,2}$/
export const cleanIcon = (value: unknown): string | undefined => {
  if (typeof value !== 'string' || value.length > MAX_ICON_CHARS || !ICON.test(value)) return undefined
  const size = imageSize(fromBase64(value.slice(value.indexOf(',') + 1)))
  return size && size.w >= 1 && size.h >= 1 && size.w <= MAX_ICON_SIDE && size.h <= MAX_ICON_SIDE ? value : undefined
}

const B64 = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/'
function fromBase64 (text: string): Uint8Array {
  const digits = text.replace(/=+$/, '')
  const out = new Uint8Array(Math.floor(digits.length * 3 / 4))
  let acc = 0
  let bits = 0
  let n = 0
  for (let i = 0; i < digits.length; i++) {
    acc = ((acc << 6) | B64.indexOf(digits[i])) & 0x3fff
    bits += 6
    if (bits >= 8) { bits -= 8; out[n++] = (acc >> bits) & 0xff }
  }
  return out
}

/** A picture's size from its header (PNG, JPEG, still WebP); undefined when it can't be read, or it moves. */
export function imageSize (b: Uint8Array): { w: number; h: number } | undefined {
  const be16 = (i: number) => (b[i] << 8) | b[i + 1]
  const be32 = (i: number) => be16(i) * 65536 + be16(i + 2)
  const le24 = (i: number) => b[i] | (b[i + 1] << 8) | (b[i + 2] << 16)
  const tag = (i: number) => String.fromCharCode(b[i], b[i + 1], b[i + 2], b[i + 3])
  if (b.length >= 24 && be32(0) === 0x89504e47 && tag(12) === 'IHDR') {
    // An animated PNG (acTL before the first IDAT) is many pictures.
    for (let i = 8; i + 8 <= b.length; i += 12 + be32(i)) { const t = tag(i + 4); if (t === 'acTL') return undefined; if (t === 'IDAT') break }
    return { w: be32(16), h: be32(20) }
  }
  if (b.length >= 4 && b[0] === 0xff && b[1] === 0xd8) {
    for (let i = 2; i + 9 < b.length;) {
      if (b[i] !== 0xff) return undefined
      const marker = b[i + 1]
      if (marker === 0xff) { i++; continue }
      if (marker >= 0xc0 && marker <= 0xcf && marker !== 0xc4 && marker !== 0xc8 && marker !== 0xcc) return { w: be16(i + 7), h: be16(i + 5) }
      i += 2 + be16(i + 2)
    }
    return undefined
  }
  if (b.length >= 30 && tag(0) === 'RIFF' && tag(8) === 'WEBP') {
    if (tag(12) === 'VP8 ') return { w: (b[26] | (b[27] << 8)) & 0x3fff, h: (b[28] | (b[29] << 8)) & 0x3fff }
    if (tag(12) === 'VP8L') return { w: 1 + (b[21] | ((b[22] & 0x3f) << 8)), h: 1 + ((b[22] >> 6) | (b[23] << 2) | ((b[24] & 0x0f) << 10)) }
    if (tag(12) === 'VP8X') return b[20] & 0x02 ? undefined : { w: 1 + le24(24), h: 1 + le24(27) }
  }
  return undefined
}

/** State from elsewhere, kept only when well formed. */
export function cleanState (value: unknown): SpaceState | undefined {
  const x = value as Partial<SpaceState> | null
  if (!x || typeof x !== 'object') return undefined
  if (x.kind !== 'channel' && x.kind !== 'workspace') return undefined
  if (x.kind === 'channel' && x.ws !== undefined && (typeof x.ws !== 'string' || !CHAT.test(x.ws))) return undefined
  const name = x.kind === 'channel' ? channelName(String(x.name ?? '')) : workspaceName(String(x.name ?? ''))
  if (!name) return undefined
  if (!Number.isSafeInteger(x.rev) || x.rev! < 1 || !isPerson(x.by) || typeof x.at !== 'string' || !ISO.test(x.at)) return undefined
  const admins = Array.isArray(x.admins) ? [...new Set(x.admins.filter(isPerson))].slice(0, 64) : []
  if (!admins.length) return undefined
  return {
    kind: x.kind,
    ...(x.kind === 'channel' && x.ws ? { ws: x.ws } : {}),
    name,
    ...(text(x.topic, 250) ? { topic: text(x.topic, 250) } : {}),
    ...(x.kind === 'channel' && x.private ? { private: true } : {}),
    admins,
    ...(x.archived ? { archived: true } : {}),
    ...(x.kind === 'workspace' && text(x.about, 500) ? { about: text(x.about, 500) } : {}),
    ...(x.kind === 'workspace' && cleanIcon(x.icon) ? { icon: cleanIcon(x.icon) } : {}),
    ...(x.kind === 'workspace' && Array.isArray(x.defaults) ? { defaults: [...new Set(x.defaults.filter((d): d is string => typeof d === 'string' && CHAT.test(d)))].slice(0, 20) } : {}),
    ...(cleanMore(x.more) ? { more: cleanMore(x.more) } : {}),
    rev: x.rev!,
    by: x.by!,
    at: x.at!,
  }
}

/** How far one change may move a revision (otherwise one admin takes the last one and nobody can follow). */
export const MAX_REV_STEP = 1000

/** Whether `next` replaces `current`: a later revision (by at most MAX_REV_STEP), or the same one from a higher key. */
export const isNewer = (next: { rev: number; by: string }, current?: { rev: number; by: string }): boolean =>
  !current || (next.rev > current.rev && next.rev - current.rev <= MAX_REV_STEP) || (next.rev === current.rev && next.by > current.by)

/**
 * Applies state a member sent. Returns the state to keep, or undefined to ignore it.
 * - Nothing known yet: the first state is taken from anyone (the chat's creator sent it on adding us).
 * - Otherwise only an admin of the current state may replace it, and only with a newer revision,
 *   and it can't move a channel to another workspace or turn a channel into a workspace.
 */
export function applyState (current: SpaceState | undefined, next: SpaceState, sender: string): SpaceState | undefined {
  if (!current) return next
  if (next.kind !== current.kind || (next.ws ?? '') !== (current.ws ?? '')) return undefined
  if (!current.admins.includes(sender) || next.by !== sender) return undefined
  if (!isNewer(next, current)) return undefined
  return next
}

/** A directory entry from elsewhere, kept only when well formed. */
export function cleanDirEntry (value: unknown): DirEntry | undefined {
  const x = value as Partial<DirEntry> | null
  if (!x || typeof x !== 'object' || typeof x.id !== 'string' || !CHAT.test(x.id)) return undefined
  const name = channelName(String(x.name ?? ''))
  if (!name || !isPerson(x.by) || !Number.isSafeInteger(x.rev) || x.rev! < 1 || typeof x.at !== 'string' || !ISO.test(x.at)) return undefined
  return { id: x.id, name, ...(text(x.topic, 250) ? { topic: text(x.topic, 250) } : {}), ...(x.archived ? { archived: true } : {}), by: x.by!, rev: x.rev!, at: x.at!, ...(cleanMore(x.more, 2_000) ? { more: cleanMore(x.more, 2_000) } : {}) }
}

/**
 * Applies a directory entry a member sent: a new channel from anyone in the workspace; a change
 * only from whoever listed it or a workspace admin, and only when newer. Returns the new
 * directory, or undefined when nothing changes.
 */
export function applyDirEntry (dir: Record<string, DirEntry> | undefined, entry: DirEntry, sender: string, wsAdmins: string[]): Record<string, DirEntry> | undefined {
  const current = dir?.[entry.id]
  if (current) {
    if (sender !== current.by && !wsAdmins.includes(sender)) return undefined
    if (entry.rev <= current.rev || entry.rev - current.rev > MAX_REV_STEP) return undefined
    // Whoever listed it stays its owner.
    return { ...dir, [entry.id]: { ...entry, by: current.by } }
  }
  if (entry.by !== sender) return undefined
  // Entries are never deleted: one member mustn't fill the directory for everyone.
  const all = Object.values(dir ?? {})
  if (all.length >= 1000 || all.filter(e => e.by === sender).length >= 100) return undefined
  return { ...(dir ?? {}), [entry.id]: entry }
}

export function cleanLink (value: unknown): InviteLink | undefined {
  const x = value as Partial<InviteLink> | null
  if (!x || typeof x !== 'object' || typeof x.h !== 'string' || !HASH.test(x.h) || !isPerson(x.by)) return undefined
  if (x.until !== undefined && (typeof x.until !== 'string' || !ISO.test(x.until))) return undefined
  return { h: x.h, by: x.by, ...(x.approve ? { approve: true } : {}), ...(x.until ? { until: x.until } : {}), ...(x.revoked ? { revoked: true } : {}), ...(cleanMore(x.more, 2_000) ? { more: cleanMore(x.more, 2_000) } : {}) }
}

/** Adds or updates a link: a new one from its maker; revoking from its maker or an admin. */
export function applyLink (links: InviteLink[] | undefined, link: InviteLink, sender: string, wsAdmins: string[]): InviteLink[] | undefined {
  const list = links ?? []
  const at = list.findIndex(l => l.h === link.h)
  if (at < 0) {
    // Revoked links stay (so they can't come back) but don't count; one maker can't use up the rest.
    const live = list.filter(l => !l.revoked)
    if (link.by !== sender || link.revoked || list.length >= 1000 || live.length >= 200 || live.filter(l => l.by === sender).length >= 20) return undefined
    return [...list, link]
  }
  const current = list[at]
  if (current.revoked || !link.revoked) return undefined
  if (sender !== current.by && !wsAdmins.includes(sender)) return undefined
  const next = [...list]
  next[at] = { ...current, revoked: true }
  return next
}

/** Whether a link with this hash lets someone in now. */
export const usableLink = (links: InviteLink[] | undefined, h: string, nowIso: string): InviteLink | undefined =>
  (links ?? []).find(l => l.h === h && !l.revoked && (!l.until || l.until > nowIso))

/**
 * Who answers "add me to this channel" first: its creator's devices at once, then admins after a
 * few seconds, then any member. Each adds the person only if nobody did meanwhile.
 */
export function joinDelayMs (me: string, state: SpaceState | undefined, createdBy: string, jitter: number): number {
  const base = me === createdBy ? 0 : state?.admins.includes(me) ? 3000 : 8000
  return base + Math.max(0, Math.min(1500, Math.floor(jitter * 1500)))
}

// ── Threads ─────────────────────────────────────────────────────────────────

export interface ThreadReply { id: string; at: string; person: string; own: boolean }

/** What this device knows about the thread under one message. */
export interface ThreadInfo {
  replies: ThreadReply[]
  /** followed: new replies show in Threads and notify */
  followed?: boolean
  /** the person turned following off (so writing again doesn't turn it back on) */
  unfollowed?: boolean
  /** replies up to here count as read (ISO) */
  readAt?: string
}

export const MAX_THREAD_REPLIES = 5000

/** Adds replies (by id, so writing one twice changes nothing). Returns undefined when nothing changed. */
export function addReplies (info: ThreadInfo | undefined, replies: ThreadReply[]): ThreadInfo | undefined {
  const list = info?.replies ?? []
  const ids = new Set(list.map(r => r.id))
  const fresh = replies.filter(r => !ids.has(r.id))
  if (!fresh.length) return undefined
  const merged = [...list, ...fresh].sort((a, b) => a.at.localeCompare(b.at)).slice(-MAX_THREAD_REPLIES)
  return { ...(info ?? {}), replies: merged }
}

export interface ThreadTotals {
  count: number
  lastAt?: string
  /** the people who replied, most recent first (for the faces under a message) */
  persons: string[]
  unread: number
}

export function threadTotals (info: ThreadInfo | undefined): ThreadTotals {
  const replies = info?.replies ?? []
  const persons: string[] = []
  for (let i = replies.length - 1; i >= 0 && persons.length < 5; i--) if (!persons.includes(replies[i].person)) persons.push(replies[i].person)
  const readAt = info?.readAt ?? ''
  return { count: replies.length, lastAt: replies[replies.length - 1]?.at, persons, unread: replies.filter(r => !r.own && r.at > readAt).length }
}

// ── Invite links as text ────────────────────────────────────────────────────

export interface InviteLinkFields { ws: string; by: string; token: string; name?: string; approve?: boolean }

/** The link to share (and to put in a QR code). `a=1`: its maker lets each person in. */
export const inviteLinkUrl = (l: InviteLinkFields): string =>
  `bsv-browser://join?w=${l.ws}&i=${l.by}&t=${l.token}${l.approve ? '&a=1' : ''}${l.name ? `&n=${encodeURIComponent(l.name)}` : ''}`

/** Reads an invite link (as shared, or pasted with spaces around it); undefined if it isn't one. */
export function parseInviteLink (text: string): InviteLinkFields | undefined {
  // To the end of the line: a link that reached us already decoded (a deep link's parameter) has
  // spaces in its name. The other fields are hex, so nothing else can contain one.
  const m = /bsv-browser:\/\/join\?([^\n]+)/i.exec(text.trim())
  if (!m) return undefined
  const params = new Map<string, string>()
  for (const pair of m[1].split('&')) {
    const at = pair.indexOf('=')
    if (at <= 0) continue
    const raw = pair.slice(at + 1).trim()
    // Already decoded (a stray "%" in a name): keep it as it is.
    let value = raw
    try { value = decodeURIComponent(raw) } catch { /* not encoded */ }
    params.set(pair.slice(0, at), value)
  }
  const ws = params.get('w') ?? ''
  const by = params.get('i') ?? ''
  const token = (params.get('t') ?? '').toLowerCase()
  if (!CHAT.test(ws) || !isPerson(by) || !/^[0-9a-f]{32,64}$/.test(token)) return undefined
  const name = params.get('n') ? workspaceName(params.get('n')!) || undefined : undefined
  return { ws, by, token, ...(name ? { name } : {}), ...(params.get('a') === '1' ? { approve: true } : {}) }
}

/** A link to a channel, for people already in its workspace (it opens the channel, or joins an open one). */
export const channelLinkUrl = (ws: string, chat: string): string => `bsv-browser://channel?w=${ws}&c=${chat}`

export function parseChannelLink (text: string): { ws: string; chat: string } | undefined {
  const m = /bsv-browser:\/\/channel\?([^\s]+)/i.exec(text.trim())
  if (!m) return undefined
  const params = new Map<string, string>()
  for (const pair of m[1].split('&')) { const at = pair.indexOf('='); if (at > 0) params.set(pair.slice(0, at), pair.slice(at + 1).toLowerCase()) }
  const ws = params.get('w') ?? ''
  const chat = params.get('c') ?? ''
  return CHAT.test(ws) && CHAT.test(chat) ? { ws, chat } : undefined
}

// ── Pins ────────────────────────────────────────────────────────────────────

export interface Pin { id: string; by: string; at: string }
export const MAX_PINS = 50

/** Pins or unpins a message (anyone in the chat may). Returns the new list, or undefined when nothing changes. */
export function applyPin (pins: Pin[] | undefined, message: string, on: boolean, by: string, at: string): Pin[] | undefined {
  const list = pins ?? []
  const has = list.some(p => p.id === message)
  if (on === has || typeof message !== 'string' || !message || message.length > 200) return undefined
  if (!on) return list.filter(p => p.id !== message)
  return [{ id: message, by, at }, ...list].slice(0, MAX_PINS)
}

export function cleanPins (value: unknown): Pin[] {
  if (!Array.isArray(value)) return []
  return value.filter((p): p is Pin => !!p && typeof p.id === 'string' && p.id.length <= 200 && isPerson(p.by) && typeof p.at === 'string' && ISO.test(p.at)).slice(0, MAX_PINS)
}

/** A workspace you share with someone, and the channels in it you're both in. */
export interface SharedSpace {
  ws: { id: string; name: string; icon?: string }
  channels: Array<{ id: string; name: string; private: boolean }>
}

/**
 * The workspaces you and `person` are both in, each with the channels in it you're both in: what a
 * profile shows as "In common" (as Slack lists the workspaces and channels you share with someone).
 * Read only from chats you're in, so it never tells anything about a workspace or channel you
 * aren't in. Archived channels are left out. Workspaces and channels by name.
 */
export function sharedSpaces (chats: ReadonlyArray<{ id: string; state: string; persons: string[]; x?: SpaceState }>, person: string, me: string): SharedSpace[] {
  if (!person || person === me) return []
  const byName = (a: { name: string }, b: { name: string }) => a.name.localeCompare(b.name)
  const live = chats.filter(c => c.state === 'active' && c.x && c.persons.includes(person) && c.persons.includes(me))
  return live.filter(c => c.x!.kind === 'workspace').map(ws => ({
    ws: { id: ws.id, name: ws.x!.name, ...(ws.x!.icon ? { icon: ws.x!.icon } : {}) },
    channels: live.filter(c => c.x!.kind === 'channel' && c.x!.ws === ws.id && !c.x!.archived)
      .map(c => ({ id: c.id, name: c.x!.name, private: !!c.x!.private })).sort(byName),
  })).sort((a, b) => byName(a.ws, b.ws))
}
