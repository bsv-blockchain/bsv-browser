/**
 * Messages for one wallet profile on this device: end-to-end encrypted chats between people,
 * over MessageBox, built on @bsv/group-messaging (MLS). Nothing goes on chain.
 *
 * Linked devices (device.ts): each device is its own chat member, vouched for by the wallet, and
 * people are shown by their wallet identity. A person's devices find each other in the lobby
 * (lobby.ts) and add each other to their chats; the device that adds a sibling also sends it the
 * chat's history.
 *
 * Starting a chat: this device asks each person in their lobby. On the other side, a contact's
 * request is accepted at once; anyone else's waits in Requests. Whichever of their devices
 * accepts tells its siblings, and each of those devices asks this one to add it ("join me");
 * this device then runs the library's invitation exchange with it (managedInvitations.ts).
 *
 * In a chat: text, replies, reactions, and two kinds the app adds: a payment card
 * (`bsv.payment`) and, hidden, the members' device list (`bsv.devices`) and leaving
 * (`bsv.left`). The library keeps no history: `Transcript` below does, encrypted (kv.ts).
 */
import { GroupMessagingClient, BroadcastError, WelcomeDeliveryError, type MessageContent } from '@bsv/group-messaging'
import type { DeviceDescriptor, SigningWallet } from './device'
import { DeviceDirectory, LOBBY_BOX, loadOrCreateDevice, signDescriptor } from './device'
import { DeviceTransport, type MessageBoxLike, type Wrapper } from './deviceTransport'
import { fromBase64, packPart, planHistory, toBase64, unpackPart, type HistoryPart, type PlanStep } from './history'
import { EncryptedKv, PrefixedKv, deriveStorageKey, fromUtf8, getJson, libraryStorage, setJson, utf8, type Kv } from './kv'
import { takePendingHistory, takePendingJoin, type LinkChat, type LinkReply, type LinkRequest, type PendingJoin, type SpaceCopy } from './link'
import { cleanName, Lobby, type LobbyEntry, type LobbyItem, type RequestSpace } from './lobby'
import { newNonce, sha256Hex } from './seal'
import { ManagedInvitations } from './managedInvitations'
import { CHAT_ID, KvShelf } from './shelf'
import { Transcript, inChat, type ChatTotals } from './transcript'
import {
  HIDDEN_CHARS, addReplies, applyDirEntry, applyLink, applyPin, applyState, channelName, cleanDirEntry, cleanIcon, cleanLink, cleanPins, cleanState, isPerson, threadTotals, usableLink, workspaceName,
  type ChatKind, type DirEntry, type InviteLink, type Pin, type SpaceState, type ThreadInfo, type ThreadTotals,
} from './spaces'
import { hasFormatting, mentionsOf, plain } from './format'
import { commandLine, MAX_SATS } from './commands'

// ── Types the screens use ────────────────────────────────────────────────────

export type ChatState = 'request' | 'joining' | 'waiting' | 'active' | 'left' | 'declined'

export interface ChatMeta {
  id: string
  name?: string
  /** everyone in the chat, by wallet identity, this profile included */
  persons: string[]
  createdBy: string
  state: ChatState
  muted?: boolean
  /** messages up to here count as read (ISO) */
  readAt?: string
  createdAt: string
  /** the device that asked (where "join me" goes) */
  inviter?: string
  /** people this profile asked into the chat: only they may ask to be added ("join me") */
  asked?: string[]
  /** a workspace or a channel (spaces.ts); none: a DM */
  x?: SpaceState
  /** a workspace: its directory of open channels */
  dir?: Record<string, DirEntry>
  /** a workspace: its invite links */
  links?: InviteLink[]
  /** a request into a workspace or channel (before its state arrives) */
  space?: RequestSpace
  /** knocked with an invite link: whose devices may let this device in */
  knockedTo?: string
  /** that link needs its maker to let each person in */
  knockApproval?: boolean
  /** the link's secret, kept (on this device only) until this device is in, to knock again if no one answered */
  knock?: string
  /** people an admin removed: not let back in by a link or a join request until an admin adds them (this device's memory) */
  kicked?: string[]
  /** state 'left' because an admin removed this profile (not because it left) */
  removed?: boolean
  /** pinned messages, newest first */
  pins?: Pin[]
  /** a workspace: its default channels were joined (once, on joining it) */
  defaultsJoined?: boolean
  /** the chosen name this profile last told this chat */
  nameSent?: string
  /** a workspace: people waiting for approval to join through a link (only on the link maker's devices) */
  knocks?: Array<{ person: string; device: string; at: string }>
  /** people whose request to join this chat couldn't be posted yet: asked again later */
  unsent?: string[]
}

export interface PaymentCard {
  sats: number
  txid?: string
  to: string
  /** the command that made it (BRC-218): 'pay', 'tip' */
  verb?: 'pay' | 'tip'
  /** a /tip: the message it tips */
  bound?: string
  /** paying a payment request: the request message's id */
  for?: string
  memo?: string
  /**
   * Checked on this device: a card is only its sender's word until the wallet has the payment
   * (this profile's own cards, and payments to it once `verifyPayment` finds the transaction).
   * Never sent: set locally.
   */
  verified?: boolean
}

/** A payment request (BRC-218 /request): who's asked to pay, how much. */
export interface PaymentRequest {
  sats: number
  /** the person asked to pay */
  to: string
  memo?: string
  /** typed in fiat (the satoshis were worked out when it was sent) */
  fiat?: { currency: string; value: number }
  /** paid, by the payment card with this id */
  paid?: { message: string; at: string }
  /** withdrawn by its sender (ISO) */
  cancelled?: string
}

/** Text as search compares it: accents and case folded away, spaces collapsed. */
export const foldForSearch = (text: string): string => text.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/\s+/g, ' ').trim()

/**
 * A question with buttons (an agent asking its owner). It's an ordinary text message, so an app
 * without the card shows the text and its answer instructions. The answer is what the buttons send:
 * a reaction (✅ yes, ❌ no) or a thread reply "always"; the asker reads those as before.
 */
export interface AskCard {
  kind: AskKind
  /** what the buttons may answer */
  choices: AskChoice[]
  /** nothing is waiting after this (ISO) */
  expires: string
  /** how many of the text's first lines the card shows; the rest say how to answer without it */
  lines: number
  ref?: string
  /** decided, as its sender said (bsv.answered) */
  answered?: { state: AskState; choice?: AskChoice; at: string }
}
export type AskKind = 'pairing' | 'payment' | 'policy' | 'exec'
export type AskChoice = 'once' | 'always' | 'deny'
export type AskState = 'approved' | 'denied' | 'expired' | 'withdrawn'
const ASK_KINDS = new Set<string>(['pairing', 'payment', 'policy', 'exec'])
const ASK_CHOICES = new Set<string>(['once', 'always', 'deny'])
const ASK_STATES = new Set<string>(['approved', 'denied', 'expired', 'withdrawn'])

/** A question card only as its sender may describe it: known kinds and choices, a date, a line count. */
function cleanAsk (v: unknown): AskCard | undefined {
  if (!v || typeof v !== 'object') return undefined
  const a = v as Record<string, unknown>
  if (typeof a.kind !== 'string' || !ASK_KINDS.has(a.kind)) return undefined
  const choices = Array.isArray(a.choices) ? [...new Set(a.choices.filter((c): c is AskChoice => typeof c === 'string' && ASK_CHOICES.has(c)))] : []
  if (!choices.length) return undefined
  if (typeof a.expires !== 'string' || a.expires.length > 40 || Number.isNaN(Date.parse(a.expires))) return undefined
  if (!Number.isSafeInteger(a.lines) || (a.lines as number) < 1 || (a.lines as number) > 200) return undefined
  return {
    kind: a.kind as AskKind, choices, expires: new Date(Date.parse(a.expires)).toISOString(), lines: a.lines as number,
    ...(typeof a.ref === 'string' && /^[a-z0-9]{1,16}$/.test(a.ref) ? { ref: a.ref } : {}),
  }
}

export interface ChatMessage {
  id: string
  chat: string
  /** the sending device and its owner */
  device: string
  person: string
  at: string
  own: boolean
  kind: 'text' | 'payment' | 'request' | 'other'
  body: string
  replyTo?: string
  /** a reply in the thread under this message */
  thread?: string
  /** a thread reply also posted to the chat */
  alsoChat?: boolean
  /** the formatted text (format.ts), when it has formatting or mentions; `body` is its plain text */
  markdown?: string
  /** people mentioned */
  mentions?: string[]
  /** changed by its sender (ISO) */
  edited?: string
  /** removed: its text is gone, "This message was deleted" is shown */
  deleted?: boolean
  payment?: PaymentCard
  request?: PaymentRequest
  /** a question with buttons (AskCard) */
  ask?: AskCard
  /** emoji → people who reacted */
  reactions?: Record<string, string[]>
  failed?: boolean
  /** on its way out: shown at once, before the send finishes (its id isn't the real one yet) */
  sending?: boolean
}

export interface ChatSummary extends ChatMeta {
  kind: ChatKind
  /** the other people, by wallet identity */
  others: string[]
  unread: number
  last?: ChatMessage
  lastAt: string
}

/** A followed thread, for the Threads view. */
export interface ThreadSummary extends ThreadTotals {
  chat: string
  /** the message the thread is under */
  parent: string
}

/** History arriving from another of my devices, through the server. */
export interface IncomingHistory { from: string; got: number; of: number }

export interface MessengerSnapshot {
  /** bumps whenever any thread's loaded messages change */
  rev: number
  /** "Bringing your chats from your Mac…" */
  incoming?: IncomingHistory
  /** messages older than this many days are removed from this device (null: kept) */
  retentionDays: number | null
  status: 'starting' | 'ready' | 'error' | 'removed'
  error?: string
  me?: DeviceDescriptor
  /** this profile's devices, this one included */
  devices: DeviceDescriptor[]
  /** DMs, channels and workspaces this profile is in (requests aside) */
  chats: ChatSummary[]
  requests: ChatSummary[]
  /** followed threads, newest reply first */
  threads: ThreadSummary[]
  /** unread replies in followed threads */
  threadUnread: number
  unread: number
}

export interface SendOptions {
  /** quote this message (the older style of reply) */
  replyTo?: string
  /** reply in the thread under this message */
  thread?: string
  /** a thread reply also posted to the chat */
  alsoChat?: boolean
  /** ask a question with buttons (the text still says how to answer without them) */
  ask?: Omit<AskCard, 'answered'>
}

export interface MessengerWallet extends SigningWallet {
  createHmac: (args: { protocolID: [0 | 1 | 2, string]; keyID: string; counterparty: string; data: number[] }, originator?: string) => Promise<{ hmac: number[] }>
}

export interface MessengerDeps {
  wallet: MessengerWallet
  originator?: string
  messageBox: MessageBoxLike
  /** this profile's raw store on this device (Messenger encrypts what it puts there) */
  kv: Kv
  random: (n: number) => Uint8Array
  /** "Mac", "iPhone", … */
  deviceLabel: string
  /** a contact's chat request is accepted without asking */
  isContact: (person: string) => boolean
  /** a person's name as this profile knows them (for mentions in plain text) */
  nameOf?: (person: string) => string | undefined
  /**
   * Whether this wallet received the payment a card claims (by txid, for at least `sats`). Without
   * it, others' cards stay unverified ("says they paid") and can't settle a request. `after` (ISO):
   * the card pays a request made then, so only a payment the wallet took in after that counts.
   */
  verifyPayment?: (payment: { txid: string; sats: number; from: string; after?: string }) => Promise<boolean>
  now?: () => number
  /** `thread`: a reply in a followed thread; `mention`: this profile was mentioned */
  onNotify?: (note: { chat: string; person: string; body: string; title?: string; thread?: string; mention?: boolean }) => void
  /** every new message from someone else, once stored (an agent acts on these; screens use the snapshot) */
  onMessage?: (message: ChatMessage) => void
  onError?: (error: Error) => void
}

// ── Chat ids and the private-half shelf ─────────────────────────────────────

export const newChatId = (random: (n: number) => Uint8Array): string => {
  const b = random(16)
  b[6] = (b[6] & 0x0f) | 0x40; b[8] = (b[8] & 0x3f) | 0x80
  const h = Array.from(b, x => x.toString(16).padStart(2, '0')).join('')
  return `${h.slice(0, 8)}-${h.slice(8, 12)}-${h.slice(12, 16)}-${h.slice(16, 20)}-${h.slice(20)}`
}

/** Server history: parts sent at once to one device. */
const SEND_AT_ONCE = 3
/** A device that got no new history part for this long is asked for the rest. */
const RESUME_AFTER_MS = 3 * 60_000

interface HistoryProgress { from: string; tid: string; of: number; got: number[]; at: number; asked?: number; tries?: number }

/** Waiting requests kept from one person, and from everyone. */
const MAX_REQUESTS_FROM_ONE = 3
const MAX_REQUESTS = 50
const MAX_PARTS = 100_000
const ISO = /^\d{4}-\d\d-\d\dT\d\d:\d\d:\d\d(\.\d+)?Z$/
const BAD_EMOJI = new Set(['__proto__', 'constructor', 'prototype'])
/** A reaction is an emoji, not words: no spaces or control characters, no two letters in a row ("paid"), nothing invisible. */
const HIDDEN_ONE = new RegExp(HIDDEN_CHARS.source)
const notEmoji = (emoji: string) => /[\p{Cc}\s]|\p{L}\p{L}/u.test(emoji) || HIDDEN_ONE.test(emoji)
/** A message a thread, pin, edit or removal points at: an id (the library's are hex), never a key like __proto__. */
const isRef = (value: unknown): value is string => typeof value === 'string' && /^[0-9A-Za-z_-]{1,200}$/.test(value) && !BAD_EMOJI.has(value)
/** The id a message has while it's being sent (shown at once); nothing may point at it until it has its real one. */
const SENDING = 'sending-'
const notSentYet = (id: string | undefined): boolean => !!id && id.startsWith(SENDING)
const STILL_SENDING = 'That message is still being sent'
/** Threads kept per chat (each new message can start one): the least recent unfollowed ones go first. */
const MAX_THREADS = 2000
/** A chat's thread index is kept in this many parts, so a reply rewrites one part, not all of it. */
const THR_PARTS = 16
const thrPart = (parent: string): number => { let h = 0; for (let i = 0; i < parent.length; i++) h = (h * 31 + parent.charCodeAt(i)) | 0; return (h >>> 0) % THR_PARTS }

/** Content types shown as messages; any other is shown only when it carries text for older apps. */
const SHOWN_TYPES = new Set(['text', 'reply', 'markdown', 'bsv.payment', 'bsv.request'])

/** How long a device that isn't first in line waits before it checks the joiner got in (times its place in line). */
const RECHECK_MS = 90_000
const MAX_PENDING = 200
/** Of those, from one person: edits of messages that never come would otherwise fill the list, each rewriting it whole (up to 6 MB). */
const MAX_PENDING_FROM_ONE = 50
interface PendingChange { message: string; by: string; at: string; change: { body?: string; markdown?: string; deleted?: boolean } }

const textOf = (content: MessageContent): string => (typeof content.body === 'string' ? content.body : '').slice(0, 10_000)

/** A request's figure in a currency: a three-letter code and an amount above 0 and below a trillion. */
const fiatOf = (value: unknown): { currency: string; value: number } | undefined => {
  const f = value as { currency?: unknown; value?: unknown } | null | undefined
  return f && typeof f === 'object' && typeof f.currency === 'string' && /^[A-Z]{3}$/.test(f.currency) && typeof f.value === 'number' && Number.isFinite(f.value) && f.value > 0 && f.value < 1e12
    ? { currency: f.currency, value: f.value }
    : undefined
}

// ── The messenger ───────────────────────────────────────────────────────────

export class Messenger {
  private snapshot: MessengerSnapshot = { rev: 0, retentionDays: null, status: 'starting', devices: [], chats: [], requests: [], threads: [], threadUnread: 0, unread: 0 }
  /** per chat: the threads under its messages (`thr/<chat>/<part>`) */
  private threads = new Map<string, Record<string, ThreadInfo>>()
  private listeners = new Set<() => void>()
  private chats = new Map<string, ChatMeta>()
  private transcript!: Transcript<ChatMessage>
  /** my devices that got (or are getting) their history another way */
  private skipHistory = new Set<string>()
  /** server history this device is receiving, per chat */
  private receiving = new Map<string, HistoryProgress>()
  private outgoing = new Map<string, string>()
  private removedDevices = new Set<string>()
  private invitedAt = new Map<string, number>()
  /** `chat|person` for people who left a chat while this device ran: their old devices go before they're invited again */
  private departed = new Set<string>()
  /** `chat|person` → when someone still listed knocked from a device still in the group: they left, and their `bsv.left` is still on its way */
  private leftBeforeKnock = new Map<string, number>()
  private stops: Array<() => void> = []
  private lobbyTimer: ReturnType<typeof setTimeout> | null = null
  private closed = false
  /**
   * Deliveries the group has already moved past (a Welcome, a hidden or chat message) whose send
   * failed. The error holds the only copy of the bytes, so it's kept and retried, never dropped.
   * Memory only: after a restart, `join-me` with `again` is the backstop for a lost Welcome.
   */
  private undelivered: Array<{ error: BroadcastError | WelcomeDeliveryError; tries: number; next: number; done?: () => void }> = []
  private retrying: Promise<void> | null = null
  private readdedAt = new Map<string, number>()
  private askedAgainAt = new Map<string, number>()
  private emitTimer: ReturnType<typeof setTimeout> | null = null
  /** when the last few snapshots went out (for slowing down during a burst) */
  private emits: number[] = []
  /** each chat's last summary, kept while its meta and totals are the same objects */
  private summaryCache = new Map<string, { meta: ChatMeta; totals: ChatTotals; value: ChatSummary }>()
  /** messages on their way out, per chat: shown at once, in memory until the send returns */
  private sending = new Map<string, ChatMessage[]>()
  private activity: 'open' | 'foreground' | 'background' = 'foreground'

  private kv!: Kv
  private self!: DeviceDescriptor
  private directory!: DeviceDirectory
  private transport!: DeviceTransport
  private lobby!: Lobby
  private client!: GroupMessagingClient
  private invitations!: ManagedInvitations
  private readonly now: () => number
  lobbyIntervalMs = 10_000

  constructor (private readonly deps: MessengerDeps) {
    this.now = deps.now ?? Date.now
  }

  // ── Lifecycle ─────────────────────────────────────────────────────────────

  static async open (deps: MessengerDeps): Promise<Messenger> {
    const messenger = new Messenger(deps)
    await messenger.start()
    return messenger
  }

  private async start (): Promise<void> {
    const { wallet, originator, random } = this.deps
    try {
      const key = await deriveStorageKey(wallet, originator)
      this.kv = new EncryptedKv(this.deps.kv, key, random)
      // Joined over a copy link moments ago? Take that device and its chat state.
      const { publicKey: w } = await wallet.getPublicKey({ identityKey: true }, originator)
      let join = takePendingJoin(w)
      // Messages already ran here for this profile: keep that device (only the history comes in).
      const backupParts = join && await getJson(this.kv, 'device') ? join.parts : null
      // That joined device is now a stranger to its chats: unlinked below, once the lobby is up.
      const ghost = backupParts ? join!.descriptor.d : null
      if (backupParts) join = undefined
      if (join) {
        for (const [name, value] of join.entries) await this.kv.set(name, value)
        await setJson(this.kv, 'device', { key: join.key, descriptor: join.descriptor })
        await setJson(this.kv, 'hello-at', 0)
      }
      const device = await loadOrCreateDevice(this.kv, wallet, this.deps.deviceLabel, originator, () => new Date(this.now()))
      this.self = device.descriptor
      this.directory = new DeviceDirectory(this.kv)
      await this.directory.load()
      await this.directory.learn(this.self, true)
      if (await getJson<boolean>(this.kv, 'unlinked')) { this.set({ status: 'removed', me: this.self }); return }
      await this.loadState()
      if (join) for (const desc of [join.host, ...join.devices]) await this.directory.learn(desc)

      const isRemoved = (d: string) => this.removedDevices.has(d)
      this.transport = new DeviceTransport(this.deps.messageBox, this.self, device.key, this.directory, (from, data) => this.onApp(from, data), this.kv, isRemoved, 5000, this.now)
      this.lobby = new Lobby(this.deps.messageBox, this.self, device.key, this.directory, this.kv, this.now, isRemoved)
      this.client = await GroupMessagingClient.create({
        wallet: device.key as any,
        storage: libraryStorage(new PrefixedKv(this.kv, 'lib/')) as any,
        transport: this.transport as any,
      })
      this.invitations = new ManagedInvitations(this.client, new KvShelf(this.kv), {
        forAnswer: inviteId => {
          const chat = this.outgoing.get(inviteId)
          if (!chat) throw new Error('not one of ours')
          return chat
        },
        nameFor: inviteId => this.chats.get(this.outgoing.get(inviteId) ?? '')?.name,
        forWelcome: chatName => {
          if (!chatName || !CHAT_ID.test(chatName)) throw new Error('not a Messages chat')
          return chatName
        },
      }, failure => this.onInviteFailure(failure), (chat, peer) => { void this.onAdmitted(chat, peer).catch(error => this.report(error)) })
      this.stops.push(this.invitations.start())
      this.stops.push(this.client.on('inviteReceived', event => { void this.onInvite(event.inviteId, event.peer, event.chatName).catch(error => this.report(error)) }))
      this.stops.push(this.client.on('message', event => { void this.onMessage(event.chatId, event.sender, event.messageId, event.content).catch(error => this.report(error)) }))
      this.stops.push(this.client.on('membership', event => { void this.onMembership(event.chatId, event.added, event.removed).catch(error => this.report(error)) }))
      this.stops.push(this.transport.onError(error => this.report(error)))
      // Push: an entry reaching this person's lobby (a request, a knock) rings at once.
      void this.deps.messageBox.listen?.(LOBBY_BOX, () => { void this.readLobby() }).catch(error => this.report(error))
      // Pushes started or stopped: checks change pace (only on a real change, not every socket event).
      let wasLive = this.deps.messageBox.isLive?.() ?? false
      const stopLive = this.deps.messageBox.onLiveChange?.(() => {
        const live = this.deps.messageBox.isLive?.() ?? false
        if (live !== wasLive) { wasLive = live; this.setActivity(this.activity) }
      })
      if (stopLive) this.stops.push(stopLive)

      if (join) await this.takeJoin(join)
      const backup = [...(backupParts ?? []), ...(takePendingHistory(w) ?? [])]
      if (backup.length) await this.importHistory(backup)
      this.set({ status: 'ready', me: this.self })
      this.recompute()
      void this.applyRetention()
      // Introduce this device to its siblings (at most twice a day), then catch up.
      const lastHello = await getJson<number>(this.kv, 'hello-at') ?? 0
      if (this.now() - lastHello > 12 * 3600_000) {
        try { await this.lobby.post(this.self.w, { kind: 'hello' }); await setJson(this.kv, 'hello-at', this.now()) } catch (error) { this.report(error) }
      }
      if (ghost && ghost !== this.self.d) await this.removeDevice(ghost).catch(error => this.report(error))
      this.scheduleLobby(0)
    } catch (error) {
      this.set({ status: 'error', error: error instanceof Error ? error.message : String(error) })
      throw error
    }
  }

  async close (): Promise<void> {
    this.closed = true
    if (this.lobbyTimer) clearTimeout(this.lobbyTimer)
    for (const stop of this.stops.splice(0)) { try { stop() } catch { /* already gone */ } }
    try { await this.client?.close() } catch { /* already closed */ }
    try { await this.transport?.close() } catch { /* already closed */ }
    try { await this.deps.messageBox.close?.() } catch { /* already closed */ }
  }

  // ── Deliveries the group already moved past ───────────────────────────────

  private onInviteFailure (failure: { stage: string; chatId: string; reason: string; undelivered?: BroadcastError | WelcomeDeliveryError }) {
    this.report(new Error(`${failure.stage} ${failure.chatId}: ${failure.reason}`))
    if (failure.undelivered) { this.queueDelivery(failure.undelivered); void this.retryDeliveries() }
  }

  private queueDelivery (error: BroadcastError | WelcomeDeliveryError, done?: () => void, waitMs = 15_000) {
    this.undelivered.push({ error, tries: 0, next: this.now() + waitMs, done })
  }

  /** Sends again what's due; each item backs off from 15 seconds to 3 hours, then is reported and dropped. */
  private retryDeliveries (): Promise<void> {
    this.retrying ??= (async () => {
      const waits = [15_000, 60_000, 5 * 60_000, 30 * 60_000, 3 * 3600_000]
      for (const item of this.undelivered.splice(0)) {
        if (this.closed) return
        if (item.next > this.now()) { this.undelivered.push(item); continue }
        try {
          await this.client.retryDelivery(item.error)
          try { item.done?.() } catch (error) { this.report(error) }
        } catch (error) {
          // A retry that reaches some but not all throws again, naming the ones still missing.
          if (error instanceof BroadcastError || error instanceof WelcomeDeliveryError) item.error = error
          if (++item.tries < waits.length) { item.next = this.now() + waits[item.tries]; this.undelivered.push(item) } else this.report(error)
        }
      }
    })().finally(() => { this.retrying = null })
    return this.retrying
  }

  /**
   * Sends a hidden message (state, directory, links, pins, edits, removals, cancels, profile).
   * Once the group has encrypted it, only delivery is left: a failed delivery is queued, never
   * dropped, and counts as sent. Throws only when nothing was sent.
   */
  private async sendHidden (chat: string, content: MessageContent, required = true): Promise<boolean> {
    const group = await this.client.getGroup(chat)
    if (!group) { if (required) throw new Error('This chat is still being set up'); return false }
    try {
      await group.sendContent(content)
    } catch (error) {
      if (error instanceof BroadcastError) { this.queueDelivery(error); return true }
      throw error
    }
    return true
  }

  /**
   * How often to check. `open`: Messages is on screen. `foreground`: the app is in front elsewhere,
   * or the desktop window is behind others or in the tray. `background`: a phone app in the
   * background (no checks: nothing shows until it comes back, and coming back checks at once).
   * While pushes arrive (mailbox.ts), checks are only a fallback, so they're slower.
   */
  setActivity (level: 'open' | 'foreground' | 'background') {
    this.activity = level
    if (!this.transport) return
    const live = this.deps.messageBox.isLive?.() ?? false
    const [inbox, lobby] = level === 'background' ? [0, 0]
      : level === 'open' ? (live ? [30_000, 60_000] : [3000, 8000])
      : (live ? [60_000, 120_000] : [10_000, 20_000])
    this.transport.setPace(inbox)
    this.lobbyIntervalMs = lobby
    if (level === 'background') { if (this.lobbyTimer) clearTimeout(this.lobbyTimer); this.lobbyTimer = null; return }
    void this.transport.poke()
    this.scheduleLobby(0)
  }

  /** Faster checks while the person is looking at Messages; slower otherwise (`open` or `foreground`). */
  setActive (active: boolean) { this.setActivity(active ? 'open' : 'foreground') }

  /** A reply is on its way to this device (the invitation exchange): check often until it's in. */
  private expectReply () { this.transport?.hurry() }

  /** Check for new messages and devices now. */
  async refresh (): Promise<void> {
    await Promise.all([this.transport?.poke(), this.readLobby()])
  }

  // ── Snapshot ──────────────────────────────────────────────────────────────

  subscribe = (listener: () => void) => { this.listeners.add(listener); return () => { this.listeners.delete(listener) } }
  getSnapshot = () => this.snapshot

  private set (patch: Partial<MessengerSnapshot>) {
    this.snapshot = { ...this.snapshot, ...patch }
    this.listeners.forEach(listener => listener())
  }

  private recompute () {
    if (this.emitTimer) return
    // A change shows within 30 ms. During a burst (four snapshots in the last second: a poll of many
    // messages, history coming in) every 250 ms, so screens keep up (on the phone they share the JS
    // thread with this).
    const now = Date.now()
    this.emits = this.emits.filter(at => now - at < 1000)
    const delay = this.emits.length >= 4 ? 250 : 30
    this.emitTimer = setTimeout(() => {
      this.emitTimer = null
      this.emits.push(Date.now())
      const me = this.self?.w
      const summaries: ChatSummary[] = [...this.chats.values()].filter(c => c.state !== 'left' && c.state !== 'declined').map(meta => {
        const totals = this.transcript?.totals(meta.id) ?? { unread: 0, count: 0 }
        // An unchanged chat keeps its summary object, so rows and memos that compare by identity hold.
        const kept = this.summaryCache.get(meta.id)
        if (kept && kept.meta === meta && kept.totals === totals) return kept.value
        const last = totals.last as unknown as ChatMessage | undefined
        const unread = meta.muted && meta.state !== 'request' ? 0 : totals.unread
        const kind: ChatKind = meta.x?.kind ?? (meta.space?.kind ?? 'dm')
        const value: ChatSummary = { ...meta, kind, others: meta.persons.filter(p => p !== me), unread, last, lastAt: last?.at ?? meta.createdAt }
        this.summaryCache.set(meta.id, { meta, totals, value })
        return value
      }).sort((a, b) => b.lastAt.localeCompare(a.lastAt))
      const same = (a: ChatSummary[], b: ChatSummary[]) => a.length === b.length && a.every((c, i) => c === b[i])
      const chatsNow = summaries.filter(c => c.state !== 'request')
      const requestsNow = summaries.filter(c => c.state === 'request')
      const chats = same(chatsNow, this.snapshot.chats) ? this.snapshot.chats : chatsNow
      const requests = same(requestsNow, this.snapshot.requests) ? this.snapshot.requests : requestsNow
      const threads: ThreadSummary[] = []
      for (const [chat, byParent] of this.threads) {
        const meta = this.chats.get(chat)
        if (!meta || meta.state === 'left' || meta.state === 'declined' || meta.state === 'request') continue
        for (const [parent, info] of Object.entries(byParent)) if (info.followed && info.replies.length) threads.push({ chat, parent, ...threadTotals(info) })
      }
      threads.sort((a, b) => (b.lastAt ?? '').localeCompare(a.lastAt ?? ''))
      const threadUnread = threads.reduce((n, t) => n + (this.chats.get(t.chat)?.muted ? 0 : t.unread), 0)
      this.set({
        devices: this.directory ? this.directory.devicesOf(me).filter(d => !this.removedDevices.has(d.d)) : [],
        chats, requests, threads, threadUnread,
        unread: chats.reduce((n, c) => n + (c.muted ? 0 : c.unread), 0) + requests.length + threadUnread,
        incoming: this.incomingSummary(),
        rev: this.snapshot.rev + 1,
      })
    }, delay)
  }

  /**
   * A thread's loaded messages, oldest first. The first call starts loading its newest pages (the
   * snapshot changes when they're in); `loadOlder` adds earlier ones.
   */
  messagesOf (chat: string): ChatMessage[] {
    if (!this.transcript) return []
    if (!this.transcript.isLoaded(chat) && (this.transcript.totals(chat).count ?? 0) > 0 && !this.loading.has(chat)) {
      this.loading.add(chat)
      void this.transcript.load(chat).then(() => this.recompute(), error => this.report(error)).finally(() => this.loading.delete(chat))
    }
    const all = this.transcript.loadedOf(chat)
    const out = this.sending.get(chat)
    const cached = this.chatViews.get(chat)
    if (cached && cached.all === all && cached.out === out) return cached.list
    const kept = all.some(m => !inChat(m)) ? all.filter(inChat) : all
    const list = out?.length ? [...kept, ...out.filter(inChat)] : kept
    this.chatViews.set(chat, { all, out, list })
    return list
  }
  private loading = new Set<string>()
  private chatViews = new Map<string, { all: ChatMessage[]; out?: ChatMessage[]; list: ChatMessage[] }>()

  /** A chat's loaded messages without starting a load (lists of many chats, such as Threads). */
  peekMessages (chat: string): ChatMessage[] { return this.transcript?.loadedOf(chat) ?? [] }

  /** Each chat's text folded for search, kept while the chat is unchanged, so typing a search reads memory only. */
  private searchable = new Map<string, { version: number; list: Array<{ m: ChatMessage; text: string }> }>()

  /**
   * Messages stored on this device that contain `query` (case and accents ignored), newest first, at
   * most `limit`: for search. Reads this device's pages, never the server. Only chats you're in:
   * not message requests from people you haven't accepted, and not chats you left. Deleted
   * messages are left out.
   */
  async searchMessages (query: string, limit = 50): Promise<ChatMessage[]> {
    const q = foldForSearch(query)
    if (q.length < 2 || !this.transcript) return []
    const found: ChatMessage[] = []
    for (const meta of this.chats.values()) {
      if (meta.state !== 'active') continue
      const version = this.transcript.versionOf(meta.id)
      let entry = this.searchable.get(meta.id)
      if (!entry || entry.version !== version) {
        const all = await this.transcript.readAll(meta.id)
        entry = { version, list: all.filter(m => m.body && !m.deleted).map(m => ({ m, text: foldForSearch(m.body) })) }
        this.searchable.set(meta.id, entry)
      }
      for (const { m, text } of entry.list) if (text.includes(q)) found.push(m)
    }
    return found.sort((a, b) => (a.at < b.at ? 1 : a.at > b.at ? -1 : 0)).slice(0, limit)
  }

  /** A chat's thread index: the same object until one of its threads changes (a memo key for screens). */
  threadsOf (chat: string): Readonly<Record<string, ThreadInfo>> | undefined { return this.threads.get(chat) }

  private setSending (chat: string, list: ChatMessage[]) {
    if (list.length) this.sending.set(chat, list); else this.sending.delete(chat)
    this.recompute()
  }

  /** Loads one more page of earlier messages; false when there are none. */
  async loadOlder (chat: string): Promise<boolean> {
    const more = await this.transcript.loadOlder(chat)
    this.recompute()
    return more
  }

  hasOlder (chat: string): boolean { return this.transcript?.hasOlder(chat) ?? false }
  chat (chat: string): ChatMeta | undefined { return this.chats.get(chat) }
  /** A person's devices this device knows of (for "2 devices"). */
  devicesOf (person: string): DeviceDescriptor[] { return this.directory?.devicesOf(person).filter(d => !this.removedDevices.has(d.d)) ?? [] }

  // ── Persistence ───────────────────────────────────────────────────────────

  private async loadState () {
    for (const key of await this.kv.keys('chat/')) {
      const meta = await getJson<ChatMeta>(this.kv, key)
      if (meta) this.chats.set(meta.id, meta)
    }
    this.transcript = new Transcript<ChatMessage>(this.kv)
    await this.transcript.open(chat => this.chats.get(chat)?.readAt)
    for (const d of await getJson<string[]>(this.kv, 'skip-history') ?? []) this.skipHistory.add(d)
    for (const tid of await getJson<string[]>(this.kv, 'history-done') ?? []) this.historyDone.add(tid)
    for (const [chat, progress] of Object.entries(await getJson<Record<string, HistoryProgress>>(this.kv, 'receiving') ?? {})) this.receiving.set(chat, progress)
    this.snapshot = { ...this.snapshot, retentionDays: await getJson<number | null>(this.kv, 'retention-days') ?? null }
    for (const key of await this.kv.keys('out/')) {
      const chat = await getJson<string>(this.kv, key)
      if (chat) this.outgoing.set(key.slice(4), chat)
    }
    for (const d of await getJson<string[]>(this.kv, 'removed-devices') ?? []) this.removedDevices.add(d)
    this.myName = await getJson<string | null>(this.kv, 'my-name') ?? undefined
    for (const key of await this.kv.keys('pend/')) {
      const list = await getJson<PendingChange[]>(this.kv, key)
      if (Array.isArray(list)) this.pending.set(key.slice(5), list.filter(c => c && isRef(c.message) && isPerson(c.by)).slice(-MAX_PENDING))
    }
    for (const r of await getJson<Array<{ chat: string; id: string; sats: number; to: string; at: string; memo?: string }>>(this.kv, 'open-requests') ?? []) if (r && typeof r.id === 'string') this.openRequestIndex.set(r.id, r)
    for (const [person, v] of Object.entries(await getJson<Record<string, { name: string; at: string }>>(this.kv, 'names') ?? {})) if (isPerson(person) && v && typeof v.name === 'string') this.names.set(person, v)
    // `thr/<chat>/<part>`. An older `thr/<chat>` (the whole index in one value; it sorts first, so
    // parts written since win) is split into parts once.
    const whole: string[] = []
    for (const key of await this.kv.keys('thr/')) {
      const part = await getJson<Record<string, ThreadInfo>>(this.kv, key)
      if (!part) continue
      const [chat, n] = key.slice(4).split('/')
      this.threads.set(chat, { ...(this.threads.get(chat) ?? {}), ...part })
      if (n === undefined) whole.push(chat)
    }
    for (const chat of whole) { await this.saveThreads(chat); await this.kv.delete(`thr/${chat}`) }
  }

  /**
   * Writes the parts of a chat's thread index that hold `parents` (every part when not given). One
   * part is about a sixteenth of the index: 1.8 MB and 27 ms per reply at 1,000 threads, otherwise.
   */
  private async saveThreads (chat: string, parents?: Iterable<string>) {
    const byParent = this.threads.get(chat) ?? {}
    const ns = parents ? [...new Set([...parents].map(thrPart))] : Array.from({ length: THR_PARTS }, (_, i) => i)
    const out = new Map<number, Record<string, ThreadInfo>>(ns.map(n => [n, {}]))
    for (const [p, info] of Object.entries(byParent)) { const part = out.get(thrPart(p)); if (part) part[p] = info }
    for (const [n, part] of out) await setJson(this.kv, `thr/${chat}/${n}`, part)
  }

  private async saveChat (meta: ChatMeta) {
    this.chats.set(meta.id, meta)
    await setJson(this.kv, `chat/${meta.id}`, meta)
    this.recompute()
  }
  /**
   * Changes a chat's meta from what it is now: `fn` gets the current meta and returns the next
   * (undefined: no change). Read and written in one step, so a change another handler made while
   * the caller awaited is never written over. `saveChat` is only for a meta built in this tick.
   */
  private async patchChat (id: string, fn: (meta: ChatMeta) => ChatMeta | undefined): Promise<ChatMeta | undefined> {
    const current = this.chats.get(id)
    if (!current) return undefined
    const next = fn(current)
    if (!next || next === current) return current
    await this.saveChat(next)
    return next
  }


  private async putMessage (m: ChatMessage) {
    await this.transcript.put(m, this.chats.get(m.chat)?.readAt)
    await this.indexThreads(m.chat, [m])
    await this.afterStored(m.chat, [m])
    this.recompute()
  }

  /**
   * What a stored message may have been waiting for: an edit or a removal that reached this device
   * first (`pend/<chat>`), and the thread under a message of mine that had replies indexed before it
   * (history comes newest first): that thread is followed now.
   */
  private async afterStored (chat: string, messages: ChatMessage[]) {
    const waiting = this.pending.get(chat)
    if (waiting?.length) {
      const ids = new Set(messages.map(m => m.id))
      const due = waiting.filter(c => ids.has(c.message))
      if (due.length) {
        this.pending.set(chat, waiting.filter(c => !ids.has(c.message)))
        await this.savePending(chat)
        for (const c of due) await this.applyChange(chat, c.message, c.by, c.change, c.at, false)
      }
    }
    const byParent = this.threads.get(chat)
    if (!byParent) return
    const follow = messages.filter(m => m.own && byParent[m.id] && !byParent[m.id].followed && !byParent[m.id].unfollowed && byParent[m.id].replies.length)
    if (!follow.length) return
    const next = { ...byParent }
    for (const m of follow) next[m.id] = { ...next[m.id], followed: true }
    this.threads.set(chat, next)
    await this.saveThreads(chat, follow.map(m => m.id))
  }

  /** Edits and removals that came before their message (per chat, the newest 200). */
  private pending = new Map<string, PendingChange[]>()
  private async savePending (chat: string) {
    const list = this.pending.get(chat) ?? []
    if (list.length) await setJson(this.kv, `pend/${chat}`, list); else await this.kv.delete(`pend/${chat}`)
  }

  /**
   * Keeps each thread's replies (ids, times, who) so the chat can show "3 replies" and the
   * Threads view can count unread ones without reading the whole chat. Following starts when
   * this profile wrote the message or a reply, or was mentioned in the thread.
   */
  private async indexThreads (chat: string, messages: ChatMessage[]) {
    const me = this.self.w
    const replies = new Map<string, ChatMessage[]>()
    for (const m of messages) if (m.thread && m.thread !== m.id) { const list = replies.get(m.thread); if (list) list.push(m); else replies.set(m.thread, [m]) }
    if (!replies.size) return
    const involvedIn = (list: ChatMessage[]) => list.some(m => m.own || (m.mentions ?? []).includes(me))
    // Transcript lookups first (they wait on the chat's lock); the index is then read, changed and
    // written in one step, so a reply indexed meanwhile, or a follow or read, isn't written over.
    const mineParent = new Map<string, boolean>()
    for (const [parent, list] of replies) {
      if (!involvedIn(list) && !this.threads.get(chat)?.[parent]) mineParent.set(parent, !!(await this.transcript.find(chat, parent, 4))?.own)
    }
    const byParent: Record<string, ThreadInfo> = { ...(this.threads.get(chat) ?? {}) }
    let changed = false
    for (const [parent, list] of replies) {
      const current = byParent[parent]
      const next = addReplies(current, list.map(m => ({ id: m.id, at: m.at, person: m.person, own: m.own })))
      if (!next) continue
      if (!next.unfollowed && (involvedIn(list) || (!current && mineParent.get(parent)))) next.followed = true
      // My own reply: everything up to it has been seen.
      const lastOwn = list.filter(m => m.own).map(m => m.at).sort().pop()
      if (lastOwn && (!next.readAt || lastOwn > next.readAt)) next.readAt = lastOwn
      byParent[parent] = next
      changed = true
    }
    if (!changed) return
    const dropped: string[] = []
    const parents = Object.keys(byParent)
    if (parents.length > MAX_THREADS) {
      const last = (p: string) => byParent[p].replies[byParent[p].replies.length - 1]?.at ?? ''
      for (const p of parents.filter(p => !byParent[p].followed).sort((a, b) => last(a).localeCompare(last(b))).slice(0, parents.length - MAX_THREADS)) { delete byParent[p]; dropped.push(p) }
    }
    this.threads.set(chat, byParent)
    await this.saveThreads(chat, [...replies.keys(), ...dropped])
  }

  // ── Starting and answering chats ──────────────────────────────────────────

  /** Starts a chat with these people (by wallet identity). Returns its id at once; they're asked in the background. */
  async startChat (persons: string[], name?: string): Promise<string> {
    const me = this.self.w
    // Identifiers in one case, so the same person typed twice (or in capitals) is one person.
    const others = [...new Set(persons.map(p => (typeof p === 'string' ? p.toLowerCase() : '')).filter(p => isPerson(p) && p !== me))]
    if (!others.length) throw new Error('Pick someone to message')
    // A one-to-one chat that already exists is reopened.
    if (others.length === 1 && !name) {
      const existing = [...this.chats.values()].find(c => !c.x && !c.space && c.state !== 'left' && c.state !== 'declined' && c.persons.length === 2 && c.persons.includes(others[0]))
      if (existing) return existing.id
    }
    const id = newChatId(this.deps.random)
    const meta: ChatMeta = { id, name: name?.trim() || undefined, persons: [me, ...others], createdBy: me, state: 'waiting', createdAt: new Date(this.now()).toISOString(), inviter: this.self.d, readAt: new Date(this.now()).toISOString(), asked: others }
    await this.saveChat(meta)
    const item = { kind: 'request' as const, chat: id, name: meta.name, persons: meta.persons, ...(this.myName ? { who: this.myName } : {}) }
    await this.postRequests(id, [...others, me], item)
    // A contact's device accepts at once and asks to be added.
    this.expectReply()
    return id
  }

  /** Accept a request: this device and its siblings ask to be added. */
  async accept (chat: string): Promise<void> {
    const meta = this.chats.get(chat)
    if (!meta || meta.state !== 'request') return
    await this.join(meta)
    await this.lobby.post(this.self.w, { kind: 'accepted', chat }).catch(error => this.report(error))
  }

  async decline (chat: string): Promise<void> {
    const meta = this.chats.get(chat)
    if (!meta) return
    await this.patchChat(meta.id, m => ({ ...m, state: 'declined' }))
    await this.lobby.post(this.self.w, { kind: 'declined', chat }).catch(error => this.report(error))
  }

  private async join (meta: ChatMeta) {
    // A new attempt: the one-invitation-per-join record of any earlier attempt no longer applies.
    this.answeredFor.delete(meta.id)
    // `meta` may be new here (not saved yet), so it's the fallback, not the source. A chat left or
    // declined before and asked into again: the device asking now is the one that adds this device.
    const known = this.chats.get(meta.id)
    const again = known && known !== meta && (known.state === 'left' || known.state === 'declined') && meta.inviter
    await this.saveChat({ ...(known ?? meta), ...(again ? { inviter: meta.inviter } : {}), state: 'joining' })
    if (meta.inviter) await this.transport.sendApp(meta.inviter, { kind: 'join-me', chat: meta.id }).catch(error => this.report(error))
    this.expectReply()
    // An invitation that arrived before the request was accepted (from whoever asked, or my own devices).
    for (const invite of await this.client.invites.list('inbound')) {
      if (invite.kind !== 'keyPackageRequest' || invite.chatName !== meta.id) continue
      if (invite.peer === meta.inviter || this.directory.get(invite.peer)?.w === this.self.w) await this.acceptInvite(invite.inviteId, meta.id)
    }
  }

  /**
   * The chats this device answered an invitation for lately (chat -> when). Two devices may both
   * invite the same one (a link maker's, a channel's creator's): one answer is enough, the rest are
   * turned down, or each would add this device again. Forgotten once the chat is set up here, or
   * when this device asks again (`askAgain`: its one answer may have been lost).
   */
  private answeredFor = new Map<string, number>()

  private acceptedInvites = new Set<string>()

  private async acceptInvite (inviteId: string, chat?: string) {
    // The same invitation can come round twice (its event, and a look through the inbox): once is enough.
    if (this.acceptedInvites.has(inviteId)) return
    if (chat) {
      // Set up here already: the Welcome could never join it, and each answer shelves a key.
      if (await this.client.getGroup(chat)) { this.answeredFor.delete(chat); await this.client.invites.decline(inviteId).catch(() => undefined); return }
      const at = this.answeredFor.get(chat)
      if (at !== undefined && this.now() - at < 10 * 60_000) { await this.client.invites.decline(inviteId).catch(() => undefined); return }
      this.answeredFor.set(chat, this.now())
    }
    this.acceptedInvites.add(inviteId)
    if (this.acceptedInvites.size > 500) this.acceptedInvites.delete(this.acceptedInvites.values().next().value as string)
    try { await this.invitations.accept(inviteId); this.expectReply() } catch (error) { this.acceptedInvites.delete(inviteId); if (chat) this.answeredFor.delete(chat); this.report(error) }
  }

  private async onInvite (inviteId: string, peer: string, chatName?: string) {
    const from = this.directory.get(peer)
    if (!from || this.removedDevices.has(peer)) { await this.client.invites.decline(inviteId).catch(() => undefined); return }
    // My own devices: always. Someone else: only the device that asked me, into a chat I accepted.
    if (from.w === this.self.w) return this.acceptInvite(inviteId, chatName && CHAT_ID.test(chatName) ? chatName : undefined)
    const meta = chatName ? this.chats.get(chatName) : undefined
    // Not when the chat is already set up here (the Welcome could never join it; each answer shelves a key).
    if (meta && peer === meta.inviter && (meta.state === 'joining' || meta.state === 'active' || meta.state === 'waiting') && !(await this.client.getGroup(meta.id))) return this.acceptInvite(inviteId, meta.id)
    // Joining an open channel: its creator or a workspace admin adds me (any other member could
    // answer first with a group of their own under this id). A link: its maker's devices.
    if (meta?.state === 'joining') {
      const ws = meta.space?.kind === 'channel' && meta.space.ws ? this.chats.get(meta.space.ws) : undefined
      const vouched = ws?.state === 'active' && ws.x?.kind === 'workspace' && (from.w === meta.createdBy || from.w === ws.dir?.[meta.id]?.by || ws.x.admins.includes(from.w) || from.w === this.introducerOf(ws))
      if (vouched) return this.acceptInvite(inviteId, meta.id)
      if (meta.knockedTo && meta.knockedTo === from.w) return this.acceptInvite(inviteId, meta.id)
    }
    // Not for a chat waiting on it: turn it down rather than keep it.
    if (!meta || meta.state !== 'request') await this.client.invites.decline(inviteId).catch(() => undefined)
  }

  private async onApp (from: DeviceDescriptor, data: unknown) {
    const x = data as { kind?: string; chat?: string; part?: number; of?: number; tid?: string; meta?: Partial<ChatMeta>; messages?: ChatMessage[]; z?: string; parts?: number[] }
    if (!x || typeof x.kind !== 'string' || typeof x.chat !== 'string' || !CHAT_ID.test(x.chat)) return
    if (x.kind === 'join-me') {
      // My own devices, or someone this profile asked into the chat.
      const meta = this.chats.get(x.chat)
      if (!meta || meta.state === 'left' || meta.state === 'declined') return
      if (from.w !== this.self.w && !((meta.asked ?? []).includes(from.w) && meta.persons.includes(from.w))) return
      await this.invite(x.chat, from.d, (x as { again?: unknown }).again === true)
    } else if (x.kind === 'history' && from.w === this.self.w) {
      // The first format: up to 40 messages in the clear JSON of the (encrypted) note.
      await this.importPart({ v: 1, chat: x.chat, meta: (x.meta ?? {}) as any, messages: Array.isArray(x.messages) ? x.messages.slice(0, 500) : [] })
    } else if (x.kind === 'history2' && from.w === this.self.w && typeof x.z === 'string' && typeof x.tid === 'string' && x.tid.length <= 64
      && Number.isSafeInteger(x.part) && Number.isSafeInteger(x.of) && x.part! >= 0 && x.part! < x.of! && x.of! <= MAX_PARTS) {
      const part = unpackPart<ChatMessage>(fromBase64(x.z))
      if (!part || part.chat !== x.chat) return
      await this.importPart(part)
      if (this.historyDone.has(x.tid)) return
      let progress = this.receiving.get(x.chat)
      if (!progress || progress.tid !== x.tid) {
        // A newer transfer replaces an older one: the older one's late parts are done with.
        if (progress) this.finishTransfer(progress.tid)
        progress = { from: from.d, tid: x.tid, of: x.of!, got: [], at: this.now() }
      }
      if (!progress.got.includes(x.part!)) progress.got.push(x.part!)
      progress.at = this.now()
      if (progress.got.length >= progress.of) { this.receiving.delete(x.chat); this.finishTransfer(x.tid) }
      else this.receiving.set(x.chat, progress)
      await setJson(this.kv, 'receiving', Object.fromEntries(this.receiving))
      this.recompute()
    } else if (x.kind === 'history-more' && from.w === this.self.w) {
      // My other device lost some parts: the chat again (parts merge, so repeats cost nothing).
      await this.sendHistory(x.chat, from.d)
    }
  }

  private historyDone = new Set<string>()
  private finishTransfer (tid: string) {
    this.historyDone.add(tid)
    if (this.historyDone.size > 200) this.historyDone.delete(this.historyDone.values().next().value as string)
    void setJson(this.kv, 'history-done', [...this.historyDone]).catch(error => this.report(error))
  }

  /** Merges a history part (from another of my devices or a backup). */
  private async importPart (part: HistoryPart<ChatMessage>) {
    const chat = part.chat
    if (!CHAT_ID.test(chat)) return
    const existing = this.chats.get(chat)
    const meta = part.meta ?? ({} as HistoryPart['meta'])
    const persons = Array.isArray(meta.persons) ? meta.persons.filter(p => typeof p === 'string' && /^0[23][0-9a-f]{64}$/i.test(p)).slice(0, 64) : []
    const readAt = [existing?.readAt, typeof meta.readAt === 'string' ? meta.readAt : undefined].filter(Boolean).sort().pop()
    // Everything the part doesn't carry (pins, `defaultsJoined`, knocks, who was kicked...) stays as it is.
    await this.saveChat({
      ...(existing ?? {}),
      id: chat,
      name: existing?.name ?? (typeof meta.name === 'string' ? cleanName(meta.name) || undefined : undefined),
      persons: [...new Set([...(existing?.persons ?? []), ...persons, this.self.w])],
      createdBy: existing?.createdBy ?? (typeof meta.createdBy === 'string' ? meta.createdBy : this.self.w),
      state: existing ? existing.state : (meta.state === 'left' ? 'left' : 'waiting'),
      createdAt: existing?.createdAt ?? (typeof meta.createdAt === 'string' ? meta.createdAt : new Date(this.now()).toISOString()),
      readAt,
      muted: existing?.muted ?? !!meta.muted,
      ...(existing?.asked ? { asked: existing.asked } : {}),
      ...(existing?.inviter ? { inviter: existing.inviter } : {}),
      ...(existing?.x ? { x: existing.x, dir: existing.dir, links: existing.links } : {}),
    })
    if (!existing?.x && meta.sp) await this.saveChat(this.adoptSpace(this.chats.get(chat)!, meta.sp as SpaceCopy))
    const messages: ChatMessage[] = []
    for (const m of part.messages.slice(0, 5000)) {
      if (!m || typeof m.id !== 'string' || m.id.length > 200 || typeof m.at !== 'string' || !ISO.test(m.at) || typeof m.body !== 'string' || typeof m.person !== 'string') continue
      const { thread, alsoChat, markdown, mentions, ...rest } = m
      messages.push({
        ...rest, body: m.body.slice(0, 10_000), chat, own: m.person === this.self.w, failed: false, reactions: cleanReactions(m.reactions),
        ...(isRef(thread) && thread !== m.id ? { thread, ...(alsoChat ? { alsoChat: true } : {}) } : {}),
        ...(typeof markdown === 'string' ? { markdown: markdown.slice(0, 20_000) } : {}),
        ...(Array.isArray(mentions) ? { mentions: mentions.filter(isPerson).slice(0, 50) } : {}),
      })
    }
    await this.transcript.putMany(chat, messages, readAt)
    await this.indexThreads(chat, messages)
    await this.afterStored(chat, messages)
    await this.adoptNames(meta)
    this.recompute()
  }

  /**
   * Chosen names from another of my own devices (history, a backup): mine, if I have none yet, and
   * other people's that I haven't learned. Only parts from my own devices get here.
   */
  private async adoptNames (meta: HistoryPart['meta']) {
    if (!meta) return
    if (!this.myName && typeof meta.myName === 'string') {
      const mine = cleanName(meta.myName).slice(0, 40)
      if (mine) { this.myName = mine; await setJson(this.kv, 'my-name', mine); this.recompute() }
    }
    if (meta.names && typeof meta.names === 'object' && !Array.isArray(meta.names)) {
      for (const [person, name] of Object.entries(meta.names).slice(0, 200)) if (typeof name === 'string' && isPerson(person) && !this.names.has(person)) await this.learnName(person, name)
    }
  }

  private incomingSummary (): IncomingHistory | undefined {
    if (!this.receiving.size) return undefined
    let got = 0; let of = 0; let from = ''
    for (const progress of this.receiving.values()) { got += progress.got.length; of += progress.of; from = progress.from }
    return { from: this.directory?.get(from)?.label ?? '', got, of }
  }

  /** Asks for history parts that stopped coming. */
  private async resumeHistory () {
    for (const [chat, progress] of [...this.receiving]) {
      if (this.now() - progress.at < RESUME_AFTER_MS || (progress.asked && this.now() - progress.asked < RESUME_AFTER_MS)) continue
      // Asked three times and nothing: that device is gone; stop showing progress.
      if ((progress.tries ?? 0) >= 3 || !this.directory.get(progress.from) || this.removedDevices.has(progress.from)) {
        this.receiving.delete(chat)
        this.finishTransfer(progress.tid)
        continue
      }
      progress.asked = this.now()
      progress.tries = (progress.tries ?? 0) + 1
      await this.transport.sendApp(progress.from, { kind: 'history-more', chat }).catch(error => this.report(error))
    }
    await setJson(this.kv, 'receiving', Object.fromEntries(this.receiving))
    this.recompute()
  }

  /** Runs the library's invitation exchange with one device, for one chat (once per 10 minutes). */
  private async invite (chat: string, device: string, readd = false) {
    const key = `${chat}|${device}`
    const person = this.directory.get(device)?.w
    // Someone who left and is let in again: invited again, whenever their device was last invited.
    const back = !!person && this.departed.has(`${chat}|${person}`)
    if (!back && this.now() - (this.invitedAt.get(key) ?? 0) < 10 * 60_000) return
    this.invitedAt.set(key, this.now())
    try {
      const group = await this.client.getGroup(chat)
      if (group && back) {
        // They left, and are let in again before their old devices were taken out: those go first,
        // or this invitation finds the device already in and sends nothing.
        this.departed.delete(`${chat}|${person}`)
        const stale = (await group.info()).members.map(m => m.identityKey).filter(d => this.directory.get(d)?.w === person)
        if (stale.length) await group.removeMembers(stale)
      } else if (group && (await group.info()).members.some(m => m.identityKey === device)) {
        // In the tree, but it says it never got in (its Welcome was lost): out, then in afresh.
        // Each re-add is a commit to every member, so at most once an hour per device.
        if (!readd || this.now() - (this.readdedAt.get(key) ?? 0) < 3600_000) return
        this.readdedAt.set(key, this.now())
        await group.removeMembers([device])
      }
      const inviteId = await this.client.invites.send(device, { chatName: chat })
      // Its key package comes back next.
      this.expectReply()
      this.outgoing.set(inviteId, chat)
      await setJson(this.kv, `out/${inviteId}`, chat)
    } catch (error) {
      this.invitedAt.delete(key)
      this.report(error)
    }
  }

  /** A device was added to a chat by this one: share who's who; give my own new device the history. */
  private async onAdmitted (chat: string, device: string) {
    const meta = this.chats.get(chat)
    if (meta && meta.state !== 'active') await this.patchChat(meta.id, m => ({ ...m, state: 'active' }))
    await this.shareDevices(chat)
    const added = this.directory.get(device)
    if (added && added.w === this.self.w && added.d !== this.self.d && !this.skipHistory.has(device)) await this.sendHistory(chat, device)
  }

  private async shareDevices (chat: string) {
    try {
      const group = await this.client.getGroup(chat)
      if (!group) return
      const members = (await group.info()).members.map(m => m.identityKey)
      const devices = members.map(d => this.directory.get(d)).filter(Boolean)
      const meta = this.chats.get(chat)
      const sp = meta ? this.spaceCopy(meta) : undefined
      await this.sendHidden(chat, { v: 1, type: 'bsv.devices', body: '', extra: { devices, name: meta?.name ?? null, persons: meta?.persons ?? [], ...(sp ? { sp } : {}) } }, false)
    } catch (error) { this.report(error) }
  }

  /** History parts of one chat, for one of my devices: newest first, a few at a time, as one transfer. */
  private async sendHistory (chat: string, device: string) {
    const meta = this.historyMeta(chat)
    if (!meta) return
    const all = await this.transcript.readAll(chat)
    const plan = planHistory([{ chat, count: all.length }])
    const tid = newNonce()
    for (let i = 0; i < plan.length; i += SEND_AT_ONCE) {
      await Promise.all(plan.slice(i, i + SEND_AT_ONCE).map((step, j) => {
        const z = toBase64(packPart({ v: 1, chat, meta, messages: all.slice(step.from, step.to).map(strip) }))
        return this.transport.sendApp(device, { kind: 'history2', chat, tid, part: i + j, of: plan.length, z }).catch(error => this.report(error))
      }))
    }
  }

  private historyMeta (chat: string): HistoryPart['meta'] | undefined {
    const meta = this.chats.get(chat)
    if (!meta) return undefined
    // Chosen names ride along (this profile's own, and those of the people in this chat): history only goes to my own devices.
    const names: Record<string, string> = {}
    for (const person of meta.persons.slice(0, 64)) { const n = this.names.get(person)?.name; if (n) names[person] = n }
    return { name: meta.name, persons: meta.persons, createdBy: meta.createdBy, createdAt: meta.createdAt, readAt: meta.readAt, muted: meta.muted, state: meta.state, ...(this.myName ? { myName: this.myName } : {}), ...(Object.keys(names).length ? { names } : {}), ...(this.spaceCopy(meta) ? { sp: this.spaceCopy(meta) } : {}) }
  }

  // ── Linking a device over a direct link (link.ts) ─────────────────────────

  /**
   * The host side of a link: answers a joining device of this profile. Each request gets one
   * reply; `close` puts the device back on the server route.
   */
  linkHost (expectedW?: string): { handle: (request: LinkRequest) => Promise<LinkReply>; close: () => void } {
    let joiner: string | null = null
    let plan: PlanStep[] = []
    const counts = new Map<string, number>()
    const linkChats: string[] = []
    const outbox: Wrapper[] = []
    let cached: { chat: string; all: ChatMessage[] } | null = null
    let closed = false
    const close = () => {
      if (!joiner || closed) return
      closed = true
      const device = joiner
      this.transport?.route(device, null)
      // Whatever was still queued for it goes through the server, so it doesn't miss a change.
      for (const wrapper of outbox.splice(0)) void this.transport.sendViaServer(device, wrapper).catch(error => this.report(error))
      for (const chat of linkChats) this.invitedAt.delete(`${chat}|${device}`)
    }
    const handle = async (request: LinkRequest): Promise<LinkReply> => {
      try {
        if (!this.self || this.snapshot.status !== 'ready') return { k: 'error', reason: 'Messages is not open on this device' }
        if (request.k === 'join') {
          if (joiner) return { k: 'error', reason: 'already linking' }
          if (request.w !== this.self.w || (expectedW && request.w !== expectedW) || !/^0[23][0-9a-f]{64}$/i.test(request.d)) return { k: 'error', reason: 'not this wallet' }
          if (this.directory.get(request.d) || this.removedDevices.has(request.d)) return { k: 'error', reason: 'device already known' }
          const desc = await signDescriptor(this.deps.wallet, request.d, request.label, request.at, request.pop, this.deps.originator)
          await this.directory.learn(desc)
          joiner = desc.d
          this.skipHistory.add(joiner)
          await setJson(this.kv, 'skip-history', [...this.skipHistory])
          this.transport.route(joiner, wrapper => { outbox.push(wrapper) })
          const chats: LinkChat[] = []
          const devices = new Map<string, DeviceDescriptor>()
          for (const d of this.directory.devicesOf(this.self.w)) if (!this.removedDevices.has(d.d)) devices.set(d.d, d)
          for (const group of await this.client.listGroups()) {
            const meta = this.chats.get(group.chatId)
            if (!meta || meta.state === 'left' || meta.state === 'declined') continue
            chats.push({ id: meta.id, name: meta.name, persons: meta.persons, createdBy: meta.createdBy, createdAt: meta.createdAt, readAt: meta.readAt, muted: meta.muted, ...(this.spaceCopy(meta) ? { sp: this.spaceCopy(meta) } : {}) })
            for (const m of (await group.info()).members) { const known = this.directory.get(m.identityKey); if (known && !this.removedDevices.has(known.d)) devices.set(known.d, known) }
            linkChats.push(meta.id)
            this.invitedAt.delete(`${meta.id}|${joiner}`)
            await this.invite(meta.id, joiner)
          }
          for (const c of chats) counts.set(c.id, this.transcript.totals(c.id).count)
          plan = planHistory(chats.map(c => ({ chat: c.id, count: counts.get(c.id)! })))
          return { k: 'joined', desc, host: this.self, devices: [...devices.values()], chats, parts: plan.length, removed: [...this.removedDevices] }
        }
        if (!joiner) return { k: 'error', reason: 'join first' }
        if (request.k === 'pump') {
          for (const wrapper of Array.isArray(request.out) ? request.out.slice(0, 2000) : []) await this.transport.inject(joiner, wrapper)
          // Wait a little for the exchange to answer (admitting runs detached).
          for (let waited = 0; !outbox.length && waited < 1500; waited += 100) await new Promise(resolve => setTimeout(resolve, 100))
          let waiting = 0
          for (const group of await this.client.listGroups()) {
            const meta = this.chats.get(group.chatId)
            if (!meta || meta.state === 'left' || meta.state === 'declined') continue
            if (!(await group.info()).members.some(m => m.identityKey === joiner)) waiting++
          }
          return { k: 'pump', out: outbox.splice(0, 2000), waiting }
        }
        if (request.k === 'hist') {
          const step = plan[request.part]
          if (!step) return { k: 'error', reason: 'no such part' }
          if (cached?.chat !== step.chat) cached = { chat: step.chat, all: await this.transcript.readAll(step.chat) }
          const all = cached.all
          // The newest part runs to now: messages that came during the link come along too.
          const to = step.to === counts.get(step.chat) ? all.length : step.to
          const meta = this.historyMeta(step.chat)!
          return { k: 'hist', part: request.part, z: toBase64(packPart({ v: 1, chat: step.chat, meta, messages: all.slice(step.from, to).map(strip) })) }
        }
        close()
        return { k: 'ended' }
      } catch (error) {
        this.report(error)
        return { k: 'error', reason: error instanceof Error ? error.message : String(error) }
      }
    }
    return { handle, close }
  }

  /** Takes a device joined over a link: its chats, what came during the link, its history. */
  private async takeJoin (join: PendingJoin) {
    for (const d of join.removed) this.removedDevices.add(d)
    if (join.removed.length) await setJson(this.kv, 'removed-devices', [...this.removedDevices])
    // What this device still owed the host when the link ended.
    for (const wrapper of join.unsent) await this.transport.sendViaServer(join.host.d, wrapper).catch(error => this.report(error))
    const joined = new Set(join.joined)
    for (const chat of join.chats) {
      if (!CHAT_ID.test(chat.id)) continue
      const existing = this.chats.get(chat.id)
      await this.saveChat(this.adoptSpace({
        id: chat.id, name: chat.name, persons: chat.persons, createdBy: chat.createdBy, createdAt: chat.createdAt, readAt: chat.readAt, muted: chat.muted,
        ...existing,
        state: joined.has(chat.id) ? 'active' : (existing?.state ?? 'waiting'),
        inviter: join.host.d,
      }, chat.sp))
    }
    for (const z of join.parts) {
      const part = unpackPart<ChatMessage>(z)
      if (part) await this.importPart(part)
    }
    for (const m of join.messages) await this.onMessage(m.chat, m.device, m.id, m.content)
    // Chats the link didn't finish: ask the host to add this device.
    for (const chat of join.chats) if (!joined.has(chat.id)) await this.transport.sendApp(join.host.d, { kind: 'join-me', chat: chat.id }).catch(error => this.report(error))
  }

  // ── History in a backup, and how long it's kept ───────────────────────────

  /** All of this profile's history on this device, as parts (for a settings backup). */
  async exportHistory (): Promise<Uint8Array[]> {
    const parts: Uint8Array[] = []
    for (const meta of this.chats.values()) {
      if (meta.state === 'request' || meta.state === 'declined') continue
      const all = await this.transcript.readAll(meta.id)
      for (const step of planHistory([{ chat: meta.id, count: all.length }])) {
        parts.push(packPart({ v: 1, chat: meta.id, meta: this.historyMeta(meta.id)!, messages: all.slice(step.from, step.to).map(strip) }))
      }
    }
    return parts
  }

  /** Merges history parts from a backup. Returns how many parts were usable. */
  async importHistory (parts: Uint8Array[]): Promise<number> {
    let used = 0
    for (const z of parts.slice(0, 100_000)) {
      const part = unpackPart<ChatMessage>(z)
      if (!part) continue
      await this.importPart(part)
      used++
    }
    return used
  }

  async setRetention (days: number | null) {
    const value = days && days > 0 ? Math.floor(days) : null
    await setJson(this.kv, 'retention-days', value)
    this.set({ retentionDays: value })
    await this.applyRetention()
  }

  private async applyRetention () {
    const days = this.snapshot.retentionDays
    if (!days || !this.transcript) return
    try {
      const removed = await this.transcript.prune(new Date(this.now() - days * 86_400_000).toISOString())
      if (removed) this.recompute()
    } catch (error) { this.report(error) }
  }

  // ── In a chat ─────────────────────────────────────────────────────────────

  /**
   * Sends a message. `body` may use the formatting in format.ts (with mentions as <@03…>): it's
   * sent as `markdown`, with its plain text as `body` for previews and older apps.
   * `opts` as a string: the id of a message to quote (the older reply). Returns the new message's id
   * (undefined when there was nothing to send).
   */
  async send (chat: string, body: string, opts?: string | SendOptions): Promise<string | undefined> {
    const source = body.trim().slice(0, 20_000)
    if (!source) return undefined
    const o: SendOptions = typeof opts === 'string' ? { replyTo: opts } : (opts ?? {})
    if (notSentYet(o.replyTo) || notSentYet(o.thread)) throw new Error(STILL_SENDING)
    const meta = this.chats.get(chat)
    if (meta?.x?.archived) throw new Error('This channel is archived')
    const mentions = mentionsOf(source)
    const formatted = mentions.length > 0 || hasFormatting(source)
    const text = formatted ? plain(source, who => this.displayNameFor(who)) : source
    const content: MessageContent = o.replyTo && !o.thread
      ? { v: 1, type: 'reply', body: text, replyTo: o.replyTo }
      : { v: 1, type: 'text', body: text }
    if (formatted) content.markdown = source
    if (mentions.length) content.mentions = mentions.map(identity => ({ identity, start: 0, length: 0 }))
    if (o.thread) content.extra = { thread: o.thread, ...(o.alsoChat ? { alsoChat: true } : {}) }
    if (o.ask) {
      const ask = cleanAsk(o.ask)
      if (!ask) throw new Error('That question card isn\'t valid')
      content.extra = { ...(content.extra ?? {}), ask }
    }
    return this.sendContent(chat, content)
  }

  /** Says how one of this profile's question cards was decided (only its sender may). */
  async answerAsk (chat: string, message: string, state: AskState, choice?: AskChoice): Promise<void> {
    if (notSentYet(message)) throw new Error(STILL_SENDING)
    const target = this.transcript.loadedOf(chat).find(m => m.id === message) ?? await this.transcript.find(chat, message)
    if (!target?.ask || !target.own) throw new Error('Only a question you asked can be answered here')
    if (target.ask.answered) return
    await this.sendHidden(chat, { v: 1, type: 'bsv.answered', body: '', extra: { message, state, ...(choice ? { choice } : {}) } })
    await this.markAskAnswered(chat, message, this.self.w, state, choice)
  }

  private async markAskAnswered (chat: string, message: string, by: string, state: AskState, choice?: AskChoice) {
    const at = new Date(this.now()).toISOString()
    const changed = await this.transcript.update(chat, message, m => (m.ask && m.person === by && !m.ask.answered ? { ...m, ask: { ...m.ask, answered: { state, ...(choice ? { choice } : {}), at } } } : m))
    if (changed) this.recompute()
  }

  /** Names for plain text (mentions in previews): what the chat calls them, else a short key. */
  private displayNameFor (who: string): string {
    if (who === this.self.w && this.myName) return this.myName
    return this.deps.nameOf?.(who) ?? this.names.get(who)?.name ?? who.slice(0, 8)
  }

  async sendPayment (chat: string, card: PaymentCard, body: string): Promise<void> {
    const extra: Record<string, unknown> = { sats: card.sats, txid: card.txid ?? null, to: card.to }
    if (card.verb) extra.verb = card.verb
    if (card.bound) extra.bound = card.bound
    if (card.for) extra.for = card.for
    if (card.memo) extra.memo = card.memo.slice(0, 500)
    await this.sendContent(chat, { v: 1, type: 'bsv.payment', body, extra })
    // Paying a request here: mark it paid on this side too.
    if (card.for) {
      const mine = [...this.transcript.loadedOf(chat)].reverse().find(m => m.payment?.for === card.for && m.own)
      if (mine) await this.markRequestPaid(chat, card.for, mine)
    }
  }

  /** Asks someone in the chat to pay (BRC-218 /request). `body`: the command line, for older apps. */
  async sendRequest (chat: string, request: { sats: number; to: string; memo?: string; fiat?: { currency: string; value: number } }, body: string): Promise<string | undefined> {
    if (!Number.isSafeInteger(request.sats) || request.sats <= 0) throw new Error('Ask for a whole number of satoshis')
    if (request.sats > MAX_SATS) throw new Error('Ask for at most 21,000,000 BSV')
    if (request.to === this.self.w) throw new Error('You can\'t ask yourself to pay')
    const extra: Record<string, unknown> = { sats: request.sats, to: request.to }
    if (request.memo) extra.memo = request.memo.slice(0, 500)
    if (fiatOf(request.fiat)) extra.fiat = fiatOf(request.fiat)
    const id = await this.sendContent(chat, { v: 1, type: 'bsv.request', body, extra })
    if (id) await this.noteRequest({ chat, id, sats: request.sats, to: request.to, at: new Date(this.now()).toISOString(), ...(request.memo ? { memo: request.memo } : {}) })
    return id
  }

  /** Withdraws one of this profile's payment requests (BRC-218 /cancel). */
  async cancelRequest (chat: string, message: string): Promise<void> {
    const target = this.transcript.loadedOf(chat).find(m => m.id === message) ?? await this.transcript.find(chat, message)
    if (!target?.request || !target.own) throw new Error('Only a payment request you sent can be cancelled')
    if (target.request.paid) throw new Error('This request has been paid')
    if (target.request.cancelled) return
    await this.sendHidden(chat, { v: 1, type: 'bsv.cancel', body: '', extra: { message } })
    await this.markRequestCancelled(chat, message, this.self.w)
  }

  /**
   * Checks a payment card someone sent this profile against the wallet, a few times (the payment
   * can arrive a little after its card). Verified: marked so, and a request it pays is settled.
   */
  /**
   * Transactions that already verified a card here (`claim/<txid>` holds that card's id): one
   * payment backs one card, for good. One key each, so nothing is ever dropped to make room.
   */
  private claiming = new Map<string, string>()
  /** txid → the card whose check of it started first and hasn't finished: a later card with it waits its turn */
  private checkingTxid = new Map<string, string>()
  private async claimOf (txid: string): Promise<string | undefined> {
    return this.claiming.get(txid) ?? await getJson<string>(this.kv, `claim/${txid}`)
  }

  private async verifyCard (chat: string, id: string, attempt = 0) {
    const card = (this.transcript.loadedOf(chat).find(m => m.id === id) ?? await this.transcript.find(chat, id))
    const p = card?.payment
    if (!card || !p || p.verified || p.to !== this.self.w || !p.txid || !this.deps.verifyPayment) return
    // A txid travels in every card (anyone in a channel sees it): one that already backed another
    // card never backs this one, so a copied txid can't make a made-up payment look real.
    const txid = p.txid.toLowerCase()
    const claimedBy = await this.claimOf(txid)
    if (claimedBy && claimedBy !== id) return
    // Paying one of my requests: only a payment that reached the wallet after the request was made.
    // An older payment from the same person (for something else, with no card) can't settle it.
    let after: string | undefined
    if (p.for) {
      const asked = this.transcript.loadedOf(chat).find(m => m.id === p.for) ?? await this.transcript.find(chat, p.for)
      if (asked?.request && asked.own) after = asked.at
    }
    // Two cards with one txid checked at once (cards are checked in the order they arrive): the one
    // whose check started first decides, so every device settles the same request with it.
    if (!this.checkingTxid.has(txid)) this.checkingTxid.set(txid, id)
    let ok = false
    try { ok = await this.deps.verifyPayment({ txid: p.txid, sats: p.sats, from: card.person, ...(after ? { after } : {}) }) } catch { ok = false }
    const turn = this.checkingTxid.get(txid)
    if (turn === id) this.checkingTxid.delete(txid)
    if (ok) {
      if (turn !== undefined && turn !== id) return
      // Claimed in memory before anything else is awaited, so two cards with one txid can't both pass.
      // (The stored claim was checked above; any later one goes through this same line first.)
      if ((this.claiming.get(txid) ?? id) !== id) return
      this.claiming.set(txid, id)
      await setJson(this.kv, `claim/${txid}`, id)
      const done = await this.transcript.update(chat, id, m => (m.payment ? { ...m, payment: { ...m.payment, verified: true } } : m))
      if (done) this.recompute()
      const updated = this.transcript.loadedOf(chat).find(m => m.id === id) ?? await this.transcript.find(chat, id)
      if (updated?.payment?.for) await this.markRequestPaid(chat, updated.payment.for, updated)
      return
    }
    const waits = [5_000, 30_000, 120_000, 600_000]
    if (attempt < waits.length && !this.closed) setTimeout(() => { void this.verifyCard(chat, id, attempt + 1).catch(error => this.report(error)) }, waits[attempt])
  }

  /** Checks again every payment card to this profile not verified yet (an app calls it when a payment arrives). */
  async verifyPayments (): Promise<void> {
    for (const meta of this.chats.values()) {
      for (const m of this.transcript.loadedOf(meta.id)) if (m.payment && !m.own && !m.payment.verified && m.payment.to === this.self.w) await this.verifyCard(meta.id, m.id, 99)
    }
  }

  private async markRequestCancelled (chat: string, message: string, by: string) {
    const changed = await this.transcript.update(chat, message, m => (m.request && m.person === by && !m.request.paid && !m.request.cancelled ? { ...m, request: { ...m.request, cancelled: new Date(this.now()).toISOString() } } : m))
    if (changed && this.openRequestIndex.has(message)) await this.noteRequest(null, message)
    if (changed) this.recompute()
  }

  /** A payment that says it pays a request: marked paid only if it's from the person asked, to the person asking, for at least the amount. */
  private async markRequestPaid (chat: string, requestId: string, payment: ChatMessage) {
    const changed = await this.transcript.update(chat, requestId, m => {
      const r = m.request
      if (!r || r.paid || r.cancelled || !payment.payment?.verified) return m
      if (payment.person !== r.to || payment.payment.to !== m.person || payment.payment.sats < r.sats) return m
      return { ...m, request: { ...r, paid: { message: payment.id, at: payment.at } } }
    })
    if (changed && this.openRequestIndex.has(requestId)) await this.noteRequest(null, requestId)
    if (changed) this.recompute()
  }

  /** Adds this reaction, or takes it away if this profile already reacted with it. */
  async react (chat: string, messageId: string, emoji: string): Promise<void> {
    if (notSentYet(messageId)) throw new Error(STILL_SENDING)
    const group = await this.client.getGroup(chat)
    if (!group) throw new Error('This chat is still being set up')
    const target = this.transcript.loadedOf(chat).find(m => m.id === messageId) ?? await this.transcript.find(chat, messageId)
    const mine = !!target?.reactions?.[emoji]?.includes(this.self.w)
    // Shown at once (a tap should feel instant), taken back if it can't be sent.
    await this.applyReaction(chat, messageId, emoji, this.self.w, mine)
    try {
      await group.sendReaction({ reference: messageId, content: emoji, action: mine ? 'removed' : 'added' })
    } catch (error) {
      // Encrypted and in the group already: kept, and delivered later.
      if (error instanceof BroadcastError) { this.queueDelivery(error); return }
      await this.applyReaction(chat, messageId, emoji, this.self.w, !mine)
      throw error
    }
  }

  private async sendContent (chat: string, content: MessageContent): Promise<string> {
    const group = await this.client.getGroup(chat)
    if (!group) throw new Error('This chat is still being set up')
    // Shown at once, as a reaction is: the fan-out to every member device takes a round trip or more.
    const shown: ChatMessage = { ...this.toMessage(chat, this.self.d, `${SENDING}${newNonce()}`, content), sending: true }
    const unshow = () => this.setSending(chat, (this.sending.get(chat) ?? []).filter(m => m !== shown))
    this.setSending(chat, [...(this.sending.get(chat) ?? []), shown])
    let id: string
    let failed = false
    try {
      id = await group.sendContent(content)
    } catch (error) {
      // The group moved on anyway: record it, mark it, and try the delivery again.
      if (error instanceof BroadcastError && (error as any).messageId) {
        id = (error as any).messageId
        failed = true
        this.queueDelivery(error, () => { void this.transcript.update(chat, id, m => ({ ...m, failed: false })).then(changed => { if (changed) this.recompute() }).catch(e => this.report(e)) }, 0)
        void this.retryDeliveries()
      } else { unshow(); throw error }
    }
    // Stored at the time it was shown, so it keeps its place.
    try { await this.putMessage({ ...this.toMessage(chat, this.self.d, id, content, failed), at: shown.at }) } finally { unshow() }
    const meta = this.chats.get(chat)
    if (meta) {
      const readAt = new Date(this.now()).toISOString()
      await this.patchChat(meta.id, m => ({ ...m, readAt }))
      await this.transcript.markRead(chat, readAt)
    }
    return id
  }

  private toMessage (chat: string, device: string, id: string, content: MessageContent, failed = false): ChatMessage {
    const person = this.directory.get(device)?.w ?? device
    const extra = (content.extra ?? {}) as Record<string, unknown>
    const ID = (v: unknown) => (typeof v === 'string' && v.length > 0 && v.length <= 200 ? v : undefined)
    const memoOf = (v: unknown) => (typeof v === 'string' ? v.replace(/[\u0000-\u0008\u000b-\u001f\u007f]/g, '').replace(HIDDEN_CHARS, '').slice(0, 500) || undefined : undefined)
    // A card is only what its sender says: a whole number of satoshis to a person, a txid if any.
    const payment: PaymentCard | undefined = content.type === 'bsv.payment' && Number.isSafeInteger(extra.sats) && (extra.sats as number) >= 0 && (extra.sats as number) <= MAX_SATS && isPerson(extra.to)
      ? {
          sats: extra.sats as number, txid: typeof extra.txid === 'string' && /^[0-9a-f]{64}$/i.test(extra.txid) ? extra.txid : undefined, to: extra.to as string,
          ...(extra.verb === 'pay' || extra.verb === 'tip' ? { verb: extra.verb } : {}),
          ...(ID(extra.bound) ? { bound: ID(extra.bound) } : {}), ...(ID(extra.for) ? { for: ID(extra.for) } : {}),
          ...(memoOf(extra.memo) ? { memo: memoOf(extra.memo) } : {}),
        }
      : undefined
    // The figure typed in a currency is only its sender's word: kept on this profile's own requests.
    // On anyone else's, "$5" could sit over a request for 5,000,000 sats; their card shows the satoshis.
    const fiat = person === this.self.w ? fiatOf(extra.fiat) : undefined
    const request: PaymentRequest | undefined = content.type === 'bsv.request' && typeof extra.sats === 'number' && Number.isSafeInteger(extra.sats) && extra.sats > 0 && extra.sats <= MAX_SATS && isPerson(extra.to)
      ? { sats: extra.sats, to: extra.to as string, ...(memoOf(extra.memo) ? { memo: memoOf(extra.memo) } : {}), ...(fiat ? { fiat } : {}) }
      : undefined
    const thread = isRef(extra.thread) && extra.thread !== id ? extra.thread : undefined
    const ask = content.type === 'text' ? cleanAsk(extra.ask) : undefined
    const markdown = typeof content.markdown === 'string' ? content.markdown.slice(0, 20_000) : undefined
    // Mentions are trusted from the formatted text itself (what's shown), not a separate list.
    const mentions = markdown ? mentionsOf(markdown).slice(0, 50) : []
    if (payment && person === this.self.w) payment.verified = true
    // Someone else's card reads as what it is, never as their own text: a 1-sat card whose text says
    // "Paid you 5,000,000 sats" must not preview or notify as that.
    const satsText = (n: number) => `${n.toLocaleString('en-US')} ${n === 1 ? 'sat' : 'sats'}`
    const cardText = person === this.self.w ? undefined
      : payment ? commandLine(payment.verb ?? 'pay', [`@${this.displayNameFor(payment.to)}`, satsText(payment.sats), payment.memo])
      : request ? commandLine('request', [`@${this.displayNameFor(request.to)}`, satsText(request.sats), request.memo])
      : undefined
    return {
      id, chat, device, person, at: new Date(this.now()).toISOString(), own: person === this.self.w,
      kind: payment ? 'payment' : request ? 'request' : content.type === 'text' || content.type === 'reply' || content.type === 'markdown' ? 'text' : 'other',
      // Worked out from the formatted text, never taken from the sender: previews, notifications,
      // Copy text and screen readers must say what the message shows.
      body: cardText ?? (markdown ? plain(markdown, who => this.displayNameFor(who)).slice(0, 10_000) : textOf(content)),
      // A quoted message is named by its id; anything else (a megabyte of text) isn't kept.
      ...(isRef(content.replyTo) ? { replyTo: content.replyTo } : {}), ...(payment ? { payment } : {}), ...(request ? { request } : {}), ...(ask ? { ask } : {}), ...(failed ? { failed } : {}),
      ...(thread ? { thread, ...(extra.alsoChat === true ? { alsoChat: true } : {}) } : {}),
      ...(markdown ? { markdown } : {}), ...(mentions.length ? { mentions } : {}),
    }
  }

  private async applyReaction (chat: string, messageId: string, emoji: string, person: string, removed = false) {
    // From the wire either may be anything: a list ['__proto__'] reads as "__proto__" once it's a key.
    if (typeof emoji !== 'string' || !emoji || emoji.length > 16 || BAD_EMOJI.has(emoji) || notEmoji(emoji) || !isRef(messageId)) return
    const changed = await this.transcript.update(chat, messageId, target => {
      const reactions: Record<string, string[]> = { ...(target.reactions ?? {}) }
      const people = new Set(Object.prototype.hasOwnProperty.call(reactions, emoji) ? reactions[emoji] : [])
      // At most 50 different reactions on a message (as cleanReactions keeps): any more only add pills.
      if (!removed && !people.size && Object.keys(reactions).length >= 50) return target
      if (removed) people.delete(person); else people.add(person)
      if (people.size) reactions[emoji] = [...people]; else delete reactions[emoji]
      // Empty, not absent: an older copy merged in later mustn't bring a removed reaction back.
      return { ...target, reactions }
    }, this.chats.get(chat)?.readAt)
    if (changed) this.recompute()
  }

  private async onMessage (chat: string, device: string, messageId: string, content: MessageContent) {
    const meta = this.chats.get(chat)
    const from = this.directory.get(device)
    const extra = (content.extra ?? {}) as Record<string, unknown>
    if (content.type === 'bsv.devices') {
      // Only the group's own members: their certificates, and the people they belong to. Otherwise
      // one member's list is taken by everyone (made-up members, knocks let in without approval,
      // requests joined without asking) and any number of certificates is stored for good.
      let members = new Set<string>()
      try { members = new Set(((await (await this.client.getGroup(chat))?.info())?.members ?? []).map(m => m.identityKey)) } catch { /* not set up yet */ }
      const mineBefore = this.directory.devicesOf(this.self.w).length
      for (const d of Array.isArray(extra.devices) ? extra.devices.slice(0, 200) : []) if (members.has((d as DeviceDescriptor)?.d)) await this.directory.learn(d)
      const owners = new Set([...members].map(d => this.directory.get(d)?.w).filter((w): w is string => !!w))
      const persons = Array.isArray(extra.persons) ? extra.persons.filter((p): p is string => typeof p === 'string' && owners.has(p)) : []
      const name = typeof extra.name === 'string' ? cleanName(extra.name) || undefined : undefined
      // Read again after the awaits above: other messages may have changed this chat meanwhile.
      const base: ChatMeta = this.chats.get(chat) ?? { id: chat, persons: [this.self.w], createdBy: from?.w ?? this.self.w, state: 'active', createdAt: new Date(this.now()).toISOString() }
      // Back in a chat it had left, put there by my own other device (I joined again there): active here too.
      const back = base.state === 'left' && from?.w === this.self.w
      let next: ChatMeta = { ...base, state: base.state === 'joining' || base.state === 'waiting' || back ? 'active' : base.state, ...(back ? { removed: undefined } : {}), name: base.name ?? name, persons: [...new Set([...base.persons, ...persons, ...(from ? [from.w] : [])])] }
      if (from && extra.sp && typeof extra.sp === 'object') next = this.applySpaceCopy(next, extra.sp as SpaceCopy, from.w)
      await this.saveChat(next)
      // My own devices changed: every chat may need them. Otherwise only this chat can (new here, or a
      // member added), with its members already read: 4 store reads instead of 404 with 100 chats.
      if (this.directory.devicesOf(this.self.w).length !== mineBefore) void this.syncSiblings()
      else void this.syncGroup(chat, [...members]).catch(error => this.report(error))
      if (next.state === 'active') void this.announceName(chat).catch(error => this.report(error))
      if (next.x?.kind === 'workspace' && next.state === 'active' && !next.defaultsJoined) void this.joinDefaults(chat).catch(error => this.report(error))
      return
    }
    if (content.type === 'bsv.state' && meta && from) {
      const state = cleanState(extra.state)
      // A chat's first state (until then nothing is checked against it) only from someone this device already trusts for it.
      const kept = state && (meta.x || this.mayIntroduce(meta, state, from.w)) ? applyState(meta.x, state, from.w) : undefined
      if (kept) await this.patchChat(chat, m => { const k = applyState(m.x, state!, from.w); return k ? { ...m, x: k, name: k.name } : undefined })
      // A channel's name or topic changed: its listing in the workspace follows (from its admin).
      // Also when another admin of the channel changed it: whoever may list it (its creator, a workspace admin) does.
      if (kept && kept.kind === 'channel' && kept.ws && !kept.private) {
        const listed = this.chats.get(kept.ws)?.dir?.[chat]
        // A change by this profile was listed by the device that made it.
        if (kept.by !== this.self.w && listed && (kept.name !== listed.name || (kept.topic ?? '') !== (listed.topic ?? '') || !!kept.archived !== !!listed.archived)) await this.listChannel(chat).catch(error => this.report(error))
      }
      return
    }
    if (content.type === 'bsv.dir' && meta?.x?.kind === 'workspace' && from) {
      const entry = cleanDirEntry(extra.entry)
      if (entry) await this.patchChat(chat, m => { const dir = m.x?.kind === 'workspace' ? applyDirEntry(m.dir, entry, from.w, m.x.admins) : undefined; return dir ? { ...m, dir } : undefined })
      return
    }
    if (content.type === 'bsv.link' && meta?.x?.kind === 'workspace' && from) {
      const link = cleanLink(extra.link)
      if (link) await this.patchChat(chat, m => { const links = m.x ? applyLink(m.links, link, from.w, m.x.admins) : undefined; return links ? { ...m, links } : undefined })
      return
    }
    if (content.type === 'bsv.join' && meta?.x?.kind === 'workspace' && from && typeof extra.channel === 'string' && CHAT_ID.test(extra.channel)) {
      await this.onJoinAsked(chat, extra.channel, device, from.w, isPerson(extra.via) ? extra.via as string : undefined)
      return
    }
    if (content.type === 'bsv.answered' && meta && from && isRef(extra.message) && typeof extra.state === 'string' && ASK_STATES.has(extra.state)) {
      const choice = typeof extra.choice === 'string' && ASK_CHOICES.has(extra.choice) ? extra.choice as AskChoice : undefined
      await this.markAskAnswered(chat, extra.message, from.w, extra.state as AskState, choice)
      return
    }
    if (content.type === 'bsv.cancel' && meta && from && typeof extra.message === 'string') {
      await this.markRequestCancelled(chat, extra.message, from.w)
      return
    }
    if (content.type === 'bsv.profile' && from) {
      // A person's own name for themselves, only from their own devices.
      if (typeof extra.name === 'string') await this.learnName(from.w, extra.name)
      return
    }
    if (content.type === 'bsv.pin' && meta && from && isRef(extra.message)) {
      const at = new Date(this.now()).toISOString()
      // A message that is stored and removed can't be pinned (a pin that came after its removal).
      if (extra.on === true && (await this.transcript.find(chat, extra.message))?.deleted) return
      await this.patchChat(chat, m => { const pins = applyPin(m.pins, extra.message as string, extra.on === true, from.w, at); return pins ? { ...m, pins } : undefined })
      return
    }
    if ((content.type === 'bsv.edit' || content.type === 'bsv.delete') && meta && from && isRef(extra.message)) {
      await this.applyChange(chat, extra.message, from.w, content.type === 'bsv.delete' ? { deleted: true } : { body: typeof extra.text === 'string' ? extra.text.slice(0, 10_000) : '', markdown: typeof extra.markdown === 'string' ? extra.markdown.slice(0, 20_000) : undefined })
      return
    }
    if (content.type === 'bsv.kick' && meta && from && isPerson(extra.person)) {
      // A channel's admins, or its workspace's (a workspace removal reaches its channels too).
      const wsAdmins = meta.x?.kind === 'channel' && meta.x.ws ? this.chats.get(meta.x.ws)?.x?.admins ?? [] : []
      if (!(meta.x?.admins.includes(from.w) || wsAdmins.includes(from.w)) || extra.person === from.w) return
      for (const id of [chat, ...this.channelIdsOf(meta)]) await this.applyKick(id, extra.person as string)
      return
    }
    if (content.type === 'bsv.left' && from) {
      // The leaving that came before a knock they already got back in with (`onKnock`).
      const knocked = this.leftBeforeKnock.get(`${chat}|${from.w}`)
      if (knocked !== undefined) {
        this.leftBeforeKnock.delete(`${chat}|${from.w}`)
        if (this.now() - knocked < 5 * 60_000) return
      }
      if (meta) await this.patchChat(meta.id, m => ({ ...m, persons: m.persons.filter(p => p !== from.w), ...(m.asked ? { asked: m.asked.filter(p => p !== from.w) } : {}) }))
      this.departed.add(`${chat}|${from.w}`)
      await this.removePersonDevices(chat, from.w)
      return
    }
    if (content.type === 'reaction' && content.reaction && from) {
      await this.applyReaction(chat, content.reaction.reference, content.reaction.content, from.w, content.reaction.action === 'removed')
      return
    }
    if (content.type === 'readReceipt') return
    // Archived: nothing new (the sender's app stops it; this stops a modified one). Its admins still may.
    if (meta?.x?.archived && !(from && meta.x.admins.includes(from.w))) return
    if (meta && (meta.state === 'joining' || meta.state === 'waiting')) await this.patchChat(chat, m => (m.state === 'joining' || m.state === 'waiting' ? { ...m, state: 'active' } : undefined))
    // Hidden types end above. One that gets here is from a newer version, or arrived before what it
    // applies to (a directory entry before the workspace's state): nothing to show, count or notify.
    if (content.type.startsWith('bsv.') && !SHOWN_TYPES.has(content.type)) return
    if (!SHOWN_TYPES.has(content.type) && !textOf(content).trim() && typeof content.markdown !== 'string') return
    // A workspace has no conversation of its own (neither app shows one): a message there could only
    // notify, with text nobody can read in the app (and an empty one reads as someone asking to join).
    if (meta?.x?.kind === 'workspace') return
    const message = this.toMessage(chat, device, messageId, content)
    await this.putMessage(message)
    if (message.payment && !message.own) void this.verifyCard(chat, message.id).catch(error => this.report(error))
    else if (message.payment?.for) await this.markRequestPaid(chat, message.payment.for, message)
    if (message.own) return
    try { this.deps.onMessage?.(message) } catch (error) { this.report(error) }
    const current = this.chats.get(chat)
    const mention = (message.mentions ?? []).includes(this.self.w)
    const title = current?.x?.kind === 'channel' ? `#${current.x.name}` : current?.name
    if (message.thread && !message.alsoChat) {
      // A thread reply: only threads this profile follows (or a mention) notify.
      const followed = this.threads.get(chat)?.[message.thread]?.followed
      if (mention || (followed && !current?.muted)) this.deps.onNotify?.({ chat, person: message.person, body: message.body, title, thread: message.thread, mention })
      return
    }
    if (mention || !current?.muted) this.deps.onNotify?.({ chat, person: message.person, body: message.body, title, ...(message.thread ? { thread: message.thread } : {}), mention })
  }

  private async onMembership (chat: string, added: string[], removed: string[]) {
    // I was removed (my device unlinked, or I left on another device): this chat is over here.
    if (removed.includes(this.self.d)) {
      const meta = this.chats.get(chat)
      if (meta) await this.patchChat(meta.id, m => ({ ...m, state: 'left' }))
      try { await (await this.client.getGroup(chat))?.delete() } catch { /* already gone */ }
      return
    }
    const meta = this.chats.get(chat)
    if (!meta) {
      // Joined from a Welcome before any description arrived: a placeholder until `bsv.devices`.
      await this.saveChat({ id: chat, persons: [this.self.w], createdBy: this.self.w, state: 'active', createdAt: new Date(this.now()).toISOString() })
    } else if (meta.state === 'joining' || meta.state === 'waiting' || meta.state === 'left') {
      // Left before, and its group is here again (my other device put this one back in): back in it.
      await this.patchChat(meta.id, m => ({ ...m, state: 'active', removed: undefined }))
    }
    // Someone new: the people a newcomer trusts for the state (mayIntroduce) send it again; members ignore it (not newer).
    const x = this.chats.get(chat)?.x
    const wsAdmins = x?.kind === 'channel' && x.ws ? this.chats.get(x.ws)?.x?.admins ?? [] : []
    if (added.some(d => this.directory.get(d)?.w !== this.self.w) && x && (meta?.createdBy === this.self.w || wsAdmins.includes(this.self.w))) {
      try { await (await this.client.getGroup(chat))?.sendContent({ v: 1, type: 'bsv.state', body: '', extra: { state: x } }) } catch (error) { this.report(error) }
    }
    if (added.length || removed.length) this.recompute()
  }

  async markRead (chat: string) {
    const meta = this.chats.get(chat)
    if (!meta) return
    const readAt = new Date(this.now()).toISOString()
    await this.patchChat(meta.id, m => ({ ...m, readAt }))
    await this.transcript.markRead(chat, readAt)
    this.recompute()
  }

  async setMuted (chat: string, muted: boolean) {
    const meta = this.chats.get(chat)
    if (meta) await this.patchChat(meta.id, m => ({ ...m, muted }))
  }

  async rename (chat: string, name: string) {
    const meta = this.chats.get(chat)
    if (!meta) return
    await this.patchChat(meta.id, m => ({ ...m, name: name.trim().slice(0, 80) || undefined }))
    await this.shareDevices(chat)
  }

  /** Ask more people into a chat (a group). */
  async addPeople (chat: string, persons: string[]) {
    const meta = this.chats.get(chat)
    if (!meta) return
    const wanted = [...new Set(persons.map(p => (typeof p === 'string' ? p.toLowerCase() : '')).filter(isPerson))]
    const fresh = wanted.filter(p => !meta.persons.some(q => q.toLowerCase() === p))
    // Asked before and still not in (they declined, which the asker isn't told, or the ask was lost): asked again.
    const known = wanted.filter(p => !fresh.includes(p) && p !== this.self.w)
    const again = known.length ? (await this.memberDetails(chat).catch(() => [])).filter(d => known.includes(d.person) && !d.joined).map(d => d.person) : []
    if (!fresh.length) {
      if (!again.length) return
      const space: RequestSpace | undefined = meta.x ? { kind: meta.x.kind, ...(meta.x.kind === 'channel' && meta.x.ws ? { ws: meta.x.ws, ...(meta.x.private ? { private: true } : {}) } : {}) } : undefined
      await this.postRequests(chat, again, { kind: 'request' as const, chat, name: meta.name, persons: meta.persons, ...(space ? { space } : {}), ...(this.myName ? { who: this.myName } : {}) })
      return
    }
    const updated = { ...meta, persons: [...meta.persons, ...fresh], inviter: this.self.d, asked: [...new Set([...(meta.asked ?? []), ...fresh])], ...(meta.kicked ? { kicked: meta.kicked.filter(p => !fresh.includes(p)) } : {}) }
    await this.saveChat(updated)
    const space: RequestSpace | undefined = meta.x ? { kind: meta.x.kind, ...(meta.x.kind === 'channel' && meta.x.ws ? { ws: meta.x.ws, ...(meta.x.private ? { private: true } : {}) } : {}) } : undefined
    const item = { kind: 'request' as const, chat, name: updated.name, persons: updated.persons, ...(space ? { space } : {}), ...(this.myName ? { who: this.myName } : {}) }
    await this.postRequests(chat, [...fresh, ...again], item)
  }

  /** Posts a chat request to each person; whoever it couldn't reach is kept in `unsent` and asked again later. */
  private async postRequests (chat: string, persons: string[], item: LobbyItem) {
    const failed: string[] = []
    await Promise.all(persons.map(person => this.lobby.post(person, item).catch(error => { failed.push(person); this.report(error) })))
    if (failed.length) await this.patchChat(chat, m => ({ ...m, unsent: [...new Set([...(m.unsent ?? []), ...failed])] }))
  }

  /**
   * Asks again where the first ask may have been lost: a join stuck in "joining" asks its inviter
   * again (who adds this device afresh if its Welcome was lost), and unsent requests are posted
   * again. At most every 10 minutes per chat, and never in the first 10 minutes after starting.
   */
  private async askAgain () {
    const now = this.now()
    for (const meta of [...this.chats.values()]) {
      let last = this.askedAgainAt.get(meta.id)
      if (last === undefined) {
        // First look since the app started: a join already stuck for a while is asked for now, not in 10 minutes.
        const stuck = meta.state === 'joining' && Date.parse(meta.createdAt) < now - 2 * 60_000
        last = stuck ? now - 10 * 60_000 : now
        this.askedAgainAt.set(meta.id, last)
        if (!stuck) continue
      }
      if (now - last < 10 * 60_000) continue
      if (meta.state === 'joining' && meta.inviter) {
        this.askedAgainAt.set(meta.id, now)
        this.answeredFor.delete(meta.id)
        await this.transport.sendApp(meta.inviter, { kind: 'join-me', chat: meta.id, again: true }).catch(error => this.report(error))
      }
      // In by now: the link's secret isn't kept any longer than needed.
      if (meta.state !== 'joining' && meta.knock) await this.patchChat(meta.id, m => { const { knock: _knock, ...rest } = m; return rest })
      // Knocked at a link and not in yet (the maker's devices were offline, or the invitation was
      // lost): knocked again. Someone already let in is simply invited again.
      if (meta.state === 'joining' && meta.knock && meta.knockedTo) {
        this.askedAgainAt.set(meta.id, now)
        this.answeredFor.delete(meta.id)
        await this.lobby.post(meta.knockedTo, { kind: 'knock', chat: meta.id, t: meta.knock, ...(this.myName ? { who: this.myName } : {}) }).catch(error => this.report(error))
      }
      // An open channel asked for through its workspace that nobody has answered yet (whoever could
      // was offline): asked again.
      const space = meta.state === 'joining' && !meta.inviter && meta.space?.kind === 'channel' && meta.space.ws ? this.chats.get(meta.space.ws) : undefined
      if (space?.state === 'active' && space.dir?.[meta.id] && !space.dir[meta.id].archived) {
        this.askedAgainAt.set(meta.id, now)
        this.answeredFor.delete(meta.id)
        await this.askToJoin(space, meta.id).catch(error => this.report(error))
      }
      if (meta.unsent?.length && meta.state !== 'left' && meta.state !== 'declined') {
        this.askedAgainAt.set(meta.id, now)
        const space: RequestSpace | undefined = meta.x ? { kind: meta.x.kind, ...(meta.x.kind === 'channel' && meta.x.ws ? { ws: meta.x.ws, ...(meta.x.private ? { private: true } : {}) } : {}) } : undefined
        const item = { kind: 'request' as const, chat: meta.id, name: meta.name, persons: meta.persons, ...(space ? { space } : {}), ...(this.myName ? { who: this.myName } : {}) }
        const still: string[] = []
        for (const person of meta.unsent) await this.lobby.post(person, item).catch(() => { still.push(person) })
        await this.patchChat(meta.id, m => ({ ...m, unsent: still.length ? still : undefined }))
      }
    }
  }

  /** Leave on every device of this profile. Leaving a workspace leaves its channels too. */
  async leave (chat: string) {
    const meta = this.chats.get(chat)
    if (!meta) return
    // The only admin of a workspace or channel others are still in: someone who's in it becomes one first
    // (the apps ask the person to choose; this is for when they didn't), so it never has no admin.
    if (meta.x && meta.state === 'active' && meta.x.admins.length === 1 && meta.x.admins[0] === this.self.w) {
      const others = meta.persons.filter(p => p !== this.self.w)
      if (others.length) {
        const joined = (await this.memberDetails(chat).catch(() => [])).filter(d => d.joined && d.person !== this.self.w).map(d => d.person)
        const next = others.find(p => joined.includes(p)) ?? others[0]
        await this.updateSpace(chat, { admins: [next] }).catch(error => this.report(error))
      }
    }
    // Joining again later is a new attempt (acceptInvite would otherwise turn its invitation down).
    this.answeredFor.delete(chat)
    if (meta.x?.kind === 'workspace') {
      for (const c of [...this.chats.values()]) if (c.x?.kind === 'channel' && c.x.ws === chat && c.state !== 'left' && c.state !== 'declined') await this.leave(c.id)
    }
    try {
      const group = await this.client.getGroup(chat)
      if (group) {
        await group.sendContent({ v: 1, type: 'bsv.left', body: '' }).catch(() => undefined)
        await group.delete()
      }
    } catch (error) { this.report(error) }
    await this.patchChat(chat, m => ({ ...m, state: 'left' }))
    await this.lobby.post(this.self.w, { kind: 'left', chat }).catch(error => this.report(error))
  }

  /**
   * Whether this profile can delete a workspace: it's an admin and nobody else is in it or invited
   * to it. One with other people in it can only be left (an encrypted group can't be taken from its
   * members).
   */
  canDeleteWorkspace (chat: string): boolean {
    const meta = this.chats.get(chat)
    const alone = (c: ChatMeta) => c.persons.every(p => p === this.self.w)
    // Its channels too: one can have people who aren't in the workspace (invited to the channel, or a group DM made one of its channels).
    const channels = [...this.chats.values()].filter(c => c.x?.kind === 'channel' && c.x.ws === chat && c.state !== 'left' && c.state !== 'declined')
    return meta?.x?.kind === 'workspace' && meta.state === 'active' && meta.x.admins.includes(this.self.w) && alone(meta) && channels.every(alone)
  }

  /**
   * Deletes a workspace nobody else is in: leaves it and its channels on all this profile's devices
   * and wipes their messages, threads and links there.
   */
  async deleteWorkspace (chat: string): Promise<void> {
    if (!this.canDeleteWorkspace(chat)) throw new Error('Only a workspace with nobody else in it can be deleted')
    await this.leave(chat)
    await this.wipeWorkspace(chat)
    await this.lobby.post(this.self.w, { kind: 'forget', chat }).catch(error => this.report(error))
  }

  /** What this device keeps of a workspace it has left, and of its channels, goes (the left chats stay, empty, so nothing brings them back). */
  private async wipeWorkspace (ws: string) {
    const ids = [ws, ...[...this.chats.values()].filter(c => c.x?.kind === 'channel' && c.x.ws === ws).map(c => c.id)]
    for (const id of ids) {
      const meta = this.chats.get(id)
      if (meta && meta.state !== 'left') {
        try { await (await this.client.getGroup(id))?.delete() } catch { /* already gone */ }
      }
      await this.transcript.drop(id)
      for (const key of await this.kv.keys(`thr/${id}`)) await this.kv.delete(key)
      await this.kv.delete(`pend/${id}`)
      this.threads.delete(id)
      await this.patchChat(id, m => ({ ...m, state: 'left', dir: undefined, links: undefined, knocks: undefined, pins: undefined, unsent: undefined }))
    }
    this.recompute()
  }

  /** Unlink one of this profile's other devices: it leaves every chat and stops. */
  async removeDevice (device: string) {
    if (device === this.self.d) return
    this.removedDevices.add(device)
    await setJson(this.kv, 'removed-devices', [...this.removedDevices])
    await this.lobby.post(this.self.w, { kind: 'removed', device }).catch(error => this.report(error))
    await this.syncSiblings()
    this.recompute()
  }

  // ── Workspaces and channels (spaces.ts) ───────────────────────────────────

  /** A new MLS group with only this device in it (my other devices are added by syncSiblings). */
  private async createSoloGroup (chat: string) {
    const own = await this.client.keyPackages.create()
    await this.client.createGroup({ chatId: chat, members: [], privateKeyPackage: own.privateKeyPackage })
  }

  private newState (kind: 'workspace' | 'channel', name: string, extra: Partial<SpaceState> = {}): SpaceState {
    return { kind, name, admins: [this.self.w], rev: 1, by: this.self.w, at: new Date(this.now()).toISOString(), ...extra }
  }

  /** Starts a workspace, with a #general channel. Returns its id. */
  async createWorkspace (name: string): Promise<string> {
    const clean = workspaceName(name)
    if (!clean) throw new Error('Give the workspace a name')
    const id = newChatId(this.deps.random)
    const now = new Date(this.now()).toISOString()
    await this.createSoloGroup(id)
    await this.saveChat({ id, name: clean, persons: [this.self.w], createdBy: this.self.w, state: 'active', createdAt: now, readAt: now, x: this.newState('workspace', clean), dir: {}, links: [] })
    const general = await this.createChannel(id, 'general', { topic: undefined })
    // #general is where everyone starts: new members join it by themselves.
    const ws = this.chats.get(id)!
    await this.saveChat({ ...ws, x: { ...ws.x!, defaults: [general] }, defaultsJoined: true })
    void this.syncSiblings()
    return id
  }

  /** On joining a workspace: join its default open channels (once). */
  private async joinDefaults (ws: string) {
    const space = this.chats.get(ws)
    if (!space || space.x?.kind !== 'workspace' || space.defaultsJoined) return
    await this.patchChat(space.id, m => ({ ...m, defaultsJoined: true }))
    // A workspace that names no default channels (made before they existed, or with none picked)
    // starts newcomers in #general, as every workspace begins with it.
    const named = (space.x.defaults ?? []).filter(id => space.dir?.[id])
    const general = Object.values(space.dir ?? {}).find(e => e.name === 'general' && !e.archived)?.id
    for (const id of named.length ? named : general ? [general] : []) {
      const entry = space.dir?.[id]
      const meta = this.chats.get(id)
      if (!entry || entry.archived || (meta && meta.state !== 'left' && meta.state !== 'declined')) continue
      await this.joinChannel(id).catch(error => this.report(error))
    }
  }

  /** Starts a channel in a workspace. Open channels are listed in its directory. Returns its id. */
  async createChannel (ws: string, name: string, opts: { topic?: string; private?: boolean } = {}): Promise<string> {
    const space = this.chats.get(ws)
    if (space?.x?.kind !== 'workspace' || space.state !== 'active') throw new Error('Not in this workspace')
    const clean = channelName(name)
    if (!clean) throw new Error('Give the channel a name')
    const taken = Object.values(space.dir ?? {}).some(e => e.name === clean && !e.archived)
    if (taken && !opts.private) throw new Error(`#${clean} already exists`)
    const id = newChatId(this.deps.random)
    const now = new Date(this.now()).toISOString()
    const topic = opts.topic?.trim().slice(0, 250) || undefined
    await this.createSoloGroup(id)
    await this.saveChat({ id, name: clean, persons: [this.self.w], createdBy: this.self.w, state: 'active', createdAt: now, readAt: now, x: this.newState('channel', clean, { ws, ...(topic ? { topic } : {}), ...(opts.private ? { private: true } : {}) }) })
    if (!opts.private) await this.listChannel(id)
    void this.syncSiblings()
    return id
  }

  /** Puts an open channel (or its new name, topic or archiving) in its workspace's directory. */
  private async listChannel (chat: string) {
    const meta = this.chats.get(chat)
    const x = meta?.x
    if (!meta || x?.kind !== 'channel' || !x.ws || x.private) return
    const space = this.chats.get(x.ws)
    if (!space || space.x?.kind !== 'workspace') return
    const current = space.dir?.[chat]
    const entry: DirEntry = { id: chat, name: x.name, ...(x.topic ? { topic: x.topic } : {}), ...(x.archived ? { archived: true } : {}), by: current?.by ?? this.self.w, rev: (current?.rev ?? 0) + 1, at: new Date(this.now()).toISOString(), ...(current?.more ? { more: current.more } : {}) }
    if (!applyDirEntry(space.dir, entry, this.self.w, space.x.admins)) return
    // Sent first, then applied here by the rule every member applies.
    await this.sendHidden(x.ws, { v: 1, type: 'bsv.dir', body: '', extra: { entry } }, false)
    await this.patchChat(x.ws, m => { const dir = m.x?.kind === 'workspace' ? applyDirEntry(m.dir, entry, this.self.w, m.x.admins) : undefined; return dir ? { ...m, dir } : undefined })
  }

  /** A workspace's open channels, and whether this profile is in each. */
  channelDirectory (ws: string): Array<DirEntry & { joined: boolean; members?: number }> {
    const space = this.chats.get(ws)
    return Object.values(space?.dir ?? {}).map(e => {
      const meta = this.chats.get(e.id)
      const joined = !!meta && (meta.state === 'active' || meta.state === 'joining' || meta.state === 'waiting')
      return { ...e, joined, ...(meta?.persons ? { members: meta.persons.length } : {}) }
    }).sort((a, b) => a.name.localeCompare(b.name))
  }

  /** Channels (and DMs aside) of one workspace this profile is in. */
  channelsOf (ws: string): ChatSummary[] {
    return this.snapshot.chats.filter(c => c.x?.kind === 'channel' && c.x.ws === ws)
  }

  /** Joins an open channel of a workspace: asks its members (through the workspace) to add this device. */
  async joinChannel (chat: string): Promise<void> {
    const existing = this.chats.get(chat)
    if (existing && (existing.state === 'active' || existing.state === 'waiting')) return
    const space = [...this.chats.values()].find(c => c.x?.kind === 'workspace' && c.state === 'active' && c.dir?.[chat])
    const entry = space?.dir?.[chat]
    if (!space || !entry || entry.archived) throw new Error('This channel isn\'t open to join')
    this.answeredFor.delete(chat)
    const now = new Date(this.now()).toISOString()
    await this.saveChat({ id: chat, name: entry.name, persons: [this.self.w], createdBy: entry.by, state: 'joining', createdAt: now, readAt: now, space: { kind: 'channel', ws: space.id } })
    if (!await this.askToJoin(space, chat)) throw new Error('This workspace is still being set up')
    this.expectReply()
  }

  /**
   * Who brought this profile into a workspace: the maker of the link it knocked at, or the person
   * whose device invited it. They can add it to the workspace's open channels too (onInvite takes
   * their invitation, as it takes the channel creator's or an admin's), so joining doesn't wait
   * for a creator or admin who is offline.
   */
  private introducerOf (space: ChatMeta): string | undefined {
    const who = space.knockedTo ?? (space.inviter ? this.directory.get(space.inviter)?.w : undefined)
    return who && who !== this.self.w && isPerson(who) ? who : undefined
  }

  /**
   * Whether this profile is the only admin of a workspace that still has other people in it. Leaving
   * then would leave nobody to rename it, let people in or remove them: the apps ask to make
   * someone else an admin first (as Slack does for a workspace's owner).
   */
  soleAdmin (chat: string): boolean {
    const meta = this.chats.get(chat)
    return meta?.x?.kind === 'workspace' && meta.state === 'active' && meta.x.admins.length === 1 && meta.x.admins[0] === this.self.w && meta.persons.some(p => p !== this.self.w)
  }

  /** Asks the workspace's members to add this device to one of its open channels (bsv.join). */
  private askToJoin (space: ChatMeta, channel: string): Promise<boolean> {
    const via = this.introducerOf(space)
    return this.sendHidden(space.id, { v: 1, type: 'bsv.join', body: '', extra: { channel, ...(via ? { via } : {}) } }, false)
  }

  /** Someone in the workspace asked to join an open channel this device is in. */
  private async onJoinAsked (ws: string, channel: string, device: string, person: string, via?: string) {
    if (device === this.self.d) return
    const meta = this.chats.get(channel)
    const space = this.chats.get(ws)
    if (!meta || meta.state !== 'active' || meta.x?.kind !== 'channel' || meta.x.ws !== ws || meta.x.private || meta.x.archived) return
    if (!space?.persons.includes(person) || meta.kicked?.includes(person)) return
    // The joiner takes an invitation only from the channel's creator, its lister, a workspace admin,
    // or whoever brought it into the workspace (`via`, which it names itself: it can only point at a
    // workspace member, for a channel any member may join anyway) (onInvite).
    const lister = space.dir?.[channel]?.by
    const introducer = via && via !== person && space.persons.includes(via) ? via : undefined
    const eligible = [...(introducer ? [introducer] : []), meta.createdBy, lister, ...(space.x?.admins ?? [])]
    if (!eligible.includes(this.self.w)) return
    // One device acts at once: whoever brought them in first (they were online to do it), then the
    // creator's, the lister's and admins', the lowest key first in each. The others look again later
    // and invite only if the joiner still isn't in; the joiner answers one invitation per chat.
    const group = await this.client.getGroup(channel)
    if (!group) return
    const members = (await group.info()).members.map(m => m.identityKey)
    const classOf = (w: string) => (w === introducer ? 0 : w === meta.createdBy ? 1 : w === lister ? 2 : 3)
    const ranked = members.filter(d => !this.removedDevices.has(d)).map(d => ({ d, w: this.directory.get(d)?.w })).filter((x): x is { d: string; w: string } => !!x.w && eligible.includes(x.w))
      .sort((a, b) => classOf(a.w) - classOf(b.w) || (a.d < b.d ? -1 : 1))
    const rank = ranked.findIndex(x => x.d === this.self.d)
    if (rank < 0) return
    const run = async () => {
      const now = this.chats.get(channel)
      if (!now || now.state !== 'active') return
      await this.patchChat(channel, m => ({ ...m, persons: [...new Set([...m.persons, person])], asked: [...new Set([...(m.asked ?? []), person])] }))
      // Asked for now (someone who left and joins again): not held back by an invitation from before.
      this.invitedAt.delete(`${channel}|${device}`)
      await this.invite(channel, device)
    }
    if (rank === 0) await run()
    else this.later(RECHECK_MS * rank, async () => { if (!(await this.hasMember(channel, device))) await run() })
  }

  /** Runs `fn` after `ms`, unless this messenger has been closed by then. */
  private later (ms: number, fn: () => Promise<void>) {
    setTimeout(() => { if (!this.closed) void fn().catch(error => this.report(error)) }, ms)
  }

  /** Whether this device key is a member of the chat's group. */
  private async hasMember (chat: string, device: string): Promise<boolean> {
    try { return ((await (await this.client.getGroup(chat))?.info())?.members ?? []).some(m => m.identityKey === device) } catch { return false }
  }

  /** Changes a workspace's or channel's name, topic, privacy, admins or archiving (admins only). */
  async updateSpace (chat: string, patch: Partial<Pick<SpaceState, 'name' | 'topic' | 'archived' | 'admins' | 'about' | 'icon' | 'defaults'>>): Promise<void> {
    const meta = this.chats.get(chat)
    const x = meta?.x
    if (!meta || !x) throw new Error('Not a workspace or channel')
    if (!x.admins.includes(this.self.w)) throw new Error('Only admins can change this')
    const name = patch.name !== undefined ? (x.kind === 'channel' ? channelName(patch.name) : workspaceName(patch.name)) : x.name
    if (!name) throw new Error('Give it a name')
    if (x.kind === 'channel' && !x.private && name !== x.name && x.ws) {
      const taken = Object.values(this.chats.get(x.ws)?.dir ?? {}).some(e => e.id !== chat && e.name === name && !e.archived)
      if (taken) throw new Error(`#${name} already exists`)
    }
    const admins = patch.admins ? [...new Set(patch.admins.filter(isPerson))] : x.admins
    if (!admins.length) throw new Error('Keep at least one admin')
    const topic = patch.topic !== undefined ? (patch.topic.trim().slice(0, 250) || undefined) : x.topic
    const next: SpaceState = { ...x, name, admins, rev: x.rev + 1, by: this.self.w, at: new Date(this.now()).toISOString() }
    if (topic) next.topic = topic; else delete next.topic
    if (patch.archived !== undefined) { if (patch.archived) next.archived = true; else delete next.archived }
    if (x.kind === 'workspace') {
      if (patch.about !== undefined) { const about = patch.about.trim().slice(0, 500); if (about) next.about = about; else delete next.about }
      if (patch.icon !== undefined) {
        if (!patch.icon) delete next.icon
        else { const icon = cleanIcon(patch.icon); if (!icon) throw new Error('Use a smaller picture (PNG, JPEG or WebP, at most 512 × 512 and 48 KB)'); next.icon = icon }
      }
      if (patch.defaults !== undefined) next.defaults = [...new Set(patch.defaults.filter(id => !!meta.dir?.[id]))].slice(0, 20)
    }
    // Sent first, then applied here by the rule every member applies: a failed send changes
    // nothing, and another admin's change that crossed this one settles the same way everywhere.
    await this.sendHidden(chat, { v: 1, type: 'bsv.state', body: '', extra: { state: next } }, false)
    await this.patchChat(chat, m => { const kept = applyState(m.x, next, this.self.w); return kept ? { ...m, x: kept, name: kept.name } : undefined })
    if (next.kind === 'channel') await this.listChannel(chat)
  }

  /** A workspace's channels this profile is in (none for anything else). */
  private channelIdsOf (meta: ChatMeta): string[] {
    if (meta.x?.kind !== 'workspace') return []
    return [...this.chats.values()].filter(c => c.x?.kind === 'channel' && c.x.ws === meta.id && c.state !== 'left' && c.state !== 'declined').map(c => c.id)
  }

  /** An admin removed `person` from this chat. */
  private async applyKick (chat: string, person: string) {
    const meta = this.chats.get(chat)
    if (!meta || meta.state === 'left' || meta.state === 'declined') return
    if (person === this.self.w) {
      this.answeredFor.delete(chat)
      // This profile: the chat is over here (the commit removing my devices may not reach me).
      await this.patchChat(meta.id, m => ({ ...m, state: 'left', removed: true }))
      try { await (await this.client.getGroup(chat))?.delete() } catch { /* already gone */ }
      return
    }
    await this.patchChat(chat, m => ({ ...m, persons: m.persons.filter(p => p !== person), ...(m.asked ? { asked: m.asked.filter(p => p !== person) } : {}), kicked: [...new Set([...(m.kicked ?? []), person])].slice(-500) }))
    await this.removePersonDevices(chat, person)
  }

  /** Removes someone from a workspace or channel (admins only): all their devices leave it. */
  async removePerson (chat: string, person: string): Promise<void> {
    const meta = this.chats.get(chat)
    if (!meta?.x?.admins.includes(this.self.w)) throw new Error('Only admins can remove people')
    if (person === this.self.w) throw new Error('Leave instead')
    const group = await this.client.getGroup(chat)
    if (!group) throw new Error('This chat is still being set up')
    await this.sendHidden(chat, { v: 1, type: 'bsv.kick', body: '', extra: { person } })
    const members = (await group.info()).members.map(m => m.identityKey)
    const theirs = members.filter(d => this.directory.get(d)?.w === person)
    if (theirs.length) await group.removeMembers(theirs)
    await this.patchChat(chat, m => ({ ...m, persons: m.persons.filter(p => p !== person), ...(m.asked ? { asked: m.asked.filter(p => p !== person) } : {}), kicked: [...new Set([...(m.kicked ?? []), person])].slice(-500) }))
    // Out of the workspace, out of its channels: said in each (members who aren't in the workspace see it too).
    for (const id of this.channelIdsOf(meta)) {
      const c = this.chats.get(id)
      if (!c?.persons.includes(person)) continue
      try { await (await this.client.getGroup(id))?.sendContent({ v: 1, type: 'bsv.kick', body: '', extra: { person } }) } catch (error) { this.report(error) }
      const g = await this.client.getGroup(id)
      const ds = g ? (await g.info()).members.map(m => m.identityKey).filter(d => this.directory.get(d)?.w === person) : []
      if (g && ds.length) await g.removeMembers(ds).catch(error => this.report(error))
      await this.patchChat(c.id, m => ({ ...m, persons: m.persons.filter(p => p !== person), ...(m.asked ? { asked: m.asked.filter(p => p !== person) } : {}) }))
    }
  }

  /** Turns a group DM this profile started into a private channel of a workspace. */
  async convertToChannel (chat: string, ws: string, name: string): Promise<void> {
    const meta = this.chats.get(chat)
    const space = this.chats.get(ws)
    if (!meta || meta.x || meta.createdBy !== this.self.w) throw new Error('Only who started this chat can turn it into a channel')
    if (space?.x?.kind !== 'workspace' || space.state !== 'active') throw new Error('Not in this workspace')
    const clean = channelName(name || meta.name || '')
    if (!clean) throw new Error('Give the channel a name')
    const x = this.newState('channel', clean, { ws, private: true })
    await this.sendHidden(chat, { v: 1, type: 'bsv.state', body: '', extra: { state: x } }, false)
    await this.patchChat(chat, m => (m.x ? undefined : { ...m, x, name: clean }))
  }

  /** Who's in a workspace or channel, and who of them are admins. */
  membersOf (chat: string): Array<{ person: string; admin: boolean; devices: number }> {
    const meta = this.chats.get(chat)
    if (!meta) return []
    return meta.persons.map(person => ({ person, admin: !!meta.x?.admins.includes(person), devices: this.devicesOf(person).length }))
  }

  // ── Display names ────────────────────────────────────────────────────────
  //
  // Each person may pick the name others see in Messages (`bsv.profile`), sent only by their own
  // devices, so nobody can name someone else. It's their own choice, not checked by anyone: apps
  // show a contact's name or a certified name first, and say a chosen name is self-chosen.

  /** this profile's payment requests still open, across chats (`/standing`): id → where and what */
  private openRequestIndex = new Map<string, { chat: string; id: string; sats: number; to: string; at: string; memo?: string }>()

  /** Payment requests this profile sent that aren't paid or cancelled yet, newest first. */
  openRequests (): Array<{ chat: string; id: string; sats: number; to: string; at: string; memo?: string }> {
    return [...this.openRequestIndex.values()].filter(r => { const c = this.chats.get(r.chat); return c && c.state !== 'left' && c.state !== 'declined' }).sort((a, b) => b.at.localeCompare(a.at))
  }

  private async noteRequest (entry: { chat: string; id: string; sats: number; to: string; at: string; memo?: string } | null, id?: string) {
    if (entry) this.openRequestIndex.set(entry.id, entry)
    else if (id) this.openRequestIndex.delete(id)
    await setJson(this.kv, 'open-requests', [...this.openRequestIndex.values()].slice(-500))
  }

  private myName: string | undefined
  private names = new Map<string, { name: string; at: string }>()
  private namesRev = 0

  /** The name this profile shows in Messages (undefined: none). */
  get displayName (): string | undefined { return this.myName }

  /** Sets (or clears) the name this profile shows in Messages, and tells every chat. */
  async setDisplayName (name: string): Promise<void> {
    const clean = cleanName(name).slice(0, 40) || undefined
    this.myName = clean
    await setJson(this.kv, 'my-name', clean ?? null)
    for (const meta of this.chats.values()) {
      if (meta.state !== 'active') continue
      await this.sendProfile(meta.id).catch(error => this.report(error))
    }
    this.recompute()
  }

  /** A person's self-chosen name, if they've sent one. */
  chosenNameOf (person: string): string | undefined { return this.names.get(person)?.name }

  /** Bumps whenever a self-chosen name changes (for caches of names). */
  get namesVersion (): number { return this.namesRev }

  private async learnName (person: string, raw: string) {
    if (!isPerson(person) || person === this.self.w) return
    const name = cleanName(raw).slice(0, 40)
    const current = this.names.get(person)
    if ((current?.name ?? '') === name) return
    if (name) this.names.set(person, { name, at: new Date(this.now()).toISOString() })
    else this.names.delete(person)
    // A few hundred people at most in practice; the oldest go past 5,000.
    if (this.names.size > 5000) this.names.delete(this.names.keys().next().value!)
    this.namesRev++
    await setJson(this.kv, 'names', Object.fromEntries(this.names))
    this.recompute()
  }

  private async sendProfile (chat: string) {
    await this.sendHidden(chat, { v: 1, type: 'bsv.profile', body: '', extra: { name: this.myName ?? '' } }, false)
  }

  /** Once per chat (and again after a change), tell the chat this profile's chosen name. */
  private async announceName (chat: string) {
    if (!this.myName) return
    const meta = this.chats.get(chat)
    if (!meta || meta.nameSent === this.myName) return
    await this.sendProfile(chat)
    const now = this.chats.get(chat)
    if (now) await this.saveChat({ ...now, nameSent: this.myName })
  }

  // ── Pins, edits and removals ──────────────────────────────────────────────

  /** Pins a message in its chat, or unpins it (anyone in the chat may). */
  async pin (chat: string, message: string, on: boolean): Promise<void> {
    if (notSentYet(message)) throw new Error(STILL_SENDING)
    const meta = this.chats.get(chat)
    if (!meta) return
    const pins = applyPin(meta.pins, message, on, this.self.w, new Date(this.now()).toISOString())
    if (!pins) return
    if (on && (meta.pins?.length ?? 0) >= 50) throw new Error('A chat can have up to 50 pins')
    if (on && (await this.transcript.find(chat, message))?.deleted) return
    await this.sendHidden(chat, { v: 1, type: 'bsv.pin', body: '', extra: { message, on } })
    await this.patchChat(chat, m => { const next = applyPin(m.pins, message, on, this.self.w, new Date(this.now()).toISOString()); return next ? { ...m, pins: next } : undefined })
  }

  /** Pinned messages of a chat, newest pin first (the ones on this device). */
  async pinned (chat: string): Promise<Array<{ pin: Pin; message?: ChatMessage }>> {
    const pins = this.chats.get(chat)?.pins ?? []
    const out: Array<{ pin: Pin; message?: ChatMessage }> = []
    for (const pin of pins) out.push({ pin, message: this.transcript.loadedOf(chat).find(m => m.id === pin.id) ?? await this.transcript.find(chat, pin.id) })
    return out
  }

  /** Changes the text of one of this profile's messages. */
  async edit (chat: string, message: string, body: string): Promise<void> {
    if (notSentYet(message)) throw new Error(STILL_SENDING)
    const source = body.trim().slice(0, 20_000)
    if (!source) return this.remove(chat, message)
    const target = this.transcript.loadedOf(chat).find(m => m.id === message) ?? await this.transcript.find(chat, message)
    if (!target || target.person !== this.self.w || target.deleted || target.kind !== 'text') throw new Error('Only your own messages can be edited')
    const mentions = mentionsOf(source)
    const formatted = mentions.length > 0 || hasFormatting(source)
    const text = formatted ? plain(source, who => this.displayNameFor(who)) : source
    // The new text travels in `extra`: older apps show a hidden type's body as a message of its own.
    await this.sendHidden(chat, { v: 1, type: 'bsv.edit', body: '', extra: { message, text, ...(formatted ? { markdown: source } : {}) } })
    await this.applyChange(chat, message, this.self.w, { body: text, markdown: formatted ? source : undefined })
  }

  /** Removes a message: your own, or anyone's in a channel or workspace where you're an admin. */
  async remove (chat: string, message: string): Promise<void> {
    if (notSentYet(message)) throw new Error(STILL_SENDING)
    const meta = this.chats.get(chat)
    const target = this.transcript.loadedOf(chat).find(m => m.id === message) ?? await this.transcript.find(chat, message)
    if (!meta || !target || target.deleted) return
    if (target.person !== this.self.w && !this.adminsOf(meta).includes(this.self.w)) throw new Error('Only its sender or an admin can remove a message')
    await this.sendHidden(chat, { v: 1, type: 'bsv.delete', body: '', extra: { message } })
    await this.applyChange(chat, message, this.self.w, { deleted: true })
  }

  /** Who may remove anyone's message here: the chat's admins, and for a channel its workspace's too. */
  private adminsOf (meta: ChatMeta | undefined): string[] {
    const x = meta?.x
    if (!x) return []
    return x.kind === 'channel' && x.ws ? [...x.admins, ...(this.chats.get(x.ws)?.x?.admins ?? [])] : x.admins
  }

  /** An edit or a removal, from its sender (or, for a removal, an admin of the chat). */
  private async applyChange (chat: string, message: string, by: string, change: { body?: string; markdown?: string; deleted?: boolean }, when?: string, keepWaiting = true) {
    const meta = this.chats.get(chat)
    const admin = this.adminsOf(meta).includes(by)
    const at = when ?? new Date(this.now()).toISOString()
    const changed = await this.transcript.update(chat, message, m => {
      if (m.deleted) return m
      if (change.deleted) {
        if (m.person !== by && !admin) return m
        const { markdown: _m, mentions: _n, payment: _p, ...rest } = m
        return { ...rest, body: '', deleted: true, reactions: {} } as ChatMessage
      }
      if (m.person !== by || m.kind !== 'text') return m
      const markdown = change.markdown
      const mentions = markdown ? mentionsOf(markdown).slice(0, 50) : []
      const { markdown: _m, mentions: _n, ...rest } = m
      const body = markdown ? plain(markdown, who => this.displayNameFor(who)) : (change.body ?? '')
      return { ...rest, body: body.slice(0, 10_000), ...(markdown ? { markdown } : {}), ...(mentions.length ? { mentions } : {}), edited: at } as ChatMessage
    }, meta?.readAt)
    // Not here yet (history comes in parts, newest first): kept until the message is stored.
    const waiting = this.pending.get(chat) ?? []
    if (!changed && keepWaiting && isPerson(by) && waiting.filter(c => c.by === by).length < MAX_PENDING_FROM_ONE) {
      const list = [...waiting, { message, by, change, at }].slice(-MAX_PENDING)
      this.pending.set(chat, list)
      await this.savePending(chat)
    }
    if (changed) {
      // A removed request is no longer open (`/standing`, a bare `/cancel`).
      if (change.deleted && this.openRequestIndex.has(message)) await this.noteRequest(null, message)
      // A removed message can't stay pinned.
      if (change.deleted) await this.patchChat(chat, m => (m.pins?.some(p => p.id === message) ? { ...m, pins: m.pins.filter(p => p.id !== message) } : undefined))
      this.recompute()
    }
  }

  /** Who's in a chat: joined (one of their devices is in it) or invited and not in yet; admins marked. */
  async memberDetails (chat: string): Promise<Array<{ person: string; admin: boolean; joined: boolean; devices: number; unknown?: boolean }>> {
    const meta = this.chats.get(chat)
    if (!meta) return []
    let devices: string[] = []
    try { devices = ((await (await this.client.getGroup(chat))?.info())?.members ?? []).map(m => m.identityKey) } catch { /* not set up yet */ }
    const owners = new Map<string, number>()
    for (const d of devices) { const w = this.directory.get(d)?.w; if (w) owners.set(w, (owners.get(w) ?? 0) + 1) }
    const listed = meta.persons.map(person => ({ person, admin: !!meta.x?.admins.includes(person), joined: owners.has(person) || person === this.self.w, devices: owners.get(person) ?? 0 }))
    // In the group but not on the list, or a device nobody introduced (a member can add one silently): shown, never hidden.
    const unlisted = [...owners.keys()].filter(w => !meta.persons.includes(w)).map(w => ({ person: w, admin: !!meta.x?.admins.includes(w), joined: true, devices: owners.get(w)! }))
    const unknown = devices.filter(d => !this.directory.get(d)).map(d => ({ person: d, admin: false, joined: true, devices: 1, unknown: true }))
    return [...listed, ...unlisted, ...unknown]
  }

  /** Removes a device nobody introduced from a workspace or channel (admins only). */
  async removeUnknownDevice (chat: string, device: string): Promise<void> {
    if (!this.chats.get(chat)?.x?.admins.includes(this.self.w)) throw new Error('Only admins can remove people')
    if (this.directory.get(device)) throw new Error('Remove its owner instead')
    const group = await this.client.getGroup(chat)
    if (group && (await group.info()).members.some(m => m.identityKey === device)) await group.removeMembers([device])
  }

  // ── Invite links ─────────────────────────────────────────────────────────

  /**
   * A new invite link to a workspace. The secret goes only into the link; the workspace keeps its
   * hash. `approve`: the link's maker lets each person in.
   */
  async createInviteLink (ws: string, opts: { approve?: boolean; days?: number } = {}): Promise<{ ws: string; by: string; token: string; name: string; approve?: boolean }> {
    const space = this.chats.get(ws)
    if (space?.x?.kind !== 'workspace' || space.state !== 'active') throw new Error('Not in this workspace')
    const token = Array.from(this.deps.random(16), b => b.toString(16).padStart(2, '0')).join('')
    const link: InviteLink = { h: sha256Hex(token), by: this.self.w, ...(opts.approve ? { approve: true } : {}), ...(opts.days ? { until: new Date(this.now() + opts.days * 86_400_000).toISOString() } : {}) }
    await this.sendHidden(ws, { v: 1, type: 'bsv.link', body: '', extra: { link } }, false)
    await this.patchChat(ws, m => { const links = m.x ? applyLink(m.links, link, this.self.w, m.x.admins) : undefined; return links ? { ...m, links } : undefined })
    return { ws, by: this.self.w, token, name: space.x.name, ...(opts.approve ? { approve: true } : {}) }
  }

  /** Stops an invite link working (its maker or an admin). */
  async revokeInviteLink (ws: string, h: string): Promise<void> {
    const space = this.chats.get(ws)
    if (space?.x?.kind !== 'workspace') return
    const current = (space.links ?? []).find(l => l.h === h)
    if (!current) return
    const link = { ...current, revoked: true }
    if (!applyLink(space.links, link, this.self.w, space.x.admins)) throw new Error('Only who made the link, or an admin, can stop it')
    await this.sendHidden(ws, { v: 1, type: 'bsv.link', body: '', extra: { link } }, false)
    await this.patchChat(ws, m => { const links = m.x ? applyLink(m.links, link, this.self.w, m.x.admins) : undefined; return links ? { ...m, links } : undefined })
  }

  /** Uses an invite link: asks its maker's devices to let this device in. */
  async joinWithLink (link: { ws: string; by: string; token: string; name?: string; approve?: boolean }): Promise<void> {
    if (!CHAT_ID.test(link.ws) || !isPerson(link.by) || !/^[0-9a-f]{32,64}$/.test(link.token)) throw new Error('This invite link isn\'t valid')
    const existing = this.chats.get(link.ws)
    if (existing && existing.state === 'active') return
    this.answeredFor.delete(link.ws)
    const now = new Date(this.now()).toISOString()
    await this.saveChat({ id: link.ws, name: link.name ? workspaceName(link.name) || undefined : undefined, persons: [this.self.w, link.by], createdBy: link.by, state: 'joining', createdAt: now, readAt: now, space: { kind: 'workspace' }, knockedTo: link.by, knock: link.token, ...(link.approve ? { knockApproval: true } : {}) })
    await this.lobby.post(link.by, { kind: 'knock', chat: link.ws, t: link.token, ...(this.myName ? { who: this.myName } : {}) })
    this.expectReply()
  }

  /** Someone used one of this profile's invite links. */
  private async onKnock (ws: string, token: string, from: DeviceDescriptor, who?: string) {
    const space = this.chats.get(ws)
    if (space?.x?.kind !== 'workspace' || space.state !== 'active') return
    const link = usableLink(space.links, sha256Hex(token), new Date(this.now()).toISOString())
    if (!link || link.by !== this.self.w) return
    // Their chosen name, only with a knock at a link that works.
    if (who) await this.learnName(from.w, who)
    // The knock is in the inbox of every device of the link's maker: one of them lets the knocker in.
    const mine = await this.myMemberDevices(ws)
    const rank = mine.indexOf(this.self.d)
    if (rank < 0) return
    if (space.persons.includes(from.w)) {
      // Still listed with their device in the group, yet knocking: they left and used the link again
      // before their leaving got here (it comes through the group, the knock through the lobby). Their
      // old device goes out and in again, and the `bsv.left` still to come is not acted on. At most
      // once an hour per device, as each re-add is a commit to every member.
      const key = `${ws}|${from.d}`
      if (rank === 0 && await this.hasMember(ws, from.d) && this.now() - (this.readdedAt.get(key) ?? 0) >= 3600_000) {
        this.readdedAt.set(key, this.now())
        this.departed.add(`${ws}|${from.w}`)
        this.leftBeforeKnock.set(`${ws}|${from.w}`, this.now())
      }
      await this.admitRanked(ws, from, rank)
      return
    }
    // Removed by an admin: their link maker decides, whatever the link says.
    if (link.approve || space.kicked?.includes(from.w)) {
      const knocks = (space.knocks ?? []).filter(k => k.person !== from.w).concat({ person: from.w, device: from.d, at: new Date(this.now()).toISOString() }).slice(-100)
      await this.patchChat(space.id, m => ({ ...m, knocks }))
      this.deps.onNotify?.({ chat: ws, person: from.w, body: '', title: space.x.name })
      return
    }
    await this.admitRanked(ws, from, rank)
  }

  /** This profile's devices in a chat's group, lowest key first (the first of them acts, the rest only look again later). */
  private async myMemberDevices (chat: string): Promise<string[]> {
    try {
      const group = await this.client.getGroup(chat)
      if (!group) return []
      return (await group.info()).members.map(m => m.identityKey).filter(d => this.directory.get(d)?.w === this.self.w && !this.removedDevices.has(d)).sort()
    } catch { return [] }
  }

  private async admitRanked (chat: string, who: DeviceDescriptor, rank: number) {
    if (rank === 0) { await this.admit(chat, who.w, who.d); return }
    this.later(RECHECK_MS * rank, async () => { if (!(await this.hasMember(chat, who.d))) await this.admit(chat, who.w, who.d) })
  }

  /** Lets someone who knocked in, or turns them away. */
  async answerKnock (ws: string, person: string, allow: boolean): Promise<void> {
    const space = this.chats.get(ws)
    const knock = space?.knocks?.find(k => k.person === person)
    if (!space || !knock) return
    if (allow && space.kicked?.includes(person) && !space.x?.admins.includes(this.self.w)) throw new Error('Only admins can let back in someone an admin removed')
    await this.patchChat(space.id, m => ({ ...m, knocks: (m.knocks ?? []).filter(k => k.person !== person) }))
    // My other devices stop showing it too.
    await this.lobby.post(this.self.w, { kind: 'knock-done', chat: ws, person }).catch(error => this.report(error))
    if (allow) await this.admit(ws, person, knock.device)
  }

  private async admit (chat: string, person: string, device: string) {
    const meta = this.chats.get(chat)
    if (!meta) return
    await this.patchChat(meta.id, m => ({ ...m, persons: [...new Set([...m.persons, person])], asked: [...new Set([...(m.asked ?? []), person])] }))
    this.invitedAt.delete(`${chat}|${device}`)
    await this.invite(chat, device)
  }

  // ── Space state carried with a chat ──────────────────────────────────────

  private spaceCopy (meta: ChatMeta): SpaceCopy | undefined {
    if (!meta.x) return meta.pins?.length ? { pins: meta.pins } : undefined
    return { x: meta.x, ...(meta.x.kind === 'workspace' ? { dir: meta.dir ?? {}, links: meta.links ?? [] } : {}), ...(meta.pins?.length ? { pins: meta.pins } : {}) }
  }

  /** From my own devices (a link, history): taken as it is, when newer than what's here. */
  private adoptSpace (meta: ChatMeta, sp: SpaceCopy | undefined): ChatMeta {
    if (!sp) return meta
    if (!meta.pins?.length && sp.pins) meta = { ...meta, pins: cleanPins(sp.pins) }
    const x = cleanState(sp.x)
    if (!x || (meta.x && meta.x.rev >= x.rev)) return meta
    const dir: Record<string, DirEntry> = { ...(meta.dir ?? {}) }
    for (const value of Object.values((sp.dir ?? {}) as Record<string, unknown>).slice(0, 1000)) { const e = cleanDirEntry(value); if (e && (!dir[e.id] || dir[e.id].rev < e.rev)) dir[e.id] = e }
    const links = Array.isArray(sp.links) ? sp.links.slice(0, 1000).map(cleanLink).filter((l): l is InviteLink => !!l) : meta.links
    return { ...meta, x, name: x.name, ...(x.kind === 'workspace' ? { dir, links } : {}) }
  }

  /** From another member (sent on adding a device): the state by the usual rules; the first copy is taken whole. */
  private applySpaceCopy (meta: ChatMeta, sp: SpaceCopy, sender: string): ChatMeta {
    const state = cleanState(sp.x)
    const first = !meta.x
    // Nothing known yet: only someone this device already trusts for the chat says what it is.
    if (first && !(state ? this.mayIntroduce(meta, state, sender) : sender === this.self.w || sender === meta.createdBy)) return meta
    // Pins: the first copy is taken (a new member learns them); later changes come as bsv.pin.
    if (first && !meta.pins?.length && sp.pins) meta = { ...meta, pins: cleanPins(sp.pins) }
    if (!state) return meta
    const x = applyState(meta.x, state, sender) ?? meta.x
    let next: ChatMeta = { ...meta, ...(x ? { x, name: x.name } : {}) }
    if (x?.kind === 'workspace') {
      let dir = next.dir ?? {}
      for (const value of Object.values((sp.dir ?? {}) as Record<string, unknown>).slice(0, 1000)) {
        const e = cleanDirEntry(value)
        if (!e) continue
        if (first && !dir[e.id]) { dir = { ...dir, [e.id]: e }; continue }
        dir = applyDirEntry(dir, e, sender, x.admins) ?? dir
      }
      let links = next.links ?? []
      for (const value of Array.isArray(sp.links) ? sp.links.slice(0, 1000) : []) {
        const l = cleanLink(value)
        if (!l) continue
        if (first && !links.some(k => k.h === l.h)) { links = [...links, l]; continue }
        links = applyLink(links, l, sender, x.admins) ?? links
      }
      next = { ...next, dir, links }
    }
    if (next.x) delete next.space
    return next
  }

  /**
   * Who may give a chat its first workspace or channel state: my own devices; for a DM, who
   * started it, and only to make it a private channel (convertToChannel); for a request or a
   * link, who asked or made it (the space it said, nothing else); for a channel, also an admin
   * of its workspace. Anyone else could make themselves its admin on this device.
   */
  private mayIntroduce (meta: ChatMeta, state: SpaceState, sender: string): boolean {
    if (sender === this.self.w) return true
    // A channel of a workspace this profile is in shows among that workspace's channels: only
    // someone in that workspace may put one there (else anyone who knows its id could).
    if (state.kind === 'channel' && !this.mayPlaceIn(state.ws, sender)) return false
    if (!meta.space) return sender === meta.createdBy && state.kind === 'channel' && !!state.private
    if (state.kind !== meta.space.kind || (state.kind === 'channel' && state.ws !== meta.space.ws)) return false
    if (sender === meta.createdBy || sender === meta.knockedTo) return true
    const ws = meta.space.ws ? this.chats.get(meta.space.ws) : undefined
    // An open channel, from whoever brought this profile into its workspace (they may add it to its
    // open channels, onInvite): trusted no further than for the workspace itself, whose state they gave.
    return ws?.x?.kind === 'workspace' && (ws.x.admins.includes(sender) || (sender === this.introducerOf(ws) && !state.private && !!ws.dir?.[meta.id]))
  }

  /**
   * Whether `person` may say a channel is in workspace `ws`: always when this profile isn't in that
   * workspace (the channel then shows with the chats, not under it), else only someone in it.
   */
  private mayPlaceIn (ws: string | undefined, person: string): boolean {
    const space = ws ? this.chats.get(ws) : undefined
    if (!space || space.x?.kind !== 'workspace' || space.state === 'left' || space.state === 'declined') return true
    return space.persons.includes(person)
  }

  // ── Threads ──────────────────────────────────────────────────────────────

  /** "3 replies", faces and unread, for the message a thread is under. */
  threadInfo (chat: string, parent: string): ThreadTotals & { followed: boolean } {
    const info = this.threads.get(chat)?.[parent]
    return { ...threadTotals(info), followed: !!info?.followed }
  }

  /** A thread: the message it's under and its replies, oldest first. */
  async thread (chat: string, parent: string): Promise<{ parent?: ChatMessage; replies: ChatMessage[] }> {
    // Read once per change of the chat: the panel asks on every update, and big chats are slow to read whole.
    const version = this.transcript.versionOf(chat)
    const key = `${chat}|${parent}`
    const cached = this.threadCache.get(key)
    let value = cached && cached.version === version ? cached.value : undefined
    if (!value) {
      value = await this.readThread(chat, parent)
      this.threadCache.set(key, { version, value })
      if (this.threadCache.size > 50) this.threadCache.delete(this.threadCache.keys().next().value!)
    }
    // Replies on their way out show at once, as in the chat.
    const pending = (this.sending.get(chat) ?? []).filter(m => m.thread === parent)
    return pending.length ? { ...value, replies: [...value.replies, ...pending] } : value
  }
  private threadCache = new Map<string, { version: number; value: { parent?: ChatMessage; replies: ChatMessage[] } }>()

  private async readThread (chat: string, parent: string): Promise<{ parent?: ChatMessage; replies: ChatMessage[] }> {
    const loaded = this.transcript.loadedOf(chat)
    let first = loaded.find(m => m.id === parent)
    const info = this.threads.get(chat)?.[parent]
    const want = info?.replies ?? []
    let replies = loaded.filter(m => m.thread === parent)
    if (!first || replies.length < want.length) {
      // Only the pages the thread is on (the index has each reply's time; the message it's under comes
      // shortly before the first reply): 2 or 3 pages instead of every page of a big chat.
      const got = await this.transcript.pick(chat, [...want, ...(first || !want.length ? [] : [{ id: parent, at: want[0].at }])])
      first = first ?? got.find(m => m.id === parent) ?? await this.transcript.find(chat, parent)
      replies = got.filter(m => m.thread === parent)
    }
    // Rare: the index has replies the pages above don't (history copied in from another device). The whole chat, as before.
    if (replies.length < want.length) {
      const all = await this.transcript.readAll(chat)
      first = first ?? all.find(m => m.id === parent)
      replies = all.filter(m => m.thread === parent)
    }
    return { parent: first, replies }
  }

  async followThread (chat: string, parent: string, follow: boolean): Promise<void> {
    const byParent = { ...(this.threads.get(chat) ?? {}) }
    const info: ThreadInfo = byParent[parent] ? { ...byParent[parent] } : { replies: [] }
    if (follow) { info.followed = true; delete info.unfollowed } else { delete info.followed; info.unfollowed = true }
    byParent[parent] = info
    this.threads.set(chat, byParent)
    await this.saveThreads(chat, [parent])
    this.recompute()
  }

  async markThreadRead (chat: string, parent: string): Promise<void> {
    const byParent = this.threads.get(chat)
    const info = byParent?.[parent]
    if (!byParent || !info) return
    const readAt = new Date(this.now()).toISOString()
    if (info.readAt && info.readAt >= readAt) return
    const next = { ...byParent, [parent]: { ...info, readAt } }
    this.threads.set(chat, next)
    await this.saveThreads(chat, [parent])
    this.recompute()
  }

  // ── Linked devices ────────────────────────────────────────────────────────

  /** Look for this profile's other devices and add them to every chat (and history). */
  async linkDevices () {
    await this.lobby.post(this.self.w, { kind: 'hello' }).catch(error => this.report(error))
    await setJson(this.kv, 'hello-at', this.now())
    await this.readLobby()
    await this.syncSiblings()
  }

  /**
   * In each chat, the lowest-keyed of my devices that is a member adds my devices that aren't,
   * and removes my unlinked ones. (One device does it, so they don't add each other twice.)
   */
  private syncing: Promise<void> | null = null
  syncSiblings (): Promise<void> {
    if (this.syncing) return this.syncing
    this.syncing = this.syncSiblingsNow().finally(() => { this.syncing = null })
    return this.syncing
  }

  private async syncSiblingsNow () {
    for (const group of await this.client.listGroups()) {
      try { await this.syncGroup(group.chatId, (await group.info()).members.map(m => m.identityKey), group) } catch (error) { this.report(error) }
    }
  }

  /** One chat, its members already read: the lowest-keyed of my member devices adds my missing devices and removes unlinked ones. */
  private async syncGroup (chat: string, members: string[], group?: Awaited<ReturnType<GroupMessagingClient['getGroup']>>) {
    if (!members.length) return
    const myMembers = members.filter(d => this.directory.get(d)?.w === this.self.w && !this.removedDevices.has(d)).sort()
    if (myMembers[0] !== this.self.d) return
    for (const sibling of this.directory.devicesOf(this.self.w)) if (!this.removedDevices.has(sibling.d) && !members.includes(sibling.d)) await this.invite(chat, sibling.d)
    const unlinked = members.filter(d => this.removedDevices.has(d))
    if (unlinked.length) await (group ?? await this.client.getGroup(chat))?.removeMembers(unlinked)
  }

  /** Someone left: the lowest-keyed remaining device removes all of that person's devices. */
  private async removePersonDevices (chat: string, person: string) {
    try {
      const group = await this.client.getGroup(chat)
      if (!group) return
      const members = (await group.info()).members.map(m => m.identityKey)
      const theirs = members.filter(d => this.directory.get(d)?.w === person)
      const remaining = members.filter(d => !theirs.includes(d)).sort()
      const rank = remaining.indexOf(this.self.d)
      if (!theirs.length || rank < 0) return
      // The lowest key acts now; if it's away, the next looks again later (as joins do).
      const act = async () => {
        // Let in again meanwhile: their device is theirs again (invite puts a stale one out first).
        if (this.chats.get(chat)?.persons.includes(person)) return
        const group = await this.client.getGroup(chat)
        const still = group ? (await group.info()).members.map(m => m.identityKey).filter(d => this.directory.get(d)?.w === person) : []
        if (group && still.length) await group.removeMembers(still)
      }
      if (rank === 0) await act()
      else this.later(RECHECK_MS * rank, act)
    } catch (error) { this.report(error) }
  }

  // ── The lobby ─────────────────────────────────────────────────────────────

  private scheduleLobby (ms: number) {
    if (this.closed) return
    if (this.lobbyTimer) clearTimeout(this.lobbyTimer)
    this.lobbyTimer = setTimeout(() => { void this.readLobby().finally(() => { if (this.lobbyIntervalMs > 0) this.scheduleLobby(this.lobbyIntervalMs) }) }, ms)
  }

  private reading: Promise<void> | null = null
  private readAgain = false
  private readLobby (): Promise<void> {
    if (!this.lobby) return Promise.resolve()
    // Rung during a read: that read may have listed before the entry arrived.
    if (this.reading) { this.readAgain = true; return this.reading }
    this.reading = (async () => {
      let entries: LobbyEntry[] = []
      try { entries = await this.lobby.read() } catch (error) { this.report(error); return }
      let siblings = false
      for (const entry of entries) {
        try { if (await this.onLobby(entry)) siblings = true } catch (error) { this.report(error) }
      }
      if (siblings) await this.syncSiblings()
      if (this.receiving.size) await this.resumeHistory()
      if (this.undelivered.length) await this.retryDeliveries()
      await this.askAgain()
    })().finally(() => {
      this.reading = null
      if (this.readAgain && !this.closed) { this.readAgain = false; void this.readLobby() }
    })
    return this.reading
  }

  /** True when my devices changed (so chats need syncing). */
  private async onLobby ({ from, item }: LobbyEntry): Promise<boolean> {
    const mine = from.w === this.self.w
    switch (item.kind) {
      case 'hello':
        return mine && from.d !== this.self.d
      case 'request': {
        if (!item.persons.includes(this.self.w)) return false
        const existing = this.chats.get(item.chat)
        if (mine) {
          // My other device started this chat (or added people): I'll be added by it.
          if (!existing) await this.saveChat({ id: item.chat, name: item.name, persons: item.persons, createdBy: from.w, state: 'waiting', createdAt: new Date(this.now()).toISOString(), inviter: from.d, readAt: new Date(this.now()).toISOString() })
          else await this.saveChat({ ...existing, persons: [...new Set([...existing.persons, ...item.persons])] })
          return false
        }
        // Someone else can't change a chat this profile already knows (who's in it, who asked); one it
        // declined or left can be asked into again.
        if (existing && existing.state !== 'declined' && existing.state !== 'left') return false
        // A channel said to be in one of my workspaces, from someone who isn't in it: an ordinary
        // chat request, so it can't show as one of that workspace's channels (mayIntroduce agrees).
        const space = item.space?.kind === 'channel' && !this.mayPlaceIn(item.space.ws, from.w) ? undefined : item.space
        const meta: ChatMeta = { id: item.chat, name: item.name, persons: item.persons, createdBy: from.w, state: 'request', createdAt: new Date(this.now()).toISOString(), inviter: from.d, ...(space ? { space } : {}) }
        // A channel of a workspace I'm in, from one of its members: straight in (as Slack does).
        const ws = space?.kind === 'channel' && space.ws ? this.chats.get(space.ws) : undefined
        const fromMyWorkspace = ws?.x?.kind === 'workspace' && ws.state === 'active' && ws.persons.includes(from.w)
        // The name they chose comes with what's kept (a request turned away, or one too many, can't
        // churn the names this profile knows: each change rewrites them all, and the oldest go past 5,000).
        if (this.deps.isContact(from.w) || fromMyWorkspace) { if (item.who) await this.learnName(from.w, item.who); await this.join(meta); return false }
        // Strangers: a few waiting requests per person; when the list is full the oldest goes.
        const waiting = [...this.chats.values()].filter(c => c.state === 'request' && !this.deps.isContact(c.createdBy)).sort((a, b) => a.createdAt.localeCompare(b.createdAt))
        if (waiting.filter(c => c.createdBy === from.w).length >= MAX_REQUESTS_FROM_ONE) return false
        if (waiting.length >= MAX_REQUESTS) {
          const oldest = waiting[0]
          this.chats.delete(oldest.id)
          await this.kv.delete(`chat/${oldest.id}`)
        }
        if (item.who) await this.learnName(from.w, item.who)
        await this.saveChat(meta)
        this.deps.onNotify?.({ chat: meta.id, person: from.w, body: '', title: meta.name })
        return false
      }
      case 'knock': {
        if (!mine) await this.onKnock(item.chat, item.t, from, item.who)
        return false
      }
      case 'accepted': {
        const meta = this.chats.get(item.chat)
        if (mine && meta?.state === 'request') await this.join(meta)
        return false
      }
      case 'declined': {
        const meta = this.chats.get(item.chat)
        if (mine && meta?.state === 'request') await this.patchChat(meta.id, m => ({ ...m, state: 'declined' }))
        return false
      }
      case 'left': {
        const meta = this.chats.get(item.chat)
        // Not this device's own note (read back after it may already have asked to join again), nor
        // over a newer attempt made here with a link.
        if (mine && from.d !== this.self.d && meta && meta.state !== 'left' && !(meta.state === 'joining' && meta.knock)) {
          try { await (await this.client.getGroup(item.chat))?.delete() } catch { /* already gone */ }
          await this.patchChat(meta.id, m => ({ ...m, state: 'left' }))
        }
        return false
      }
      case 'knock-done': {
        if (mine && from.d !== this.self.d) await this.patchChat(item.chat, m => (m.knocks?.some(k => k.person === item.person) ? { ...m, knocks: m.knocks.filter(k => k.person !== item.person) } : undefined))
        return false
      }
      case 'forget': {
        if (mine && this.chats.get(item.chat)?.x?.kind === 'workspace') await this.wipeWorkspace(item.chat)
        return false
      }
      case 'removed': {
        if (!mine) return false
        if (item.device === this.self.d) {
          // This device was unlinked from another: stop, and forget the chats here.
          await setJson(this.kv, 'unlinked', true)
          await this.close()
          this.set({ status: 'removed' })
          return false
        }
        this.removedDevices.add(item.device)
        await setJson(this.kv, 'removed-devices', [...this.removedDevices])
        return true
      }
    }
  }

  private report (error: unknown) {
    const err = error instanceof Error ? error : new Error(String(error))
    this.deps.onError?.(err)
  }
}

const strip = ({ failed: _failed, ...m }: ChatMessage): ChatMessage => m as ChatMessage

/** Reactions from elsewhere, kept only when well formed. */
const cleanReactions = (value: unknown): Record<string, string[]> | undefined => {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return undefined
  const out: Record<string, string[]> = {}
  for (const [emoji, people] of Object.entries(value as Record<string, unknown>).slice(0, 50)) {
    if (!emoji || emoji.length > 16 || BAD_EMOJI.has(emoji) || notEmoji(emoji) || !Array.isArray(people)) continue
    const kept = people.filter((p): p is string => typeof p === 'string' && /^0[23][0-9a-f]{64}$/i.test(p)).slice(0, 500)
    if (kept.length) out[emoji] = kept
  }
  return out
}

export { utf8, fromUtf8 }
