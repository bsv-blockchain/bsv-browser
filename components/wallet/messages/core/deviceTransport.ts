/**
 * How Messages reaches devices over MessageBox (device.ts explains linked devices).
 *
 * The chat library addresses members by their device key; MessageBox addresses people by their
 * identity key. This backend joins the two: a message for device D goes to D's owner W, into D's
 * own inbox (`inboxFor(D)`). Every message carries the sending device's descriptor, and is taken
 * only when the descriptor's certificate checks out and its owner is the sender MessageBox
 * authenticated, so one person can't speak as another's device.
 *
 * Two kinds travel here: the chat library's own bytes (`mls`, handed to it as from the device),
 * and Messages' device-to-device notes (`app`: "add me to this chat", history for a newly linked
 * device), handed to `onApp`.
 *
 * Messages are acknowledged (removed from the server) once handled, in one call per poll. Checks
 * run every `intervalMs` (0: paused), every second while a reply is expected (`hurry`), at once on
 * `poke()`, and, when the MessageBox offers push (`listen`), as soon as a message arrives.
 *
 * The nonces of notes already handled are kept by the day of the note (`seen-notes/<day>`), so a
 * poll writes only today's list, not a month of them; a day's list goes once it's too old to matter.
 */
import type { PrivateKey } from '@bsv/sdk'
import type { DeviceDescriptor, DeviceDirectory } from './device'
import { inboxFor, verifyDescriptor } from './device'
import type { Kv } from './kv'
import { getJson, setJson } from './kv'
import { freshTime, NOTE_MAX_AGE_MS, NOTE_MAX_SKEW_MS, newNonce, sha256Hex, signParts, verifyParts } from './seal'

const MAX_MLS_CHARS = 2 * 1024 * 1024
const MAX_NOTE_CHARS = 64 * 1024
const MAX_OWN_NOTE_CHARS = 24 * 1024 * 1024

export interface MessageBoxLike {
  sendMessage: (args: { recipient: string; messageBox: string; body: string }) => Promise<unknown>
  listMessages: (args: { messageBox: string; acceptPayments?: boolean }) => Promise<Array<{ messageId: string; sender: string; created_at?: string; createdAt?: string; updatedAt?: string; body: string | Record<string, unknown> }>>
  acknowledgeMessage: (args: { messageIds: string[] }) => Promise<unknown>
  /**
   * Push, when offered (mailbox.ts): `onArrival` runs as a message reaches this box. Only a
   * doorbell: the poll still reads it, in order, checked and acknowledged.
   */
  listen?: (messageBox: string, onArrival: () => void) => Promise<void>
  /** True while pushes are arriving, so checks can be a slow fallback. */
  isLive?: () => boolean
  /** Called when pushes start or stop arriving. Returns an unsubscribe. */
  onLiveChange?: (listener: () => void) => () => void
  /** Ends the push connection. */
  close?: () => Promise<void>
}

/** While a reply is expected: check this often. */
const FAST_MS = 1000
/** Acknowledged in one call, up to the server's limit. */
const ACK_BATCH = 1000

/** When the server stored a message, in ms. Servers name the field created_at or createdAt; unknown counts as 0 (oldest). */
export const messageTime = (m: { created_at?: string; createdAt?: string; updatedAt?: string }): number => {
  const t = Date.parse(m.created_at ?? m.createdAt ?? m.updatedAt ?? '')
  return Number.isFinite(t) ? t : 0
}

/**
 * What travels between devices: the sender's certificate, and an MLS message (`p`, base64) or an
 * app note (`a`, JSON). Signed by the sending device over where it was going (`box`), when (`ts`)
 * and a nonce (`n`).
 */
export interface Wrapper { v: 1; dev: DeviceDescriptor; k: 'mls' | 'app'; p?: string; a?: string; box: string; ts: number; n: string; sig: string }

const noteParts = (w: Pick<Wrapper, 'box' | 'k' | 'p' | 'a' | 'ts' | 'n'>): string[] =>
  ['bsv-browser/messages/note/v1', w.box, w.k, sha256Hex((w.k === 'mls' ? w.p : w.a) ?? ''), String(w.ts), w.n]

/** True when `wrapper` is a well-formed, recent note signed by its device for `self`'s inbox (the certificate is checked separately). */
export function wrapperChecksOut (wrapper: Wrapper, self: string, now: number): boolean {
  if (!wrapper || wrapper.v !== 1 || !wrapper.dev || wrapper.box !== inboxFor(self)) return false
  if (!freshTime(wrapper.ts, now) || typeof wrapper.n !== 'string' || !/^[0-9a-f]{32}$/.test(wrapper.n)) return false
  return verifyParts(wrapper.dev.d, noteParts(wrapper), wrapper.sig)
}

/** A signed wrapper from `dev` (whose key is `key`) for device `recipient`. */
export function sealWrapper (key: PrivateKey, dev: DeviceDescriptor, recipient: string, k: 'mls' | 'app', body: string, now: number = Date.now()): Wrapper {
  const unsigned = { v: 1 as const, dev, k, ...(k === 'mls' ? { p: body } : { a: body }), box: inboxFor(recipient), ts: now, n: newNonce() }
  return { ...unsigned, sig: signParts(key, noteParts(unsigned)) }
}

const toBase64 = (bytes: Uint8Array): string => {
  let s = ''
  for (let i = 0; i < bytes.length; i += 0x8000) s += String.fromCharCode(...bytes.subarray(i, i + 0x8000))
  return btoa(s)
}
const fromBase64 = (text: string): Uint8Array => Uint8Array.from(atob(text), c => c.charCodeAt(0))

const DAY_MS = 86_400_000
const SEEN_PREFIX = 'seen-notes/'
/** The first format: every nonce in one list, rewritten on every poll. Moved into days once. */
const SEEN_LEGACY = 'seen-notes'
const dayOf = (ts: number): number => Math.floor(ts / DAY_MS)

export const parseBody = (body: unknown): unknown => {
  if (typeof body === 'string') { try { return JSON.parse(body) } catch { return undefined } }
  return body
}

export class DeviceTransport {
  private handlers = new Set<(from: string, payload: Uint8Array) => void | Promise<void>>()
  private errorHandlers = new Set<(error: Error) => void>()
  private timer: ReturnType<typeof setTimeout> | null = null
  private polling: Promise<void> | null = null
  /** asked to check while a check ran (a push, a poke): check once more after it */
  private pollAgain = false
  /** checks every FAST_MS until then */
  private fastUntil = 0
  private closed = false
  /** Devices reached directly (over a copy link) instead of through the server. */
  private routes = new Map<string, (wrapper: Wrapper) => void>()
  intervalMs: number

  /** nonces of notes already handled (with their time), by the note's day, so a note can't be played twice */
  private seen: Map<number, Map<string, number>> | null = null
  private seenLoading: Promise<void> | null = null
  /** days whose list changed since the last save */
  private seenDirty = new Set<number>()

  constructor (
    private readonly mb: MessageBoxLike,
    private readonly self: DeviceDescriptor,
    private readonly key: PrivateKey,
    private readonly directory: DeviceDirectory,
    private readonly onApp: (from: DeviceDescriptor, data: unknown) => Promise<void>,
    private readonly kv: Kv,
    /** devices unlinked by their owner: nothing from them is taken */
    private readonly isRemoved: (device: string) => boolean = () => false,
    intervalMs = 5000,
    private readonly now: () => number = Date.now,
  ) { this.intervalMs = intervalMs }

  // ── The chat library's TransportBackend ───────────────────────────────────

  async send (recipient: string, payload: Uint8Array): Promise<void> {
    await this.deliver(recipient, sealWrapper(this.key, this.self, recipient, 'mls', toBase64(payload), this.now()))
  }

  onMessage (handler: (from: string, payload: Uint8Array) => void | Promise<void>) {
    this.handlers.add(handler)
    return () => { this.handlers.delete(handler) }
  }

  onError (handler: (error: Error) => void) {
    this.errorHandlers.add(handler)
    return () => { this.errorHandlers.delete(handler) }
  }

  async start (): Promise<void> {
    this.closed = false
    this.schedule(0)
    // Push: a note reaching this inbox rings at once; the poll then reads it.
    void this.mb.listen?.(inboxFor(this.self.d), () => { void this.poke() }).catch(error => this.fail(error))
  }

  async close (): Promise<void> {
    this.closed = true
    if (this.timer) clearTimeout(this.timer)
    this.timer = null
  }

  // ── Messages' own notes between devices ───────────────────────────────────

  async sendApp (recipient: string, data: unknown): Promise<void> {
    await this.deliver(recipient, sealWrapper(this.key, this.self, recipient, 'app', JSON.stringify(data), this.now()))
  }

  /** Check the inbox now (and then keep the usual pace). */
  poke (): Promise<void> {
    return this.poll()
  }

  /** A reply is on its way (an invitation, a key package, a Welcome): check every second for `ms`. Not needed while pushes arrive. */
  hurry (ms = 30_000) {
    if (this.closed || this.mb.isLive?.()) return
    const until = this.now() + ms
    if (until <= this.fastUntil) return
    this.fastUntil = until
    if (!this.polling) this.schedule(FAST_MS)
  }

  /** The usual pace; 0 pauses checks until a poke (a phone in the background). */
  setPace (ms: number) {
    this.intervalMs = ms
    if (!this.polling) this.schedule(this.nextDelay())
  }

  private nextDelay (): number {
    if (this.now() < this.fastUntil) return FAST_MS
    return this.intervalMs > 0 ? this.intervalMs : -1
  }

  /** Send what's for `device` to `sink` from now on (null: back to the server). */
  route (device: string, sink: ((wrapper: Wrapper) => void) | null) {
    if (sink) this.routes.set(device, sink)
    else this.routes.delete(device)
  }

  /** Handle a note that arrived over a direct link from `device` (checked like any other). */
  async inject (device: string, wrapper: unknown): Promise<void> {
    const w = wrapper as Wrapper
    if (!w || w.v !== 1 || !w.dev || w.dev.d !== device) return
    await this.handleWrapper(w, w.dev.w)
  }

  /** Sends a wrapper (already sealed) through the server, whatever the route. */
  async sendViaServer (recipient: string, wrapper: Wrapper): Promise<void> {
    const target = this.directory.get(recipient)
    if (!target) return
    await this.mb.sendMessage({ recipient: target.w, messageBox: inboxFor(recipient), body: JSON.stringify(wrapper) })
  }

  private async deliver (recipient: string, wrapper: Wrapper): Promise<void> {
    const direct = this.routes.get(recipient)
    if (direct) { direct(wrapper); return }
    const target = this.directory.get(recipient)
    if (!target) throw new Error(`Messages doesn't know where device ${recipient.slice(0, 12)}… is`)
    await this.mb.sendMessage({ recipient: target.w, messageBox: inboxFor(recipient), body: JSON.stringify(wrapper) })
  }

  /** The next check in `ms` (negative: none until a poke). */
  private schedule (ms: number) {
    if (this.closed) return
    if (this.timer) clearTimeout(this.timer)
    this.timer = null
    if (ms < 0) return
    this.timer = setTimeout(() => { void this.poll().finally(() => this.schedule(this.nextDelay())) }, ms)
  }

  private poll (): Promise<void> {
    // A push or poke during a check may be for a message that check listed too early: one more after it.
    if (this.polling) { this.pollAgain = true; return this.polling }
    this.polling = this.pollOnce().finally(() => {
      this.polling = null
      if (this.pollAgain && !this.closed) { this.pollAgain = false; void this.poll() }
    })
    return this.polling
  }

  private async pollOnce (): Promise<void> {
    let messages: Awaited<ReturnType<MessageBoxLike['listMessages']>>
    try {
      messages = await this.mb.listMessages({ messageBox: inboxFor(this.self.d), acceptPayments: false })
    } catch (error) {
      this.fail(error)
      return
    }
    // Oldest first: the chat library needs a group's messages in order.
    messages.sort((a, b) => messageTime(a) - messageTime(b))
    const done: string[] = []
    for (const message of messages) {
      if (await this.handle(message) !== 'retry') done.push(message.messageId)
    }
    // Nonces first: if the app stops before the acknowledgement, the next poll skips these as seen.
    await this.saveSeen()
    // One acknowledgement for the poll, after handling: no message waits on another's round trip.
    for (let i = 0; i < done.length; i += ACK_BATCH) {
      try { await this.mb.acknowledgeMessage({ messageIds: done.slice(i, i + ACK_BATCH) }) } catch (error) { this.fail(error) }
    }
  }

  private async loadSeen (): Promise<void> {
    if (this.seen) return
    this.seenLoading ??= (async () => {
      const days = new Map<number, Map<string, number>>()
      const add = (entries: Array<[string, number]> | undefined, dirty: boolean) => {
        for (const entry of Array.isArray(entries) ? entries : []) {
          if (!Array.isArray(entry) || typeof entry[0] !== 'string' || typeof entry[1] !== 'number' || !Number.isFinite(entry[1])) continue
          const day = dayOf(entry[1])
          let list = days.get(day)
          if (!list) days.set(day, list = new Map())
          list.set(entry[0], entry[1])
          if (dirty) this.seenDirty.add(day)
        }
      }
      for (const key of await this.kv.keys(SEEN_PREFIX)) add(await getJson<Array<[string, number]>>(this.kv, key), false)
      const legacy = await getJson<Array<[string, number]>>(this.kv, SEEN_LEGACY)
      add(legacy, true)
      this.seen = days
      // The days are written before the old list goes, so nothing is forgotten in between.
      if (legacy) { await this.saveSeen(); await this.kv.delete(SEEN_LEGACY) }
    })().finally(() => { this.seenLoading = null })
    await this.seenLoading
  }

  private hasSeen (n: string): boolean {
    for (const list of this.seen!.values()) if (list.has(n)) return true
    return false
  }

  private markSeen (n: string, ts: number) {
    const day = dayOf(ts)
    let list = this.seen!.get(day)
    if (!list) this.seen!.set(day, list = new Map())
    list.set(n, ts)
    this.seenDirty.add(day)
  }

  private async saveSeen () {
    if (!this.seen || !this.seenDirty.size) return
    const cutoff = this.now() - NOTE_MAX_AGE_MS
    const dirty = [...this.seenDirty]
    this.seenDirty.clear()
    for (const day of dirty) {
      const list = this.seen.get(day)
      if (!list) continue
      for (const [n, ts] of list) if (ts < cutoff) list.delete(n)
      if (list.size) await setJson(this.kv, SEEN_PREFIX + day, [...list])
      else { this.seen.delete(day); await this.kv.delete(SEEN_PREFIX + day) }
    }
    // Whole days past the cutoff: nothing in them can be accepted again (freshTime refuses it first).
    for (const day of [...this.seen.keys()]) {
      if ((day + 1) * DAY_MS > cutoff) continue
      this.seen.delete(day)
      await this.kv.delete(SEEN_PREFIX + day)
    }
  }

  /** 'done' (acknowledge it) or 'retry' (leave it for the next poll). */
  private async handle (message: { sender: string; body: unknown }): Promise<'done' | 'retry'> {
    const wrapper = parseBody(message.body) as Wrapper | undefined
    if (!wrapper || wrapper.v !== 1 || !wrapper.dev) return 'done'
    return this.handleWrapper(wrapper, message.sender)
  }

  private async handleWrapper (wrapper: Wrapper, sender: string): Promise<'done' | 'retry'> {
    // Signed by a device the sender (as the server or the link says) vouched for, for this
    // device's inbox, recently, and not seen before.
    if (wrapper.dev.w !== sender || wrapper.box !== inboxFor(this.self.d) || this.isRemoved(wrapper.dev.d)) return 'done'
    if (typeof wrapper.n !== 'string' || !/^[0-9a-f]{32}$/.test(wrapper.n) || typeof wrapper.ts !== 'number') return 'done'
    // From the future: this clock (or theirs) is off. Leave it on the server and say so, but only a
    // note that checks out and is less than a day ahead (anyone can post here; junk would stay for good).
    if (wrapper.ts >= this.now() + NOTE_MAX_SKEW_MS) {
      if (wrapper.ts >= this.now() + DAY_MS || !verifyParts(wrapper.dev.d, noteParts(wrapper), wrapper.sig) || !(await verifyDescriptor(wrapper.dev))) return 'done'
      this.fail(new Error('A message is dated in the future: check this device\'s clock'))
      return 'retry'
    }
    if (!freshTime(wrapper.ts, this.now())) return 'done'
    // Size before any work: MLS messages are small; app notes from my own devices carry history.
    const size = wrapper.k === 'mls' ? wrapper.p?.length ?? 0 : wrapper.a?.length ?? 0
    if (size > (wrapper.k === 'mls' ? MAX_MLS_CHARS : wrapper.dev.w === this.self.w ? MAX_OWN_NOTE_CHARS : MAX_NOTE_CHARS)) return 'done'
    await this.loadSeen()
    if (this.hasSeen(wrapper.n)) return 'done'
    if (!(await this.directory.learn(wrapper.dev, true))) return 'done'
    if (!verifyParts(wrapper.dev.d, noteParts(wrapper), wrapper.sig)) return 'done'
    // Checked again: the same note can arrive by the link and the server at once.
    if (this.hasSeen(wrapper.n)) return 'done'
    this.markSeen(wrapper.n, wrapper.ts)
    try {
      if (wrapper.k === 'mls' && typeof wrapper.p === 'string') {
        const bytes = fromBase64(wrapper.p)
        for (const handler of this.handlers) await handler(wrapper.dev.d, bytes)
      } else if (wrapper.k === 'app' && typeof wrapper.a === 'string') {
        let data: unknown
        try { data = JSON.parse(wrapper.a) } catch { return 'done' }
        await this.onApp(wrapper.dev, data)
      }
      return 'done'
    } catch (error) {
      this.fail(error)
      // The library keeps what it can't process yet itself; a failed handler here is not retried.
      return 'done'
    }
  }

  private fail (error: unknown) {
    const err = error instanceof Error ? error : new Error(String(error))
    for (const handler of this.errorHandlers) { try { handler(err) } catch { /* a listener's own fault */ } }
  }
}
