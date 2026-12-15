/**
 * The lobby: one inbox per person that all their devices read and none empties (device.ts).
 *
 * What goes there is about the person, not one device:
 * - `hello`: a device announcing itself to its owner's other devices (linking, history).
 * - `request`: someone asks this person to chat (all their devices see it; any can answer).
 * - `accepted` / `declined`: one device answered a request; its siblings follow.
 * - `left`: this person left a chat on one device; the others leave too.
 * - `removed`: a device was unlinked; its siblings remove it from their chats, and it stops.
 *
 * Each device remembers what it has handled. Entries older than `KEEP_DAYS` are acknowledged
 * (removed from the server) by whichever device sees them first; by then every device that was
 * going to has read them.
 */
import type { PrivateKey } from '@bsv/sdk'
import type { DeviceDescriptor, DeviceDirectory } from './device'
import { LOBBY_BOX } from './device'
import type { Kv } from './kv'
import { getJson, setJson } from './kv'
import type { MessageBoxLike } from './deviceTransport'
import { parseBody, messageTime } from './deviceTransport'
import { freshTime, newNonce, NOTE_MAX_SKEW_MS, sha256Hex, signParts, verifyParts } from './seal'

export const KEEP_DAYS = 30

/**
 * A chat or person name as shown: no control characters, direction overrides or invisible
 * characters, at most 80 characters. Joiners (U+200C, U+200D) stay, for emoji and scripts that use
 * them, but a name of nothing else is no name.
 */
export const cleanName = (name: string): string => {
  const kept = name.replace(/[\u0000-\u001f\u007f\u061c\u115f\u1160\u200b\u200e\u200f\u202a-\u202e\u2060-\u2064\u2066-\u2069\u3164\ufeff\uffa0]/g, '').trim().slice(0, 80)
  return kept.replace(/[\u200c\u200d\s]/g, '') ? kept : ''
}

export type LobbyItem =
  | { kind: 'hello' }
  | { kind: 'request'; chat: string; name?: string; persons: string[]; space?: RequestSpace; who?: string }
  /** "let me into this workspace": someone with an invite link (`t` is its secret) */
  | { kind: 'knock'; chat: string; t: string; who?: string }
  | { kind: 'accepted'; chat: string }
  | { kind: 'declined'; chat: string }
  | { kind: 'left'; chat: string }
  /** to this profile's other devices: a workspace it deleted (left already): wipe what's kept of it */
  | { kind: 'forget'; chat: string }
  /** to this profile's other devices: a knock answered here (they stop showing it) */
  | { kind: 'knock-done'; chat: string; person: string }
  | { kind: 'removed'; device: string }

/** What a request asks into, when it isn't a DM: a workspace, or a channel of one. */
export interface RequestSpace { kind: 'workspace' | 'channel'; ws?: string; private?: boolean }

export interface LobbyEntry { id: string; from: DeviceDescriptor; item: LobbyItem; at: string }

const ITEM_KINDS = new Set(['hello', 'request', 'knock', 'accepted', 'declined', 'left', 'forget', 'knock-done', 'removed'])
const CHAT_UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/
const HEX66 = /^0[23][0-9a-f]{64}$/i

/** A lobby item from the wire, checked field by field; anything malformed is null. */
export function sanitizeItem (value: unknown): LobbyItem | null {
  const x = value as Record<string, any>
  if (!x || typeof x !== 'object' || !ITEM_KINDS.has(x.kind)) return null
  const chat = typeof x.chat === 'string' && CHAT_UUID.test(x.chat) ? x.chat : null
  switch (x.kind) {
    case 'hello': return { kind: 'hello' }
    case 'request': {
      if (!chat || !Array.isArray(x.persons)) return null
      const persons = x.persons.filter((p: unknown) => typeof p === 'string' && HEX66.test(p)).slice(0, 64)
      if (!persons.length) return null
      const name = typeof x.name === 'string' ? cleanName(x.name) : ''
      const sp = x.space as Record<string, unknown> | undefined
      let space: RequestSpace | undefined
      if (sp && typeof sp === 'object' && (sp.kind === 'workspace' || sp.kind === 'channel')) {
        if (sp.kind === 'channel' && !(typeof sp.ws === 'string' && CHAT_UUID.test(sp.ws))) return null
        space = { kind: sp.kind, ...(sp.kind === 'channel' ? { ws: sp.ws as string, ...(sp.private ? { private: true } : {}) } : {}) }
      }
      const who = typeof x.who === 'string' ? cleanName(x.who).slice(0, 40) : ''
      return { kind: 'request', chat, persons, ...(name ? { name } : {}), ...(space ? { space } : {}), ...(who ? { who } : {}) }
    }
    case 'knock': {
      if (!chat || typeof x.t !== 'string' || !/^[0-9a-f]{32,64}$/.test(x.t)) return null
      const who = typeof x.who === 'string' ? cleanName(x.who).slice(0, 40) : ''
      return { kind: 'knock', chat, t: x.t, ...(who ? { who } : {}) }
    }
    case 'accepted': case 'declined': case 'left': case 'forget': return chat ? { kind: x.kind, chat } : null
    case 'knock-done': return chat && typeof x.person === 'string' && HEX66.test(x.person) ? { kind: 'knock-done', chat, person: x.person } : null
    case 'removed': return typeof x.device === 'string' && HEX66.test(x.device) ? { kind: 'removed', device: x.device } : null
  }
  return null
}

const lobbyParts = (to: string, item: string, ts: number, n: string): string[] => ['bsv-browser/messages/lobby/v1', to, sha256Hex(item), String(ts), n]

export class Lobby {
  private seen: Set<string> | null = null
  /** nonces handled (with their time), so an old entry re-posted under a new id isn't taken again */
  private nonces: Map<string, number> | null = null
  /** changed since last written (cleared only once the write succeeds, so a failed one is tried again) */
  private seenChanged = false
  private noncesChanged = false

  constructor (
    private readonly mb: MessageBoxLike,
    private readonly self: DeviceDescriptor,
    private readonly key: PrivateKey,
    private readonly directory: DeviceDirectory,
    private readonly kv: Kv,
    private readonly now: () => number = Date.now,
    /** devices unlinked by their owner: nothing from them is taken */
    private readonly isRemoved: (device: string) => boolean = () => false,
  ) {}

  /** Puts `item` in `person`'s lobby (their own devices, or yours with your own key), signed by this device. */
  async post (person: string, item: LobbyItem): Promise<void> {
    const i = JSON.stringify(item)
    const ts = this.now()
    const n = newNonce()
    const body = { v: 1, dev: this.self, i, to: person, ts, n, sig: signParts(this.key, lobbyParts(person, i, ts, n)) }
    await this.mb.sendMessage({ recipient: person, messageBox: LOBBY_BOX, body: JSON.stringify(body) })
  }

  /** New entries since the last read, oldest first. Each is returned once per device. */
  async read (): Promise<LobbyEntry[]> {
    if (!this.seen) this.seen = new Set(await getJson<string[]>(this.kv, 'lobby-seen') ?? [])
    if (!this.nonces) this.nonces = new Map(await getJson<Array<[string, number]>>(this.kv, 'lobby-nonces') ?? [])
    const messages = await this.mb.listMessages({ messageBox: LOBBY_BOX, acceptPayments: false })
    messages.sort((a, b) => messageTime(a) - messageTime(b))
    const fresh: LobbyEntry[] = []
    const stale: string[] = []
    const now = this.now()
    // Each list is written back only when it changed (most reads change neither).
    for (const message of messages) {
      // Handled already and, by the server's time, not old yet: nothing to read in it.
      const serverTs = messageTime(message)
      if (serverTs && now - serverTs <= KEEP_DAYS * 86_400_000 && this.seen.has(message.messageId)) continue
      const body = parseBody(message.body) as { v?: number; dev?: DeviceDescriptor; i?: unknown; to?: unknown; ts?: unknown; n?: unknown; sig?: unknown } | undefined
      // Old entries are cleared from the server: by the server's time when it gives one.
      const ts = serverTs || (typeof body?.ts === 'number' ? body.ts : 0)
      if (!ts || now - ts > KEEP_DAYS * 86_400_000) { stale.push(message.messageId); continue }
      if (this.seen.has(message.messageId)) continue
      // Junk that can never check out is cleared too (anyone could post it).
      const junk = () => { this.seen!.add(message.messageId); this.seenChanged = true; stale.push(message.messageId) }
      if (!body || body.v !== 1 || !body.dev || body.dev.w !== message.sender || body.to !== this.self.w) { junk(); continue }
      if (typeof body.i !== 'string' || body.i.length > 64 * 1024 || typeof body.n !== 'string' || !/^[0-9a-f]{32}$/.test(body.n) || typeof body.ts !== 'number') { junk(); continue }
      // Dated in the future (a clock is off): left for a later read.
      if (body.ts >= now + NOTE_MAX_SKEW_MS) continue
      this.seen.add(message.messageId)
      this.seenChanged = true
      if (!freshTime(body.ts, now) || this.nonces.has(body.n) || this.isRemoved(body.dev.d)) continue
      let raw: unknown
      try { raw = JSON.parse(body.i) } catch { junk(); continue }
      const item = sanitizeItem(raw)
      // A kind this version doesn't know, signed by one of my own devices: a newer app's note for its
      // siblings. Left on the server (it expires) so a newer sibling reads it; strangers' junk still goes.
      const unknownKind = (raw as { kind?: unknown } | null)?.kind
      if (!item && body.dev.w === this.self.w && typeof unknownKind === 'string' && !ITEM_KINDS.has(unknownKind) && verifyParts(body.dev.d, lobbyParts(this.self.w, body.i, body.ts, body.n), body.sig)) continue
      // From the person's own devices only, except a request or a knock (which come from whoever asks).
      if (!item || (item.kind !== 'request' && item.kind !== 'knock' && body.dev.w !== this.self.w)) { junk(); continue }
      if (!verifyParts(body.dev.d, lobbyParts(this.self.w, body.i, body.ts, body.n), body.sig)) { junk(); continue }
      if (!(await this.directory.learn(body.dev, true))) { junk(); continue }
      this.nonces.set(body.n, body.ts as number)
      this.noncesChanged = true
      fresh.push({ id: message.messageId, from: body.dev, item, at: new Date(body.ts as number).toISOString() })
    }
    // Keep the memory bounded: what the server no longer holds needn't be remembered.
    const onServer = new Set(messages.map(m => m.messageId))
    for (const id of [...this.seen]) if (!onServer.has(id)) { this.seen.delete(id); this.seenChanged = true }
    for (const [n, at] of this.nonces) if (now - at > KEEP_DAYS * 86_400_000) { this.nonces.delete(n); this.noncesChanged = true }
    if (this.seenChanged) { await setJson(this.kv, 'lobby-seen', [...this.seen]); this.seenChanged = false }
    if (this.noncesChanged) { await setJson(this.kv, 'lobby-nonces', [...this.nonces]); this.noncesChanged = false }
    if (stale.length) { try { await this.mb.acknowledgeMessage({ messageIds: stale }) } catch { /* next time */ } }
    return fresh
  }
}
