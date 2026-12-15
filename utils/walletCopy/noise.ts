/**
 * The Noise Protocol Framework (revision 34), just what wallet copy needs: the NKpsk0 handshake
 * and the transport cipher states after it. Spec: docs/copy-to-phone.md §4.1.
 *
 *   NKpsk0:
 *     <- s
 *     ...
 *     -> psk, e, es
 *     <- e, ee
 *
 * The responder (the device showing the QR) has a one-time static key whose public half is in
 * the QR, with the PSK. `ee` gives forward secrecy; `psk` proves the initiator scanned this QR.
 *
 * Generic over the crypto (a `NoiseSuite`), so the same state machine runs the official test
 * vectors (X25519, in tests) and the real suite (secp256k1 from @bsv/sdk; see suite.ts). Kept
 * free of platform imports: the phone (bsv-browser) carries a byte-identical copy of this file.
 */

export interface NoiseKeyPair {
  privateKey: Uint8Array
  publicKey: Uint8Array
}

export interface NoiseSuite {
  /** e.g. 'secp256k1_AESGCM_SHA256': the protocol name is `Noise_NKpsk0_${name}` */
  readonly name: string
  /** length of a public key on the wire (33 for compressed secp256k1, 32 for X25519) */
  readonly publicKeyLength: number
  generateKeyPair(): NoiseKeyPair
  /** the DH output (32 bytes); throws on a public key that isn't valid */
  dh(privateKey: Uint8Array, publicKey: Uint8Array): Uint8Array
  /** SHA-256 */
  hash(data: Uint8Array): Uint8Array
  /** HMAC-SHA-256 */
  hmac(key: Uint8Array, data: Uint8Array): Uint8Array
  /** AEAD seal: `nonce` is Noise's 64-bit counter; the suite builds the cipher's own nonce from it */
  encrypt(key: Uint8Array, nonce: number, ad: Uint8Array, plaintext: Uint8Array): Promise<Uint8Array>
  /** AEAD open; rejects when the tag doesn't verify */
  decrypt(key: Uint8Array, nonce: number, ad: Uint8Array, ciphertext: Uint8Array): Promise<Uint8Array>
}

export const HASH_LEN = 32
export const TAG_LEN = 16
/** Noise's largest message */
export const MAX_MESSAGE = 65535
const EMPTY = new Uint8Array(0)
/** 2^64 - 1 is reserved; a counter that big is unreachable at 2^53 anyway */
const MAX_NONCE = Number.MAX_SAFE_INTEGER

export class NoiseError extends Error {
  constructor (message: string) {
    super(message)
    this.name = 'NoiseError'
  }
}

export function concat (...parts: Uint8Array[]): Uint8Array {
  const out = new Uint8Array(parts.reduce((n, p) => n + p.length, 0))
  let at = 0
  for (const part of parts) { out.set(part, at); at += part.length }
  return out
}

export const utf8 = (text: string): Uint8Array => new TextEncoder().encode(text)

/** One direction's key and counter (Noise §5.1). */
export class CipherState {
  private key: Uint8Array | null = null
  private nonce = 0
  constructor (private readonly suite: NoiseSuite, key?: Uint8Array) {
    if (key) this.key = key
  }

  hasKey (): boolean { return this.key !== null }

  async encryptWithAd (ad: Uint8Array, plaintext: Uint8Array): Promise<Uint8Array> {
    if (!this.key) return plaintext
    if (this.nonce >= MAX_NONCE) throw new NoiseError('nonce exhausted')
    const out = await this.suite.encrypt(this.key, this.nonce, ad, plaintext)
    this.nonce++
    return out
  }

  async decryptWithAd (ad: Uint8Array, ciphertext: Uint8Array): Promise<Uint8Array> {
    if (!this.key) return ciphertext
    if (this.nonce >= MAX_NONCE) throw new NoiseError('nonce exhausted')
    // The counter only moves on success, so a forged message can't desynchronise the session.
    const out = await this.suite.decrypt(this.key, this.nonce, ad, ciphertext)
    this.nonce++
    return out
  }

  /** forget the key (end of session) */
  erase (): void {
    this.key?.fill(0)
    this.key = null
  }
}

/** Noise §5.2. */
class SymmetricState {
  ck: Uint8Array
  h: Uint8Array
  cipher: CipherState
  constructor (private readonly suite: NoiseSuite, protocolName: string) {
    const name = utf8(protocolName)
    this.h = name.length <= HASH_LEN ? concat(name, new Uint8Array(HASH_LEN - name.length)) : suite.hash(name)
    this.ck = this.h
    this.cipher = new CipherState(suite)
  }

  /** HKDF with HMAC-SHA-256, per Noise §4.3 */
  hkdf (ikm: Uint8Array, outputs: 2 | 3): Uint8Array[] {
    const temp = this.suite.hmac(this.ck, ikm)
    const one = this.suite.hmac(temp, Uint8Array.of(1))
    const two = this.suite.hmac(temp, concat(one, Uint8Array.of(2)))
    if (outputs === 2) return [one, two]
    return [one, two, this.suite.hmac(temp, concat(two, Uint8Array.of(3)))]
  }

  mixKey (ikm: Uint8Array): void {
    const [ck, key] = this.hkdf(ikm, 2)
    this.ck = ck
    this.cipher = new CipherState(this.suite, key.slice(0, 32))
  }

  mixHash (data: Uint8Array): void {
    this.h = this.suite.hash(concat(this.h, data))
  }

  mixKeyAndHash (ikm: Uint8Array): void {
    const [ck, hash, key] = this.hkdf(ikm, 3)
    this.ck = ck
    this.mixHash(hash)
    this.cipher = new CipherState(this.suite, key.slice(0, 32))
  }

  async encryptAndHash (plaintext: Uint8Array): Promise<Uint8Array> {
    const ciphertext = await this.cipher.encryptWithAd(this.h, plaintext)
    this.mixHash(ciphertext)
    return ciphertext
  }

  async decryptAndHash (ciphertext: Uint8Array): Promise<Uint8Array> {
    const plaintext = await this.cipher.decryptWithAd(this.h, ciphertext)
    this.mixHash(ciphertext)
    return plaintext
  }

  split (): [CipherState, CipherState] {
    const [one, two] = this.hkdf(EMPTY, 2)
    return [new CipherState(this.suite, one.slice(0, 32)), new CipherState(this.suite, two.slice(0, 32))]
  }
}

export interface NoiseSession {
  /** for messages this side sends */
  send: CipherState
  /** for messages this side receives */
  receive: CipherState
  /** the handshake hash: both sides hold the same one (the matching code comes from it) */
  handshakeHash: Uint8Array
  /** the payload the other side sent in its handshake message */
  remotePayload: Uint8Array
}

interface HandshakeSetup {
  suite: NoiseSuite
  prologue: Uint8Array
  psk: Uint8Array
  /** for tests: a fixed ephemeral key instead of a fresh one */
  ephemeral?: NoiseKeyPair
}

function start (setup: HandshakeSetup, responderStatic: Uint8Array): SymmetricState {
  if (setup.psk.length !== 32) throw new NoiseError('psk must be 32 bytes')
  if (responderStatic.length !== setup.suite.publicKeyLength) throw new NoiseError('bad responder key')
  const state = new SymmetricState(setup.suite, `Noise_NKpsk0_${setup.suite.name}`)
  state.mixHash(setup.prologue)
  state.mixHash(responderStatic) // <- s
  return state
}

/** The scanning side: knows the responder's static public key and the PSK from the QR. */
export class NKpsk0Initiator {
  private state: SymmetricState
  private e: NoiseKeyPair | null = null
  private step: 'write1' | 'read2' | 'done' = 'write1'
  constructor (private readonly setup: HandshakeSetup & { responderStatic: Uint8Array }) {
    this.state = start(setup, setup.responderStatic)
  }

  /** -> psk, e, es (+ payload) */
  async writeMessage1 (payload: Uint8Array): Promise<Uint8Array> {
    if (this.step !== 'write1') throw new NoiseError('out of order')
    const { suite, psk } = this.setup
    this.state.mixKeyAndHash(psk)
    this.e = this.setup.ephemeral ?? suite.generateKeyPair()
    this.state.mixHash(this.e.publicKey)
    this.state.mixKey(this.e.publicKey) // psk handshakes mix e into the key too
    this.state.mixKey(suite.dh(this.e.privateKey, this.setup.responderStatic))
    const body = await this.state.encryptAndHash(payload)
    this.step = 'read2'
    const message = concat(this.e.publicKey, body)
    if (message.length > MAX_MESSAGE) throw new NoiseError('message too long')
    return message
  }

  /** <- e, ee (+ payload); returns the transport session */
  async readMessage2 (message: Uint8Array): Promise<NoiseSession> {
    if (this.step !== 'read2' || !this.e) throw new NoiseError('out of order')
    const { suite } = this.setup
    if (message.length < suite.publicKeyLength + TAG_LEN) throw new NoiseError('short message')
    const re = message.slice(0, suite.publicKeyLength)
    this.state.mixHash(re)
    this.state.mixKey(re)
    this.state.mixKey(suite.dh(this.e.privateKey, re))
    const payload = await this.state.decryptAndHash(message.slice(suite.publicKeyLength))
    const [toResponder, toInitiator] = this.state.split()
    this.step = 'done'
    this.e.privateKey.fill(0)
    return { send: toResponder, receive: toInitiator, handshakeHash: this.state.h, remotePayload: payload }
  }
}

/** The side that showed the QR: holds the static key pair and the PSK. */
export class NKpsk0Responder {
  private state: SymmetricState
  private re: Uint8Array | null = null
  private step: 'read1' | 'write2' | 'done' = 'read1'
  constructor (private readonly setup: HandshakeSetup & { staticKeyPair: NoiseKeyPair }) {
    this.state = start(setup, setup.staticKeyPair.publicKey)
  }

  /** -> psk, e, es: returns the initiator's payload; rejects unless it was made with this QR's PSK */
  async readMessage1 (message: Uint8Array): Promise<Uint8Array> {
    if (this.step !== 'read1') throw new NoiseError('out of order')
    const { suite, psk } = this.setup
    if (message.length < suite.publicKeyLength + TAG_LEN) throw new NoiseError('short message')
    this.state.mixKeyAndHash(psk)
    const re = message.slice(0, suite.publicKeyLength)
    this.state.mixHash(re)
    this.state.mixKey(re)
    this.state.mixKey(suite.dh(this.setup.staticKeyPair.privateKey, re))
    const payload = await this.state.decryptAndHash(message.slice(suite.publicKeyLength))
    this.re = re
    this.step = 'write2'
    return payload
  }

  /** <- e, ee (+ payload); returns the transport session */
  async writeMessage2 (payload: Uint8Array): Promise<{ message: Uint8Array, session: NoiseSession }> {
    if (this.step !== 'write2' || !this.re) throw new NoiseError('out of order')
    const { suite } = this.setup
    const e = this.setup.ephemeral ?? suite.generateKeyPair()
    this.state.mixHash(e.publicKey)
    this.state.mixKey(e.publicKey)
    this.state.mixKey(suite.dh(e.privateKey, this.re))
    const body = await this.state.encryptAndHash(payload)
    const [toResponder, toInitiator] = this.state.split()
    this.step = 'done'
    e.privateKey.fill(0)
    const message = concat(e.publicKey, body)
    if (message.length > MAX_MESSAGE) throw new NoiseError('message too long')
    return { message, session: { send: toInitiator, receive: toResponder, handshakeHash: this.state.h, remotePayload: EMPTY } }
  }
}
