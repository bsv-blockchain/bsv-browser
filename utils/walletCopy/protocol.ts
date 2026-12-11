/**
 * Wallet copy's wire protocol over the Noise core (docs/copy-to-phone.md §4): the QR link, the
 * matching code, TCP framing, splitting large messages into parts, and `CopyChannel`, which runs
 * the handshake on either side and then carries JSON messages.
 *
 * Transport-agnostic: a `FramePipe` is anything that sends a frame and hands frames back (the
 * desktop's Electron pipe, the phone's native socket, or a pair of queues in tests). Kept free
 * of platform imports; the phone carries a byte-identical copy.
 */
import { concat, MAX_MESSAGE, NKpsk0Initiator, NKpsk0Responder, TAG_LEN, utf8, type NoiseKeyPair, type NoiseSession, type NoiseSuite } from './noise'

export const PROTOCOL_VERSION = 1
export const SERVICE_TYPE = '_bsvcopy._tcp'
export const QR_SCHEME = 'bsv-browser://copy'
/** a QR is good for this long; the desktop shows a fresh one after */
export const QR_LIFETIME_MS = 60_000
/** largest reassembled message (a sync chunk is far smaller) */
export const MAX_ASSEMBLED = 64 * 1024 * 1024
/** a part's bytes: the frame's room, less the tag and the part header */
const PART_HEADER = 9
const PART_SLICE = MAX_MESSAGE - TAG_LEN - PART_HEADER
/** the first byte of a part (a whole message is JSON, so it starts with "{") */
const PART_MARK = 0x01

// ---------- bytes ----------

export function toB64url (bytes: Uint8Array): string {
  let s = ''
  for (const b of bytes) s += String.fromCharCode(b)
  return btoa(s).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '')
}

export function fromB64url (text: string): Uint8Array {
  if (!/^[A-Za-z0-9_-]*$/.test(text)) throw new Error('bad base64url')
  const b64 = text.replace(/-/g, '+').replace(/_/g, '/') + '==='.slice((text.length + 3) % 4)
  return Uint8Array.from(atob(b64), c => c.charCodeAt(0))
}

export function randomBytes (n: number): Uint8Array {
  return crypto.getRandomValues(new Uint8Array(n))
}

// ---------- the QR link ----------

export type CopyDirection = 'pull' | 'push'

export interface CopyInvite {
  v: number
  /** pull: the scanning phone receives; push: the scanning phone sends */
  direction: CopyDirection
  /** the one-time Bonjour instance name to find (16 random bytes, base64url) */
  instance: string
  /** the responder's one-time static public key (33 bytes) */
  responderStatic: Uint8Array
  psk: Uint8Array
  /** unix seconds */
  expiresAt: number
  /** what the showing device calls itself, for "Looking for MacBook Pro…" */
  deviceName: string
}

/** File mode (docs §5.3): the QR carries the file's key, and the phrase itself */
export interface FileInvite {
  v: number
  fileKey: Uint8Array
  mnemonic: string
  profiles: number[]
  expiresAt: number
  deviceName: string
}

const cleanName = (name: string) => name.replace(/[\u0000-\u001f\u007f]/g, '').trim().slice(0, 32)

export function encodeInvite (invite: CopyInvite): string {
  const q = new URLSearchParams({
    v: String(invite.v), d: invite.direction, i: invite.instance,
    s: toB64url(invite.responderStatic), k: toB64url(invite.psk),
    x: String(invite.expiresAt), n: cleanName(invite.deviceName),
  })
  return `${QR_SCHEME}?${q.toString()}`
}

export function encodeFileInvite (invite: FileInvite): string {
  const q = new URLSearchParams({
    v: String(invite.v), m: 'f', f: toB64url(invite.fileKey),
    w: invite.mnemonic.trim().split(/\s+/).join('-'), p: invite.profiles.join(','),
    x: String(invite.expiresAt), n: cleanName(invite.deviceName),
  })
  return `${QR_SCHEME}?${q.toString()}`
}

export type ParsedInvite =
  | { kind: 'live', invite: CopyInvite }
  | { kind: 'file', invite: FileInvite }
  | { kind: 'error', reason: 'not-copy' | 'version' | 'expired' | 'invalid' }

/** Read a scanned code. Anything that isn't a well-formed, current copy code is refused. */
export function parseInvite (text: string, nowMs = Date.now()): ParsedInvite {
  const trimmed = text.trim()
  if (!trimmed.startsWith(`${QR_SCHEME}?`)) return { kind: 'error', reason: 'not-copy' }
  try {
    const q = new URLSearchParams(trimmed.slice(QR_SCHEME.length + 1))
    if (Number(q.get('v')) !== PROTOCOL_VERSION) return { kind: 'error', reason: 'version' }
    const expiresAt = Number(q.get('x'))
    if (!Number.isSafeInteger(expiresAt)) return { kind: 'error', reason: 'invalid' }
    if (expiresAt * 1000 < nowMs) return { kind: 'error', reason: 'expired' }
    const deviceName = cleanName(q.get('n') ?? '')
    if (q.get('m') === 'f') {
      const fileKey = fromB64url(q.get('f') ?? '')
      const words = (q.get('w') ?? '').split('-').filter(Boolean)
      const profiles = (q.get('p') ?? '').split(',').filter(Boolean).map(Number)
      if (fileKey.length !== 32 || ![12, 15, 18, 21, 24].includes(words.length) || profiles.some(n => !Number.isSafeInteger(n) || n < 0)) return { kind: 'error', reason: 'invalid' }
      return { kind: 'file', invite: { v: PROTOCOL_VERSION, fileKey, mnemonic: words.join(' '), profiles, expiresAt, deviceName } }
    }
    const direction = q.get('d')
    const instance = q.get('i') ?? ''
    const responderStatic = fromB64url(q.get('s') ?? '')
    const psk = fromB64url(q.get('k') ?? '')
    if ((direction !== 'pull' && direction !== 'push') || fromB64url(instance).length !== 16 || responderStatic.length !== 33 || psk.length !== 32) return { kind: 'error', reason: 'invalid' }
    return { kind: 'live', invite: { v: PROTOCOL_VERSION, direction, instance, responderStatic, psk, expiresAt, deviceName } }
  } catch {
    return { kind: 'error', reason: 'invalid' }
  }
}

/** A fresh invite (and the key pair behind it) for the device that shows the QR. */
export function makeInvite (suite: NoiseSuite, direction: CopyDirection, deviceName: string, nowMs = Date.now()): { invite: CopyInvite, staticKeyPair: NoiseKeyPair } {
  const staticKeyPair = suite.generateKeyPair()
  return {
    staticKeyPair,
    invite: {
      v: PROTOCOL_VERSION, direction, deviceName: cleanName(deviceName),
      instance: toB64url(randomBytes(16)), responderStatic: staticKeyPair.publicKey, psk: randomBytes(32),
      expiresAt: Math.floor((nowMs + QR_LIFETIME_MS) / 1000),
    },
  }
}

export const prologueFor = (instance: string): Uint8Array => utf8(`bsv-copy/${PROTOCOL_VERSION}${instance}`)

// ---------- the matching code ----------

/** 4 digits from the handshake hash (HKDF info "bsv-copy code"); each side works it out, it's never sent */
export function matchingCode (suite: NoiseSuite, handshakeHash: Uint8Array): string {
  const prk = suite.hmac(new Uint8Array(32), handshakeHash)
  const okm = suite.hmac(prk, concat(utf8('bsv-copy code'), Uint8Array.of(1)))
  const n = ((okm[0] << 24) >>> 0) + (okm[1] << 16) + (okm[2] << 8) + okm[3]
  return String(n % 10000).padStart(4, '0')
}

// ---------- addresses ----------

/** Only private, link-local or AWDL addresses: a copy never leaves the room. */
export function isLocalAddress (address: string): boolean {
  const a = address.trim().toLowerCase().replace(/^\[|\]$/g, '').split('%')[0]
  const v4 = /^(\d{1,3})\.(\d{1,3})\.(\d{1,3})\.(\d{1,3})$/.exec(a.replace(/^::ffff:/, ''))
  if (v4) {
    const [p, q] = [Number(v4[1]), Number(v4[2])]
    if ([1, 2, 3, 4].some(i => Number(v4[i]) > 255)) return false
    return p === 10 || (p === 172 && q >= 16 && q <= 31) || (p === 192 && q === 168) || (p === 169 && q === 254)
  }
  if (a.includes(':')) return /^f[cd][0-9a-f]{2}:/.test(a) || /^fe[89ab][0-9a-f]:/.test(a)
  return false
}

// ---------- framing (4-byte big-endian length, then the body) ----------

export function frame (body: Uint8Array): Uint8Array {
  if (body.length > MAX_MESSAGE) throw new Error('frame too long')
  const out = new Uint8Array(4 + body.length)
  new DataView(out.buffer).setUint32(0, body.length, false)
  out.set(body, 4)
  return out
}

/** Turns a TCP byte stream back into frames; throws on a length out of range. */
export class FrameReader {
  private buffer: Uint8Array = new Uint8Array(0)
  push (chunk: Uint8Array): Uint8Array[] {
    this.buffer = concat(this.buffer, chunk)
    const frames: Uint8Array[] = []
    for (;;) {
      if (this.buffer.length < 4) break
      const length = new DataView(this.buffer.buffer, this.buffer.byteOffset).getUint32(0, false)
      if (length === 0 || length > MAX_MESSAGE) throw new Error('frame length out of range')
      if (this.buffer.length < 4 + length) break
      frames.push(this.buffer.slice(4, 4 + length))
      this.buffer = this.buffer.slice(4 + length)
    }
    return frames
  }
}

// ---------- messages ----------

export interface DeviceInfo { name: string, platform: string }
export interface ProfileOffer {
  index: number
  name: string
  identityKey: string
  color?: string
  /** the sender's storage settings for this profile (the sync reader's makeAvailable answer) */
  settings: Record<string, unknown>
}

/** The sender has Messages open for this profile: its chats can come along. */
export interface MessagesOffer {
  /** the profile's identity key */
  w: string
  chats: number
}

export type CopyMessage =
  | { t: 'approved' }
  | { t: 'declined' }
  | { t: 'offer', identityKey: string, chain: string, profiles: ProfileOffer[], includes: string[], messages?: MessagesOffer }
  | { t: 'accept' }
  | { t: 'reject' }
  | { t: 'secret', mnemonic: string }
  | { t: 'sync', profile: number, args: unknown }
  | { t: 'chunk', profile: number, chunk: unknown }
  | { t: 'local', bundle?: unknown }
  | { t: 'done', profiles: Array<{ index: number, inserts: number, updates: number }> }
  | { t: 'bye' }
  | { t: 'error', code: string }
  /** before a profile's first chunk, when the sender can count: how many records are coming */
  | { t: 'progress', profile: number, total: number }
  /** Messages: the receiver joins the sender's chats over this link (one request, one reply) */
  | { t: 'msg', req?: unknown, reply?: unknown }

/** Something that carries frames (one Noise message each). */
export interface FramePipe {
  send(frame: Uint8Array): Promise<void>
  /** resolves with the next frame; rejects when the connection closes */
  next(): Promise<Uint8Array>
  close(): void
}

const EMPTY = new Uint8Array(0)
const decoder = new TextDecoder()

/**
 * Messages as JSON, with binary fields (a transaction's bytes, a proof's merkle path: byte arrays
 * of 16 or more, or a Uint8Array) as `{"$b":"<base64>"}` instead of a list of numbers, which takes
 * about a third of the room. They come back as plain number lists, as the toolbox has them.
 */
const isByteList = (value: unknown[]): boolean => {
  for (let i = 0; i < value.length; i++) { const n = value[i]; if (typeof n !== 'number' || (n & 255) !== n) return false }
  return true
}
const toB64 = (bytes: Uint8Array): string => {
  let s = ''
  for (let i = 0; i < bytes.length; i += 8192) s += String.fromCharCode(...bytes.subarray(i, i + 8192))
  return btoa(s)
}
export function encodeMessage (message: unknown): Uint8Array {
  return utf8(JSON.stringify(message, (_key, value) =>
    value instanceof Uint8Array ? { $b: toB64(value) }
      : Array.isArray(value) && value.length >= 16 && isByteList(value) ? { $b: toB64(Uint8Array.from(value as number[])) }
        : value))
}
export function decodeMessage<T = unknown> (bytes: Uint8Array): T {
  return JSON.parse(decoder.decode(bytes), (_key, value) =>
    value && typeof value === 'object' && !Array.isArray(value) && typeof value.$b === 'string' && Object.keys(value).length === 1
      ? Array.from(atob(value.$b), c => c.charCodeAt(0))
      : value) as T
}

/** An open, encrypted channel after the handshake. */
export class CopyChannel {
  constructor (private readonly pipe: FramePipe, private readonly session: NoiseSession, readonly code: string, readonly peer: DeviceInfo) {}

  private async sendFrame (plain: Uint8Array): Promise<void> {
    await this.pipe.send(await this.session.send.encryptWithAd(EMPTY, plain))
  }

  /**
   * Sends a message, in parts when it's bigger than one frame. A part is binary: the mark, u32 the
   * number of parts, u32 this one's index, then its slice of the message's bytes.
   */
  async send (message: CopyMessage): Promise<void> {
    const bytes = encodeMessage(message)
    if (bytes.length + TAG_LEN <= MAX_MESSAGE) return await this.sendFrame(bytes)
    if (bytes.length > MAX_ASSEMBLED) throw new Error('message too large')
    const n = Math.ceil(bytes.length / PART_SLICE)
    for (let i = 0; i < n; i++) {
      const slice = bytes.subarray(i * PART_SLICE, (i + 1) * PART_SLICE)
      const part = new Uint8Array(PART_HEADER + slice.length)
      const view = new DataView(part.buffer)
      part[0] = PART_MARK
      view.setUint32(1, n, false)
      view.setUint32(5, i, false)
      part.set(slice, PART_HEADER)
      await this.sendFrame(part)
    }
  }

  /** The next whole message; parts must arrive complete and in order. */
  async receive (): Promise<CopyMessage> {
    let parts: Uint8Array[] | null = null
    let total = 0
    let size = 0
    for (;;) {
      const plain = await this.session.receive.decryptWithAd(EMPTY, await this.pipe.next())
      if (plain[0] !== PART_MARK) {
        if (parts) throw new Error('message inside parts')
        return decodeMessage<CopyMessage>(plain)
      }
      if (plain.length <= PART_HEADER) throw new Error('bad part')
      const view = new DataView(plain.buffer, plain.byteOffset, plain.byteLength)
      const n = view.getUint32(1, false)
      const i = view.getUint32(5, false)
      if (n < 2) throw new Error('bad part')
      if (!parts) { parts = []; total = n }
      if (n !== total || i !== parts.length) throw new Error('parts out of order')
      parts.push(plain.slice(PART_HEADER))
      size += plain.length - PART_HEADER
      if (size > MAX_ASSEMBLED) throw new Error('message too large')
      if (parts.length === total) return decodeMessage<CopyMessage>(concat(...parts))
    }
  }

  close (): void {
    this.session.send.erase()
    this.session.receive.erase()
    this.pipe.close()
  }
}

function readDevice (payload: Uint8Array): DeviceInfo {
  const hello = JSON.parse(decoder.decode(payload)) as { v?: number, device?: { name?: unknown, platform?: unknown } }
  if (hello.v !== PROTOCOL_VERSION) throw new Error('version')
  return { name: cleanName(String(hello.device?.name ?? '')) || 'Device', platform: String(hello.device?.platform ?? '').slice(0, 16) }
}

const helloFor = (device: DeviceInfo): Uint8Array => utf8(JSON.stringify({ v: PROTOCOL_VERSION, device }))

/** The scanning side: runs the handshake, returns the open channel and the matching code. */
export async function connectAsInitiator (suite: NoiseSuite, pipe: FramePipe, invite: CopyInvite, me: DeviceInfo): Promise<CopyChannel> {
  const hs = new NKpsk0Initiator({ suite, prologue: prologueFor(invite.instance), psk: invite.psk, responderStatic: invite.responderStatic })
  await pipe.send(await hs.writeMessage1(helloFor(me)))
  const session = await hs.readMessage2(await pipe.next())
  return new CopyChannel(pipe, session, matchingCode(suite, session.handshakeHash), readDevice(session.remotePayload))
}

/** The side that showed the QR: answers the first valid handshake on the pipe. */
export async function acceptAsResponder (suite: NoiseSuite, pipe: FramePipe, invite: CopyInvite, staticKeyPair: NoiseKeyPair, me: DeviceInfo): Promise<CopyChannel> {
  const hs = new NKpsk0Responder({ suite, prologue: prologueFor(invite.instance), psk: invite.psk, staticKeyPair })
  const peer = readDevice(await hs.readMessage1(await pipe.next()))
  const { message, session } = await hs.writeMessage2(helloFor(me))
  await pipe.send(message)
  return new CopyChannel(pipe, session, matchingCode(suite, session.handshakeHash), peer)
}
