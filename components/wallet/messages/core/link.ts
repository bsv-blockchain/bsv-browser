/**
 * Linking a new device over a direct, already encrypted link (Copy to phone / Copy to computer,
 * or Link a device), so it arrives with every chat live and its history, without waiting on the
 * server.
 *
 * The new device (the joiner) asks; the device that has the chats (the host, Messenger.linkHost)
 * answers. One request, one reply, which fits the copy channel:
 *
 *   join  → joined   the joiner's new device key; the host's wallet signs its certificate (the
 *                    joiner's wallet may not be open yet), invites it to every chat, and says how
 *                    many history parts there are
 *   pump  → pump     MLS messages both ways (key packages one way, Welcomes and the first chat
 *                    messages the other) until the joiner is in every chat
 *   hist  → hist     one history part (history.ts), newest messages of every chat first
 *   end   → ended    the host goes back to reaching the new device through the server
 *
 * A device never takes another's place in a chat: the joiner is added as its own member. The
 * joiner's chat state lives in memory until its Messages opens and takes it (takePendingJoin),
 * then it's sealed like the rest. If the app closes before that, the device joins the usual way
 * (hello in the lobby) and Your devices can remove the half-made one.
 */
import { PrivateKey } from '@bsv/sdk'
import { GroupMessagingClient, type MessageContent } from '@bsv/group-messaging'
import { DeviceDirectory, proofOfPossession, verifyDescriptor, type DeviceDescriptor } from './device'
import { sealWrapper, wrapperChecksOut, type Wrapper } from './deviceTransport'
import { fromBase64 } from './history'
import { MemoryKv, PrefixedKv, libraryStorage } from './kv'
import { ManagedInvitations } from './managedInvitations'
import { CHAT_ID, KvShelf } from './shelf'

export interface LinkChat { id: string; name?: string; persons: string[]; createdBy: string; createdAt: string; readAt?: string; muted?: boolean; sp?: SpaceCopy }

/** A workspace's or channel's shared state, carried with its chat (spaces.ts checks it on arrival). */
export interface SpaceCopy { x?: unknown; dir?: unknown; links?: unknown; pins?: unknown }

export type LinkRequest =
  | { k: 'join'; w: string; d: string; label: string; at: string; pop: string }
  | { k: 'pump'; out: Wrapper[] }
  | { k: 'hist'; part: number }
  | { k: 'end' }

export type LinkReply =
  | { k: 'joined'; desc: DeviceDescriptor; host: DeviceDescriptor; devices: DeviceDescriptor[]; chats: LinkChat[]; parts: number; removed: string[] }
  | { k: 'pump'; out: Wrapper[]; waiting: number }
  | { k: 'hist'; part: number; z: string }
  | { k: 'ended' }
  | { k: 'error'; reason: string }

/** What the joiner brings to its Messages when it opens. */
export interface PendingJoin {
  w: string
  key: string
  descriptor: DeviceDescriptor
  host: DeviceDescriptor
  /** the chat library's state and the invitation shelf, as stored (not yet sealed) */
  entries: Array<[string, Uint8Array]>
  devices: DeviceDescriptor[]
  chats: LinkChat[]
  /** chats this device is already a member of */
  joined: string[]
  /** chat messages that arrived during the link */
  messages: Array<{ chat: string; device: string; id: string; content: MessageContent }>
  /** history parts (gzipped), in the order they came */
  parts: Uint8Array[]
  /** devices this profile unlinked */
  removed: string[]
  /** what this device still had to send the host when the link ended (sent through the server) */
  unsent: Wrapper[]
}

const pending = new Map<string, PendingJoin>()
/** Kept in memory until this wallet profile's Messages opens on this device. */
export const setPendingJoin = (join: PendingJoin) => { pending.set(join.w, join) }
export const takePendingJoin = (w: string): PendingJoin | undefined => { const join = pending.get(w); pending.delete(w); return join }
export const hasPendingJoin = (w: string): boolean => pending.has(w)

const pendingHistory = new Map<string, Uint8Array[]>()
/** History from a backup, kept until this profile's Messages opens. */
export const setPendingHistory = (w: string, parts: Uint8Array[]) => { pendingHistory.set(w, [...(pendingHistory.get(w) ?? []), ...parts]) }
export const takePendingHistory = (w: string): Uint8Array[] | undefined => { const parts = pendingHistory.get(w); pendingHistory.delete(w); return parts }

export interface JoinProgress { stage: 'joining' | 'history'; chats: number; joined: number; parts: number; got: number }

export interface JoinOptions {
  /** the profile's identity key (from the copy's offer) */
  w: string
  /** "Mac", "iPhone", … */
  label: string
  /** one request to the host, its reply back */
  talk: (request: LinkRequest) => Promise<LinkReply>
  onProgress?: (progress: JoinProgress) => void
  /** how long to keep exchanging before history (ms) */
  joinTimeoutMs?: number
  now?: () => number
}

/** Runs the joiner's side. Resolves with what its Messages should take when it opens. */
export async function joinOverLink (opts: JoinOptions): Promise<PendingJoin> {
  const now = opts.now ?? Date.now
  const key = PrivateKey.fromRandom()
  const d = key.toPublicKey().toString()
  const at = new Date(now()).toISOString()
  const label = opts.label.replace(/[\u0000-\u001f\u007f]/g, '').slice(0, 60)
  const joined = await opts.talk({ k: 'join', w: opts.w, d, label, at, pop: proofOfPossession(key, opts.w, label, at) })
  if (joined.k !== 'joined') throw new Error(joined.k === 'error' ? joined.reason : 'unexpected reply')
  if (joined.desc.d !== d || joined.desc.w !== opts.w || joined.host.w !== opts.w || !(await verifyDescriptor(joined.desc)) || !(await verifyDescriptor(joined.host))) throw new Error('the other device sent a certificate that does not check out')

  const mem = new MemoryKv()
  const directory = new DeviceDirectory(mem)
  await directory.load()
  for (const desc of [joined.desc, joined.host, ...joined.devices.slice(0, 500)]) await directory.learn(desc)

  // The chat library, talking only to the host for now.
  const outbox: Wrapper[] = []
  const handlers = new Set<(from: string, payload: Uint8Array) => void | Promise<void>>()
  const toB64 = (bytes: Uint8Array) => { let s = ''; for (let i = 0; i < bytes.length; i += 0x8000) s += String.fromCharCode(...bytes.subarray(i, i + 0x8000)); return btoa(s) }
  const transport = {
    send: async (recipient: string, payload: Uint8Array) => { outbox.push(sealWrapper(key, joined.desc, recipient, 'mls', toB64(payload), now())) },
    onMessage: (handler: (from: string, payload: Uint8Array) => void | Promise<void>) => { handlers.add(handler); return () => { handlers.delete(handler) } },
    onError: () => () => undefined,
    start: async () => undefined,
    close: async () => undefined,
  }
  const client = await GroupMessagingClient.create({ wallet: key as any, storage: libraryStorage(new PrefixedKv(mem, 'lib/')) as any, transport: transport as any })
  const messages: PendingJoin['messages'] = []
  const failures: string[] = []
  const invitations = new ManagedInvitations(client, new KvShelf(mem), {
    forAnswer: () => { throw new Error('a joining device asks no one') },
    nameFor: () => undefined,
    forWelcome: chatName => { if (!chatName || !CHAT_ID.test(chatName)) throw new Error('not a Messages chat'); return chatName },
  }, failure => { failures.push(failure.reason) })
  const stops = [
    invitations.start(),
    client.on('inviteReceived', event => { if (directory.get(event.peer)?.w === opts.w) void invitations.accept(event.inviteId).catch(error => failures.push(String(error))) }),
    client.on('message', event => { messages.push({ chat: event.chatId, device: event.sender, id: event.messageId, content: event.content }) }),
  ]

  const chatIds = new Set(joined.chats.map(c => c.id))
  const joinedChats = async () => (await client.listGroups()).map(g => g.chatId).filter(id => chatIds.has(id))
  opts.onProgress?.({ stage: 'joining', chats: chatIds.size, joined: 0, parts: joined.parts, got: 0 })
  const deadline = now() + (opts.joinTimeoutMs ?? Math.min(180_000, 20_000 + chatIds.size * 4000))
  let quiet = 0
  try {
    while (now() < deadline && chatIds.size) {
      const reply = await opts.talk({ k: 'pump', out: outbox.splice(0) })
      if (reply.k !== 'pump') throw new Error(reply.k === 'error' ? reply.reason : 'unexpected reply')
      for (const wrapper of reply.out.slice(0, 2000)) {
        if (!wrapper || wrapper.dev?.w !== opts.w || !wrapperChecksOut(wrapper, d, now()) || !(await directory.learn(wrapper.dev))) continue
        if (wrapper.k === 'mls' && typeof wrapper.p === 'string') {
          const bytes = fromBase64(wrapper.p)
          for (const handler of handlers) { try { await handler(wrapper.dev.d, bytes) } catch (error) { failures.push(String(error)) } }
        }
      }
      // Give detached joins a moment to finish before counting.
      await new Promise(resolve => setTimeout(resolve, 50))
      const inChats = (await joinedChats()).length
      opts.onProgress?.({ stage: 'joining', chats: chatIds.size, joined: inChats, parts: joined.parts, got: 0 })
      const idle = !reply.out.length && !outbox.length
      quiet = idle ? quiet + 1 : 0
      if (inChats >= chatIds.size && reply.waiting === 0 && !outbox.length) break
      if (quiet >= 8) break
    }
    // Whatever the library still had to say goes now; anything after this goes through the server.
    if (outbox.length) {
      const reply = await opts.talk({ k: 'pump', out: outbox.splice(0) })
      if (reply.k === 'pump') {
        for (const wrapper of reply.out.slice(0, 2000)) {
          if (!wrapper || wrapper.dev?.w !== opts.w || !wrapperChecksOut(wrapper, d, now()) || !(await directory.learn(wrapper.dev))) continue
          if (wrapper.k === 'mls' && typeof wrapper.p === 'string') {
            const bytes = fromBase64(wrapper.p)
            for (const handler of handlers) { try { await handler(wrapper.dev.d, bytes) } catch (error) { failures.push(String(error)) } }
          }
        }
      }
    }

    const parts: Uint8Array[] = []
    for (let part = 0; part < joined.parts; part++) {
      const reply = await opts.talk({ k: 'hist', part })
      if (reply.k !== 'hist' || reply.part !== part) break
      parts.push(fromBase64(reply.z))
      opts.onProgress?.({ stage: 'history', chats: chatIds.size, joined: chatIds.size, parts: joined.parts, got: part + 1 })
    }
    await opts.talk({ k: 'end' }).catch(() => undefined)

    const inChats = await joinedChats()
    return {
      w: opts.w, key: key.toHex(), descriptor: joined.desc, host: joined.host,
      entries: [...mem.data.entries()].filter(([k]) => !k.startsWith('dir/')),
      devices: directory.all(), chats: joined.chats, joined: inChats, messages, parts,
      removed: Array.isArray(joined.removed) ? joined.removed.filter(x => typeof x === 'string').slice(0, 500) : [],
      unsent: outbox.splice(0),
    }
  } finally {
    for (const stop of stops) { try { stop() } catch { /* gone */ } }
    try { await client.close() } catch { /* closed */ }
  }
}
