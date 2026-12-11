/**
 * Messages' storage on this device: a small key-value store, encrypted at rest.
 *
 * Everything Messages keeps (the chat library's MLS state and key packages, this device's
 * messaging key, the message history, the people's devices it has seen) goes through `Kv`.
 * `EncryptedKv` seals every value with AES-256-GCM under a key the wallet derives
 * (`deriveStorageKey`): while the wallet is locked nothing here can be read, and removing the
 * wallet leaves only ciphertext. Keys (the names) are not secret: chat and message ids.
 *
 * Platform-neutral: the desktop backs `Kv` with IndexedDB (idbKv.ts), the phone with SQLite,
 * tests with `MemoryKv`. The cipher is @noble/ciphers' AES-GCM (pure JavaScript), so the same
 * code runs where WebCrypto is missing (React Native).
 */
import { gcm } from '@noble/ciphers/aes.js'

export interface Kv {
  get (key: string): Promise<Uint8Array | undefined>
  set (key: string, value: Uint8Array): Promise<void>
  delete (key: string): Promise<void>
  /** every key starting with `prefix` */
  keys (prefix: string): Promise<string[]>
}

export class MemoryKv implements Kv {
  readonly data = new Map<string, Uint8Array>()
  async get (key: string) { return this.data.get(key) }
  async set (key: string, value: Uint8Array) { this.data.set(key, value) }
  async delete (key: string) { this.data.delete(key) }
  async keys (prefix: string) { return [...this.data.keys()].filter(key => key.startsWith(prefix)) }
}

/** A view of a store under a prefix (one per profile, one per namespace). */
export class PrefixedKv implements Kv {
  constructor (private readonly inner: Kv, private readonly prefix: string) {}
  get (key: string) { return this.inner.get(this.prefix + key) }
  set (key: string, value: Uint8Array) { return this.inner.set(this.prefix + key, value) }
  delete (key: string) { return this.inner.delete(this.prefix + key) }
  async keys (prefix: string) { return (await this.inner.keys(this.prefix + prefix)).map(key => key.slice(this.prefix.length)) }
}

const NONCE_BYTES = 12
const VERSION = 1

/**
 * Seals values with AES-256-GCM. Stored as [version, nonce(12), ciphertext]. The key name is
 * bound in as additional data, so a value can't be moved to another key unnoticed.
 */
export class EncryptedKv implements Kv {
  constructor (private readonly inner: Kv, private readonly key: Uint8Array, private readonly random: (n: number) => Uint8Array) {
    if (key.length !== 32) throw new Error('Messages needs a 32-byte storage key')
  }

  async get (name: string): Promise<Uint8Array | undefined> {
    const sealed = await this.inner.get(name)
    if (!sealed || sealed.length < 1 + NONCE_BYTES || sealed[0] !== VERSION) return undefined
    const nonce = sealed.slice(1, 1 + NONCE_BYTES)
    try {
      return gcm(this.key, nonce, utf8(name)).decrypt(sealed.slice(1 + NONCE_BYTES))
    } catch {
      // Not ours (another profile's key, or tampered): as if absent.
      return undefined
    }
  }

  async set (name: string, value: Uint8Array): Promise<void> {
    const nonce = this.random(NONCE_BYTES)
    const cipher = gcm(this.key, nonce, utf8(name)).encrypt(value)
    const sealed = new Uint8Array(1 + NONCE_BYTES + cipher.length)
    sealed[0] = VERSION
    sealed.set(nonce, 1)
    sealed.set(cipher, 1 + NONCE_BYTES)
    await this.inner.set(name, sealed)
  }

  delete (name: string) { return this.inner.delete(name) }
  keys (prefix: string) { return this.inner.keys(prefix) }
}

export const utf8 = (text: string): Uint8Array => new TextEncoder().encode(text)
export const fromUtf8 = (bytes: Uint8Array): string => new TextDecoder().decode(bytes)

export async function getJson<T> (kv: Kv, key: string): Promise<T | undefined> {
  const bytes = await kv.get(key)
  if (!bytes) return undefined
  try { return JSON.parse(fromUtf8(bytes)) as T } catch { return undefined }
}
export async function setJson (kv: Kv, key: string, value: unknown): Promise<void> {
  await kv.set(key, utf8(JSON.stringify(value)))
}

/**
 * The storage key: an HMAC the wallet computes over a fixed label, under a protocol only this
 * feature uses. The same wallet (same profile) gives the same key on every device, so a store
 * copied with the wallet still opens; another profile's key fails every read.
 */
export async function deriveStorageKey (
  wallet: { createHmac: (args: { protocolID: [0 | 1 | 2, string]; keyID: string; counterparty: string; data: number[] }, originator?: string) => Promise<{ hmac: number[] }> },
  originator?: string,
): Promise<Uint8Array> {
  const { hmac } = await wallet.createHmac({ protocolID: [2, 'admin bsv browser messages'], keyID: 'storage v1', counterparty: 'self', data: Array.from(utf8('bsv-browser/messages/storage/v1')) }, originator)
  return new Uint8Array(hmac)
}

/**
 * The chat library's `StorageBackend` (five tables of byte blobs) over a `Kv`. Table and key are
 * joined as `<table>/<key>`.
 */
export function libraryStorage (kv: Kv) {
  type Table = 'chats' | 'groups' | 'keyPackages' | 'pending' | 'invites'
  return {
    get: (table: Table, key: string) => kv.get(`${table}/${key}`),
    set: (table: Table, key: string, value: Uint8Array) => kv.set(`${table}/${key}`, value),
    delete: (table: Table, key: string) => kv.delete(`${table}/${key}`),
    keys: async (table: Table) => (await kv.keys(`${table}/`)).map(key => key.slice(table.length + 1)),
  }
}
