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
import { GroupMessagingClient, BroadcastError, type MessageContent } from '@bsv/group-messaging'
import type { DeviceDescriptor, SigningWallet } from './device'
import { DeviceDirectory, loadOrCreateDevice, signDescriptor } from './device'
import { DeviceTransport, type MessageBoxLike, type Wrapper } from './deviceTransport'
import { fromBase64, packPart, planHistory, toBase64, unpackPart, type HistoryPart, type PlanStep } from './history'
import { EncryptedKv, PrefixedKv, deriveStorageKey, fromUtf8, getJson, libraryStorage, setJson, utf8, type Kv } from './kv'
import { takePendingHistory, takePendingJoin, type LinkChat, type LinkReply, type LinkRequest, type PendingJoin } from './link'
import { cleanName, Lobby, type LobbyEntry } from './lobby'
import { newNonce } from './seal'
import { ManagedInvitations } from './managedInvitations'
import { CHAT_ID, KvShelf } from './shelf'
import { Transcript } from './transcript'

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
}

export interface PaymentCard { sats: number; txid?: string; to: string }

export interface ChatMessage {
  id: string
  chat: string
  /** the sending device and its owner */
  device: string
  person: string
  at: string
  own: boolean
  kind: 'text' | 'payment' | 'other'
  body: string
  replyTo?: string
  payment?: PaymentCard
  /** emoji → people who reacted */
  reactions?: Record<string, string[]>
  failed?: boolean
}

export interface ChatSummary extends ChatMeta {
  /** the other people, by wallet identity */
  others: string[]
  unread: number
  last?: ChatMessage
  lastAt: string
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
  chats: ChatSummary[]
  requests: ChatSummary[]
  unread: number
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
  now?: () => number
  onNotify?: (note: { chat: string; person: string; body: string; title?: string }) => void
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

const textOf = (content: MessageContent): string => (typeof content.body === 'string' ? content.body : '').slice(0, 10_000)

// ── The messenger ───────────────────────────────────────────────────────────

export class Messenger {
  private snapshot: MessengerSnapshot = { rev: 0, retentionDays: null, status: 'starting', devices: [], chats: [], requests: [], unread: 0 }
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
  private stops: Array<() => void> = []
  private lobbyTimer: ReturnType<typeof setTimeout> | null = null
  private closed = false
  private emitTimer: ReturnType<typeof setTimeout> | null = null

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
      await this.directory.learn(this.self)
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
      }, failure => this.report(new Error(`${failure.stage} ${failure.chatId}: ${failure.reason}`)), (chat, peer) => { void this.onAdmitted(chat, peer) })
      this.stops.push(this.invitations.start())
      this.stops.push(this.client.on('inviteReceived', event => { void this.onInvite(event.inviteId, event.peer, event.chatName) }))
      this.stops.push(this.client.on('message', event => { void this.onMessage(event.chatId, event.sender, event.messageId, event.content) }))
      this.stops.push(this.client.on('membership', event => { void this.onMembership(event.chatId, event.added, event.removed) }))
      this.stops.push(this.transport.onError(error => this.report(error)))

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
  }

  /** Faster checks while the person is looking at Messages; slower otherwise. */
  setActive (active: boolean) {
    if (!this.transport) return
    this.transport.intervalMs = active ? 3000 : 15_000
    this.lobbyIntervalMs = active ? 8000 : 45_000
    if (active) { void this.transport.poke(); this.scheduleLobby(0) }
  }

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
    this.emitTimer = setTimeout(() => {
      this.emitTimer = null
      const me = this.self?.w
      const summaries: ChatSummary[] = [...this.chats.values()].filter(c => c.state !== 'left' && c.state !== 'declined').map(meta => {
        const totals = this.transcript?.totals(meta.id) ?? { unread: 0, count: 0 }
        const last = totals.last as unknown as ChatMessage | undefined
        const unread = meta.muted && meta.state !== 'request' ? 0 : totals.unread
        return { ...meta, others: meta.persons.filter(p => p !== me), unread, last, lastAt: last?.at ?? meta.createdAt }
      }).sort((a, b) => b.lastAt.localeCompare(a.lastAt))
      const chats = summaries.filter(c => c.state !== 'request')
      const requests = summaries.filter(c => c.state === 'request')
      this.set({
        devices: this.directory ? this.directory.devicesOf(me).filter(d => !this.removedDevices.has(d.d)) : [],
        chats, requests,
        unread: chats.reduce((n, c) => n + (c.muted ? 0 : c.unread), 0) + requests.length,
        incoming: this.incomingSummary(),
        rev: this.snapshot.rev + 1,
      })
    }, 30)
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
    return this.transcript.loadedOf(chat)
  }
  private loading = new Set<string>()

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
  }

  private async saveChat (meta: ChatMeta) {
    this.chats.set(meta.id, meta)
    await setJson(this.kv, `chat/${meta.id}`, meta)
    this.recompute()
  }

  private async putMessage (m: ChatMessage) {
    await this.transcript.put(m, this.chats.get(m.chat)?.readAt)
    this.recompute()
  }

  // ── Starting and answering chats ──────────────────────────────────────────

  /** Starts a chat with these people (by wallet identity). Returns its id at once; they're asked in the background. */
  async startChat (persons: string[], name?: string): Promise<string> {
    const me = this.self.w
    const others = [...new Set(persons.filter(p => p !== me))]
    if (!others.length) throw new Error('Pick someone to message')
    // A one-to-one chat that already exists is reopened.
    if (others.length === 1 && !name) {
      const existing = [...this.chats.values()].find(c => c.state !== 'left' && c.state !== 'declined' && c.persons.length === 2 && c.persons.includes(others[0]))
      if (existing) return existing.id
    }
    const id = newChatId(this.deps.random)
    const meta: ChatMeta = { id, name: name?.trim() || undefined, persons: [me, ...others], createdBy: me, state: 'waiting', createdAt: new Date(this.now()).toISOString(), inviter: this.self.d, readAt: new Date(this.now()).toISOString(), asked: others }
    await this.saveChat(meta)
    const item = { kind: 'request' as const, chat: id, name: meta.name, persons: meta.persons }
    await Promise.all([...others, me].map(person => this.lobby.post(person, item).catch(error => this.report(error))))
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
    await this.saveChat({ ...meta, state: 'declined' })
    await this.lobby.post(this.self.w, { kind: 'declined', chat }).catch(error => this.report(error))
  }

  private async join (meta: ChatMeta) {
    await this.saveChat({ ...meta, state: 'joining' })
    if (meta.inviter) await this.transport.sendApp(meta.inviter, { kind: 'join-me', chat: meta.id }).catch(error => this.report(error))
    // An invitation that arrived before the request was accepted (from whoever asked, or my own devices).
    for (const invite of await this.client.invites.list('inbound')) {
      if (invite.kind !== 'keyPackageRequest' || invite.chatName !== meta.id) continue
      if (invite.peer === meta.inviter || this.directory.get(invite.peer)?.w === this.self.w) await this.acceptInvite(invite.inviteId)
    }
  }

  private async acceptInvite (inviteId: string) {
    try { await this.invitations.accept(inviteId) } catch (error) { this.report(error) }
  }

  private async onInvite (inviteId: string, peer: string, chatName?: string) {
    const from = this.directory.get(peer)
    if (!from || this.removedDevices.has(peer)) return
    // My own devices: always. Someone else: only the device that asked me, into a chat I accepted.
    if (from.w === this.self.w) return this.acceptInvite(inviteId)
    const meta = chatName ? this.chats.get(chatName) : undefined
    if (meta && peer === meta.inviter && (meta.state === 'joining' || meta.state === 'active' || meta.state === 'waiting')) return this.acceptInvite(inviteId)
    // Not for a chat waiting on it: turn it down rather than keep it.
    if (meta && meta.state !== 'request') await this.client.invites.decline(inviteId).catch(() => undefined)
  }

  private async onApp (from: DeviceDescriptor, data: unknown) {
    const x = data as { kind?: string; chat?: string; part?: number; of?: number; tid?: string; meta?: Partial<ChatMeta>; messages?: ChatMessage[]; z?: string; parts?: number[] }
    if (!x || typeof x.kind !== 'string' || typeof x.chat !== 'string' || !CHAT_ID.test(x.chat)) return
    if (x.kind === 'join-me') {
      // My own devices, or someone this profile asked into the chat.
      const meta = this.chats.get(x.chat)
      if (!meta || meta.state === 'left' || meta.state === 'declined') return
      if (from.w !== this.self.w && !((meta.asked ?? []).includes(from.w) && meta.persons.includes(from.w))) return
      await this.invite(x.chat, from.d)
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
    await this.saveChat({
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
    })
    const messages: ChatMessage[] = []
    for (const m of part.messages.slice(0, 5000)) {
      if (!m || typeof m.id !== 'string' || m.id.length > 200 || typeof m.at !== 'string' || !ISO.test(m.at) || typeof m.body !== 'string' || typeof m.person !== 'string') continue
      messages.push({ ...m, body: m.body.slice(0, 10_000), chat, own: m.person === this.self.w, failed: false, reactions: cleanReactions(m.reactions) })
    }
    await this.transcript.putMany(chat, messages, readAt)
    this.recompute()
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
  private async invite (chat: string, device: string) {
    const key = `${chat}|${device}`
    if (this.now() - (this.invitedAt.get(key) ?? 0) < 10 * 60_000) return
    this.invitedAt.set(key, this.now())
    try {
      const group = await this.client.getGroup(chat)
      if (group && (await group.info()).members.some(m => m.identityKey === device)) return
      const inviteId = await this.client.invites.send(device, { chatName: chat })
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
    if (meta && meta.state !== 'active') await this.saveChat({ ...meta, state: 'active' })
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
      await group.sendContent({ v: 1, type: 'bsv.devices', body: '', extra: { devices, name: meta?.name ?? null, persons: meta?.persons ?? [] } })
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
    return { name: meta.name, persons: meta.persons, createdBy: meta.createdBy, createdAt: meta.createdAt, readAt: meta.readAt, muted: meta.muted, state: meta.state }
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
            chats.push({ id: meta.id, name: meta.name, persons: meta.persons, createdBy: meta.createdBy, createdAt: meta.createdAt, readAt: meta.readAt, muted: meta.muted })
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
      await this.saveChat({
        id: chat.id, name: chat.name, persons: chat.persons, createdBy: chat.createdBy, createdAt: chat.createdAt, readAt: chat.readAt, muted: chat.muted,
        ...existing,
        state: joined.has(chat.id) ? 'active' : (existing?.state ?? 'waiting'),
        inviter: join.host.d,
      })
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

  async send (chat: string, body: string, replyTo?: string): Promise<void> {
    const text = body.trim()
    if (!text) return
    await this.sendContent(chat, replyTo ? { v: 1, type: 'reply', body: text, replyTo } : { v: 1, type: 'text', body: text })
  }

  async sendPayment (chat: string, card: PaymentCard, body: string): Promise<void> {
    await this.sendContent(chat, { v: 1, type: 'bsv.payment', body, extra: { sats: card.sats, txid: card.txid ?? null, to: card.to } })
  }

  async react (chat: string, messageId: string, emoji: string): Promise<void> {
    const group = await this.client.getGroup(chat)
    if (!group) throw new Error('This chat is still being set up')
    await group.sendReaction({ reference: messageId, content: emoji })
    await this.applyReaction(chat, messageId, emoji, this.self.w)
  }

  private async sendContent (chat: string, content: MessageContent) {
    const group = await this.client.getGroup(chat)
    if (!group) throw new Error('This chat is still being set up')
    let id: string
    let failed = false
    try {
      id = await group.sendContent(content)
    } catch (error) {
      // The group moved on anyway: record it, mark it, and try the delivery again.
      if (error instanceof BroadcastError && (error as any).messageId) {
        id = (error as any).messageId
        failed = true
        void this.client.retryDelivery(error).then(async () => {
          if (await this.transcript.update(chat, id, m => ({ ...m, failed: false }))) this.recompute()
        }).catch(() => undefined)
      } else throw error
    }
    await this.putMessage(this.toMessage(chat, this.self.d, id, content, failed))
    const meta = this.chats.get(chat)
    if (meta) {
      const readAt = new Date(this.now()).toISOString()
      await this.saveChat({ ...meta, readAt })
      await this.transcript.markRead(chat, readAt)
    }
  }

  private toMessage (chat: string, device: string, id: string, content: MessageContent, failed = false): ChatMessage {
    const person = this.directory.get(device)?.w ?? device
    const extra = (content.extra ?? {}) as Record<string, unknown>
    const payment = content.type === 'bsv.payment' && typeof extra.sats === 'number' && typeof extra.to === 'string'
      ? { sats: Math.max(0, Math.floor(extra.sats)), txid: typeof extra.txid === 'string' ? extra.txid : undefined, to: extra.to }
      : undefined
    return {
      id, chat, device, person, at: new Date(this.now()).toISOString(), own: person === this.self.w,
      kind: payment ? 'payment' : content.type === 'text' || content.type === 'reply' || content.type === 'markdown' ? 'text' : 'other',
      body: textOf(content), ...(content.replyTo ? { replyTo: content.replyTo } : {}), ...(payment ? { payment } : {}), ...(failed ? { failed } : {}),
    }
  }

  private async applyReaction (chat: string, messageId: string, emoji: string, person: string, removed = false) {
    if (!emoji || emoji.length > 16 || BAD_EMOJI.has(emoji)) return
    const changed = await this.transcript.update(chat, messageId, target => {
      const reactions: Record<string, string[]> = { ...(target.reactions ?? {}) }
      const people = new Set(Object.prototype.hasOwnProperty.call(reactions, emoji) ? reactions[emoji] : [])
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
      for (const d of Array.isArray(extra.devices) ? extra.devices.slice(0, 200) : []) await this.directory.learn(d)
      const persons = Array.isArray(extra.persons) ? extra.persons.filter((p): p is string => typeof p === 'string' && /^0[23][0-9a-f]{64}$/i.test(p)) : []
      const name = typeof extra.name === 'string' ? cleanName(extra.name) || undefined : undefined
      const base: ChatMeta = meta ?? { id: chat, persons: [this.self.w], createdBy: from?.w ?? this.self.w, state: 'active', createdAt: new Date(this.now()).toISOString() }
      await this.saveChat({ ...base, state: base.state === 'joining' || base.state === 'waiting' ? 'active' : base.state, name: base.name ?? name, persons: [...new Set([...base.persons, ...persons, ...(from ? [from.w] : [])])] })
      void this.syncSiblings()
      return
    }
    if (content.type === 'bsv.left' && from) {
      if (meta) await this.saveChat({ ...meta, persons: meta.persons.filter(p => p !== from.w), ...(meta.asked ? { asked: meta.asked.filter(p => p !== from.w) } : {}) })
      await this.removePersonDevices(chat, from.w)
      return
    }
    if (content.type === 'reaction' && content.reaction && from) {
      await this.applyReaction(chat, content.reaction.reference, content.reaction.content, from.w, content.reaction.action === 'removed')
      return
    }
    if (content.type === 'readReceipt') return
    if (meta && (meta.state === 'joining' || meta.state === 'waiting')) await this.saveChat({ ...meta, state: 'active' })
    const message = this.toMessage(chat, device, messageId, content)
    await this.putMessage(message)
    if (!message.own && !this.chats.get(chat)?.muted) this.deps.onNotify?.({ chat, person: message.person, body: message.body, title: this.chats.get(chat)?.name })
  }

  private async onMembership (chat: string, added: string[], removed: string[]) {
    // I was removed (my device unlinked, or I left on another device): this chat is over here.
    if (removed.includes(this.self.d)) {
      const meta = this.chats.get(chat)
      if (meta) await this.saveChat({ ...meta, state: 'left' })
      try { await (await this.client.getGroup(chat))?.delete() } catch { /* already gone */ }
      return
    }
    const meta = this.chats.get(chat)
    if (!meta) {
      // Joined from a Welcome before any description arrived: a placeholder until `bsv.devices`.
      await this.saveChat({ id: chat, persons: [this.self.w], createdBy: this.self.w, state: 'active', createdAt: new Date(this.now()).toISOString() })
    } else if (meta.state === 'joining' || meta.state === 'waiting') {
      await this.saveChat({ ...meta, state: 'active' })
    }
    if (added.length || removed.length) this.recompute()
  }

  async markRead (chat: string) {
    const meta = this.chats.get(chat)
    if (!meta) return
    const readAt = new Date(this.now()).toISOString()
    await this.saveChat({ ...meta, readAt })
    await this.transcript.markRead(chat, readAt)
    this.recompute()
  }

  async setMuted (chat: string, muted: boolean) {
    const meta = this.chats.get(chat)
    if (meta) await this.saveChat({ ...meta, muted })
  }

  async rename (chat: string, name: string) {
    const meta = this.chats.get(chat)
    if (!meta) return
    await this.saveChat({ ...meta, name: name.trim().slice(0, 80) || undefined })
    await this.shareDevices(chat)
  }

  /** Ask more people into a chat (a group). */
  async addPeople (chat: string, persons: string[]) {
    const meta = this.chats.get(chat)
    if (!meta) return
    const fresh = persons.filter(p => !meta.persons.includes(p))
    if (!fresh.length) return
    const updated = { ...meta, persons: [...meta.persons, ...fresh], inviter: this.self.d, asked: [...new Set([...(meta.asked ?? []), ...fresh])] }
    await this.saveChat(updated)
    const item = { kind: 'request' as const, chat, name: updated.name, persons: updated.persons }
    await Promise.all(fresh.map(person => this.lobby.post(person, item).catch(error => this.report(error))))
  }

  /** Leave on every device of this profile. */
  async leave (chat: string) {
    const meta = this.chats.get(chat)
    if (!meta) return
    try {
      const group = await this.client.getGroup(chat)
      if (group) {
        await group.sendContent({ v: 1, type: 'bsv.left', body: '' }).catch(() => undefined)
        await group.delete()
      }
    } catch (error) { this.report(error) }
    await this.saveChat({ ...meta, state: 'left' })
    await this.lobby.post(this.self.w, { kind: 'left', chat }).catch(error => this.report(error))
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
    const mine = this.directory.devicesOf(this.self.w)
    const wanted = mine.filter(d => !this.removedDevices.has(d.d))
    for (const group of await this.client.listGroups()) {
      try {
        const info = await group.info()
        const members = info.members.map(m => m.identityKey)
        const myMembers = members.filter(d => this.directory.get(d)?.w === this.self.w && !this.removedDevices.has(d)).sort()
        if (myMembers[0] !== this.self.d) continue
        for (const sibling of wanted) if (!members.includes(sibling.d)) await this.invite(info.chatId, sibling.d)
        const unlinked = members.filter(d => this.removedDevices.has(d))
        if (unlinked.length) await group.removeMembers(unlinked)
      } catch (error) { this.report(error) }
    }
  }

  /** Someone left: the lowest-keyed remaining device removes all of that person's devices. */
  private async removePersonDevices (chat: string, person: string) {
    try {
      const group = await this.client.getGroup(chat)
      if (!group) return
      const members = (await group.info()).members.map(m => m.identityKey)
      const theirs = members.filter(d => this.directory.get(d)?.w === person)
      const remaining = members.filter(d => !theirs.includes(d)).sort()
      if (theirs.length && remaining[0] === this.self.d) await group.removeMembers(theirs)
    } catch (error) { this.report(error) }
  }

  // ── The lobby ─────────────────────────────────────────────────────────────

  private scheduleLobby (ms: number) {
    if (this.closed) return
    if (this.lobbyTimer) clearTimeout(this.lobbyTimer)
    this.lobbyTimer = setTimeout(() => { void this.readLobby().finally(() => this.scheduleLobby(this.lobbyIntervalMs)) }, ms)
  }

  private reading: Promise<void> | null = null
  private readLobby (): Promise<void> {
    if (!this.lobby) return Promise.resolve()
    if (this.reading) return this.reading
    this.reading = (async () => {
      let entries: LobbyEntry[] = []
      try { entries = await this.lobby.read() } catch (error) { this.report(error); return }
      let siblings = false
      for (const entry of entries) {
        try { if (await this.onLobby(entry)) siblings = true } catch (error) { this.report(error) }
      }
      if (siblings) await this.syncSiblings()
      if (this.receiving.size) await this.resumeHistory()
    })().finally(() => { this.reading = null })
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
        // Someone else can't change a chat this profile already knows (who's in it, who asked).
        if (existing && existing.state !== 'declined') return false
        const meta: ChatMeta = { id: item.chat, name: item.name, persons: item.persons, createdBy: from.w, state: 'request', createdAt: new Date(this.now()).toISOString(), inviter: from.d }
        if (this.deps.isContact(from.w)) { await this.join(meta); return false }
        // Strangers: a few waiting requests per person; when the list is full the oldest goes.
        const waiting = [...this.chats.values()].filter(c => c.state === 'request' && !this.deps.isContact(c.createdBy)).sort((a, b) => a.createdAt.localeCompare(b.createdAt))
        if (waiting.filter(c => c.createdBy === from.w).length >= MAX_REQUESTS_FROM_ONE) return false
        if (waiting.length >= MAX_REQUESTS) {
          const oldest = waiting[0]
          this.chats.delete(oldest.id)
          await this.kv.delete(`chat/${oldest.id}`)
        }
        await this.saveChat(meta)
        this.deps.onNotify?.({ chat: meta.id, person: from.w, body: '', title: meta.name })
        return false
      }
      case 'accepted': {
        const meta = this.chats.get(item.chat)
        if (mine && meta?.state === 'request') await this.join(meta)
        return false
      }
      case 'declined': {
        const meta = this.chats.get(item.chat)
        if (mine && meta?.state === 'request') await this.saveChat({ ...meta, state: 'declined' })
        return false
      }
      case 'left': {
        const meta = this.chats.get(item.chat)
        if (mine && meta && meta.state !== 'left') {
          try { await (await this.client.getGroup(item.chat))?.delete() } catch { /* already gone */ }
          await this.saveChat({ ...meta, state: 'left' })
        }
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
    if (!emoji || emoji.length > 16 || BAD_EMOJI.has(emoji) || !Array.isArray(people)) continue
    const kept = people.filter((p): p is string => typeof p === 'string' && /^0[23][0-9a-f]{64}$/i.test(p)).slice(0, 500)
    if (kept.length) out[emoji] = kept
  }
  return out
}

export { utf8, fromUtf8 }
