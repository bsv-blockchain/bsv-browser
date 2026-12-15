/**
 * Pure helpers behind the Messages screens (no React, no native modules): which chats are
 * workspaces, channels and DMs, who may do what, invite links' state, the emoji picker's rows, the
 * composer's link and mention rules. Tested in __tests__/messagesSpaces.test.ts.
 */
import { Hash, Utils } from '@bsv/sdk'
import { channelName, type InviteLink } from './core/spaces'
import { parse, safeUrl, type Block, type Inline } from './core/format'
import type { ChatSummary, ThreadSummary } from './core/messenger'
import type { Emoji } from './core/emoji'
import type { Pin } from './core/spaces'

/** Workspaces this profile is in, or has asked to join and is waiting on. */
export const workspacesOf = (chats: ChatSummary[]): ChatSummary[] =>
  chats.filter(c => c.kind === 'workspace' && c.state !== 'left' && c.state !== 'declined').sort((a, b) => (a.name ?? '').localeCompare(b.name ?? ''))

/** The saved workspace if this profile is still in it, else the first one. */
export const pickWorkspace = (list: ChatSummary[], saved: string | undefined): string | undefined => (list.find(w => w.id === saved) ?? list[0])?.id

/** One workspace's channels, A to Z. */
export const channelsIn = (chats: ChatSummary[], ws: string): ChatSummary[] =>
  chats.filter(c => c.kind === 'channel' && c.x?.ws === ws).sort((a, b) => (a.x?.name ?? a.name ?? '').localeCompare(b.x?.name ?? b.name ?? ''))

/** Every DM, in the order given (latest first). */
export const dmsOf = (chats: ChatSummary[]): ChatSummary[] => chats.filter(c => c.kind === 'dm')

export type RequestKind = 'workspace' | 'channel' | 'chat'
export const requestKind = (c: Pick<ChatSummary, 'kind' | 'space'>): RequestKind => (c.space?.kind ?? (c.kind === 'dm' ? 'chat' : c.kind)) as RequestKind

export const isAdmin = (chat: Pick<ChatSummary, 'x'> | undefined, person: string | undefined): boolean => !!person && !!chat?.x?.admins.includes(person)

/** Whether people can post in this chat now. */
export const canPost = (chat: Pick<ChatSummary, 'state' | 'x'>): boolean => chat.state === 'active' && !chat.x?.archived

/** A link's state: stopped, run out, or working. */
export function linkStatus(link: Pick<InviteLink, 'revoked' | 'until'>, nowIso: string): 'revoked' | 'expired' | 'active' {
  if (link.revoked) return 'revoked'
  return link.until && link.until <= nowIso ? 'expired' : 'active'
}

/** Days an invite link works for: 7, 30, or 0 (until stopped). */
export const LINK_DAYS = [7, 30, 0] as const

/** Followed threads: ones with unread replies first, each group newest reply first. */
export const orderThreads = (threads: ThreadSummary[]): ThreadSummary[] =>
  [...threads].sort((a, b) => Number(b.unread > 0) - Number(a.unread > 0) || (b.lastAt ?? '').localeCompare(a.lastAt ?? ''))

/** A thread's key, for lists. */
export const threadKey = (t: { chat: string; parent: string }): string => `${t.chat}:${t.parent}`

// ── Emoji picker ────────────────────────────────────────────────────────────

export type EmojiRowItem =
  | { key: string; kind: 'head'; title: string; group: string }
  | { key: string; kind: 'row'; emoji: Emoji[]; group: string }

/** Sections of emoji as list rows: a heading (when it has a title), then rows of `perRow` (so a grid is a plain virtualised list). */
export function emojiRows(sections: Array<{ id: string; title: string; emoji: Emoji[] }>, perRow: number): EmojiRowItem[] {
  const n = Math.max(1, Math.floor(perRow))
  const out: EmojiRowItem[] = []
  for (const s of sections) {
    if (!s.emoji.length) continue
    if (s.title) out.push({ key: `h:${s.id}`, kind: 'head', title: s.title, group: s.id })
    for (let i = 0; i < s.emoji.length; i += n) out.push({ key: `r:${s.id}:${i}`, kind: 'row', emoji: s.emoji.slice(i, i + n), group: s.id })
  }
  return out
}

/** The list index of each section's heading, for the category tabs. */
export const headIndexes = (rows: EmojiRowItem[]): Record<string, number> => {
  const at: Record<string, number> = {}
  rows.forEach((r, i) => {
    if (r.kind === 'head') at[r.group] = i
  })
  return at
}

// ── Composer ────────────────────────────────────────────────────────────────

/** The address typed in the Add link dialog, ready to use: https:// added when no scheme was typed; undefined when it isn't a web address. */
export function linkHref(input: string): string | undefined {
  const t = input.trim()
  if (!t) return undefined
  // A scheme ("https:", "javascript:") is a name and a colon; "example.com:8080" and "localhost:3000" are a host and a port.
  const full = /^[a-z][a-z0-9+.-]*:(?!\d)/i.test(t) ? t : `https://${t}`
  return safeUrl(full) && /^https?:\/\/[^\s/.]+\.[^\s/]{2,}|^https?:\/\/localhost/i.test(full) ? full : undefined
}

/** People matching what's typed after "@": names that start with it first, then names that contain it. At most `limit`. */
export function mentionMatches<T extends { name: string }>(people: T[], query: string, limit = 5): T[] {
  const q = query.toLowerCase()
  const starts: T[] = []
  const has: T[] = []
  for (const p of people) {
    const name = p.name.toLowerCase()
    if (!q || name.startsWith(q)) starts.push(p)
    else if (name.includes(q)) has.push(p)
  }
  return [...starts, ...has].slice(0, limit)
}

/** The channel name as it will be made, for the live preview; empty when nothing usable is typed. */
export const channelPreview = (input: string): string => channelName(input)

/**
 * What an admin's edit of a channel's name and topic changes. `typed` holds what was typed into each
 * field, or null for a field nobody touched; `current` is the channel as it is now. Only touched
 * fields that differ go into the change, so a details screen left open can't put back a name or a
 * topic another admin changed in the meantime.
 */
export function channelEdit(typed: { name: string | null; topic: string | null }, current: { name?: string; topic?: string }): { dirty: boolean; change: { name?: string; topic?: string } } {
  const change: { name?: string; topic?: string } = {}
  if (typed.name !== null && channelName(typed.name) !== (current.name ?? '')) change.name = typed.name
  if (typed.topic !== null && typed.topic.trim() !== (current.topic ?? '')) change.topic = typed.topic
  return { dirty: change.name !== undefined || change.topic !== undefined, change }
}

// ── Chips (the row at the top of Messages) ──────────────────────────────────

export type ChipKind = 'dms' | 'threads' | 'workspace'

/** One chip: Direct messages, Threads, or a workspace. A workspace's id is its chip's id. */
export interface Chip {
  id: string
  kind: ChipKind
  label?: string
  /** unread messages (Direct messages: plus requests; a workspace: across its channels) */
  unread: number
  /** something needs you without being a message: someone asking to join */
  attention: boolean
  /** a workspace's picture (a data URL) */
  icon?: string
  /** a workspace this profile asked to join and isn't let into yet */
  waiting: boolean
}

export const DMS_CHIP = 'dms'
export const THREADS_CHIP = 'threads'

/** Direct messages, Threads, then one chip per workspace (A to Z). */
export function buildChips(chats: ChatSummary[], requests: ChatSummary[], threadUnread: number): Chip[] {
  const dmUnread = dmsOf(chats).reduce((n, c) => n + (c.muted ? 0 : c.unread), 0)
  const chips: Chip[] = [
    { id: DMS_CHIP, kind: 'dms', unread: dmUnread + requests.length, attention: false, waiting: false },
    { id: THREADS_CHIP, kind: 'threads', unread: threadUnread, attention: false, waiting: false }
  ]
  for (const w of workspacesOf(chats)) {
    const unread = channelsIn(chats, w.id).reduce((n, c) => n + (c.muted ? 0 : c.unread), 0)
    chips.push({ id: w.id, kind: 'workspace', label: w.name ?? '', icon: w.x?.icon, unread, attention: (w.knocks?.length ?? 0) > 0, waiting: w.state !== 'active' })
  }
  return chips
}

/** The chip to show: the saved one while it exists, else Direct messages. */
export const resolveChip = (chips: Chip[], saved: string | undefined): string => (chips.some(c => c.id === saved) ? (saved as string) : DMS_CHIP)

/** The chip a chat belongs under (opening it from a notification or a link selects this one). */
export function chipForChat(chat: Pick<ChatSummary, 'id' | 'kind' | 'state' | 'x' | 'space'>, workspaceIds: string[]): string {
  if (chat.state === 'request') return DMS_CHIP
  const ws = chat.kind === 'workspace' ? chat.id : chat.kind === 'channel' ? (chat.x?.ws ?? chat.space?.ws) : undefined
  return ws && workspaceIds.includes(ws) ? ws : DMS_CHIP
}

/** Initials for a workspace's small tile: the first letters of up to two words. */
/**
 * A workspace's colour, from its id (the same on every device, and kept through renames): a hue for
 * `sigilPalette`, so its tile sits with people's faces. Desktop works it out the same way.
 */
export function spaceHue(id: string): number {
  const h = Hash.sha256(Utils.toArray(id, 'utf8'))
  return (((h[0] << 24) | (h[1] << 16) | (h[2] << 8) | h[3]) >>> 0) % 360
}

export function initials(name: string): string {
  const words = name.trim().split(/\s+/).filter(Boolean)
  const letters = words.length > 1 ? [words[0], words[1]].map(w => [...w][0]) : [...(words[0] ?? '')].slice(0, 2)
  return letters.join('').toUpperCase() || '?'
}

// ── Agents, pins, editing ───────────────────────────────────────────────────

/** Whether a person is an agent: any of their devices says so (`kind` on the device; absent on older ones). Never you (pass `me`). */
export const isAgent = (devicesOf: (person: string) => readonly unknown[], person: string, me?: string): boolean => person !== me && devicesOf(person).some(d => (d as { kind?: string }).kind === 'agent')

/** Your own text messages can be edited, once they have gone (not while still sending, nor one that failed). */
export const canEditMessage = (m: { own: boolean; kind: string; deleted?: boolean; sending?: boolean; failed?: boolean }): boolean => m.own && m.kind === 'text' && !m.deleted && !m.sending && !m.failed

/** How many default channels a workspace can have (the core keeps the first 20). */
export const MAX_DEFAULT_CHANNELS = 20

/** A workspace's default channels with one ticked or unticked; ticking past the limit changes nothing. */
export function toggleDefault(defaults: readonly string[] | undefined, channel: string, on: boolean): string[] {
  const list = (defaults ?? []).filter(id => id !== channel)
  if (!on) return list
  return list.length >= MAX_DEFAULT_CHANNELS ? [...(defaults ?? [])] : [...list, channel]
}

/** You can remove your own messages, and anyone's where you are an admin. */
export const canRemoveMessage = (m: { own: boolean; deleted?: boolean }, admin: boolean): boolean => !m.deleted && (m.own || admin)

/** The pin on a message, if any. */
export const pinOf = (pins: Pin[] | undefined, id: string): Pin | undefined => pins?.find(p => p.id === id)

/** A member's standing in a list: still waiting (invited) or in. */
export const memberStanding = (joined: boolean): 'invited' | 'joined' => (joined ? 'joined' : 'invited')

/** DM chats with an agent, and the rest: agents get their own section under people. */
export function splitAgentChats<T extends { others: string[] }>(dms: T[], agent: (person: string) => boolean): { people: T[]; agents: T[] } {
  const people: T[] = []
  const agents: T[] = []
  for (const c of dms) (c.others.length === 1 && agent(c.others[0]) ? agents : people).push(c)
  return { people, agents }
}

/** Workspaces you may turn a group DM into a channel of (active ones). */
export const convertTargets = (chats: ChatSummary[]): ChatSummary[] => workspacesOf(chats).filter(w => w.state === 'active')

// ── Names ───────────────────────────────────────────────────────────────────

export interface NameSources {
  /** the name of a saved contact */
  contact?: string
  /** a certified name the phone has (the identity overlay) */
  overlay?: string
  /** the name the person chose for themselves in Messages (not checked by anyone) */
  chosen?: string
}

/** A person's name, in order: a contact's, a certified one, the one they chose, then `short` (Messages passes the generated name: nameModel.personName). */
export const pickName = (sources: NameSources, short: string): string => sources.contact?.trim() || sources.overlay?.trim() || sources.chosen?.trim() || short

/** Whether the name shown is only the one the person chose (no contact or certified name backs it). */
export const isSelfChosen = (sources: NameSources): boolean => !sources.contact?.trim() && !sources.overlay?.trim() && !!sources.chosen?.trim()

// ── Screen readers ──────────────────────────────────────────────────────────

/** The web addresses a formatted message links to, in order, once each (so a screen reader can offer to open them). */
export function messageLinks(markdown: string, max = 5): string[] {
  const found: string[] = []
  const inline = (list: Inline[]) => {
    for (const p of list) {
      if (p.t === 'link') {
        if (!found.includes(p.href)) found.push(p.href)
      } else if (p.t === 'bold' || p.t === 'italic' || p.t === 'strike') inline(p.c)
    }
  }
  const blocks = (list: Block[]) => {
    for (const b of list) {
      if (b.t === 'p') inline(b.c)
      else if (b.t === 'quote') blocks(b.c)
      else if (b.t === 'list') b.items.forEach(inline)
    }
  }
  blocks(parse(markdown))
  return found.slice(0, max)
}
