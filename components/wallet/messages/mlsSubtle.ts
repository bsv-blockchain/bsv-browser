/**
 * The few WebCrypto calls the chat library's HPKE makes (HMAC, HKDF and AES-GCM), in pure JavaScript.
 *
 * React Native's WebCrypto shim refuses them, so the HPKE package is patched
 * (patches/@hpke+common+1.13.0.patch) to use `globalThis.__bsvMlsSubtle` when it's set. Anything
 * else asked of it throws, so a call this doesn't cover fails loudly instead of quietly.
 */
import { gcm } from '@noble/ciphers/aes.js'
import { hkdf } from '@noble/hashes/hkdf.js'
import { hmac } from '@noble/hashes/hmac.js'
import { sha256, sha384, sha512 } from '@noble/hashes/sha2.js'

type Alg = string | { name: string; hash?: string | { name: string } }
interface Key { type: 'secret'; algorithm: { name: string; hash: string }; raw: Uint8Array; usages: string[] }

const hashOf = (name: string) => {
  switch (name.toUpperCase()) {
    case 'SHA-256': return sha256
    case 'SHA-384': return sha384
    case 'SHA-512': return sha512
  }
  throw new Error(`mlsSubtle: no hash ${name}`)
}
const nameOf = (alg: Alg) => (typeof alg === 'string' ? alg : alg.name).toUpperCase()
const hashName = (alg: Alg) => {
  if (typeof alg === 'string') return 'SHA-256'
  const hash = alg.hash
  return typeof hash === 'string' ? hash : hash?.name ?? 'SHA-256'
}
const bytes = (data: ArrayBuffer | ArrayBufferView): Uint8Array =>
  data instanceof ArrayBuffer ? new Uint8Array(data) : new Uint8Array(data.buffer, data.byteOffset, data.byteLength)
const buffer = (b: Uint8Array): ArrayBuffer => b.slice().buffer as ArrayBuffer

export const mlsSubtle = {
  async importKey (format: string, keyData: ArrayBuffer | ArrayBufferView, alg: Alg, _extractable: boolean, usages: string[]): Promise<Key> {
    if (format !== 'raw') throw new Error(`mlsSubtle: importKey ${format}`)
    const name = nameOf(alg)
    if (name !== 'HMAC' && name !== 'HKDF' && name !== 'AES-GCM') throw new Error(`mlsSubtle: importKey ${name}`)
    return { type: 'secret', algorithm: { name, hash: hashName(alg) }, raw: bytes(keyData).slice(), usages }
  },
  async sign (alg: Alg, key: Key, data: ArrayBuffer | ArrayBufferView): Promise<ArrayBuffer> {
    if (nameOf(alg) !== 'HMAC' || key.algorithm.name !== 'HMAC') throw new Error('mlsSubtle: sign')
    return buffer(hmac(hashOf(key.algorithm.hash), key.raw, bytes(data)))
  },
  async verify (alg: Alg, key: Key, signature: ArrayBuffer | ArrayBufferView, data: ArrayBuffer | ArrayBufferView): Promise<boolean> {
    const expected = new Uint8Array(await mlsSubtle.sign(alg, key, data))
    const got = bytes(signature)
    if (got.length !== expected.length) return false
    let diff = 0
    for (let i = 0; i < got.length; i++) diff |= got[i] ^ expected[i]
    return diff === 0
  },
  async encrypt (alg: { name: string; iv: ArrayBuffer | ArrayBufferView; additionalData?: ArrayBuffer | ArrayBufferView; tagLength?: number }, key: Key, data: ArrayBuffer | ArrayBufferView): Promise<ArrayBuffer> {
    if (nameOf(alg) !== 'AES-GCM' || key.algorithm.name !== 'AES-GCM' || (alg.tagLength ?? 128) !== 128) throw new Error('mlsSubtle: encrypt')
    return buffer(gcm(key.raw, bytes(alg.iv), alg.additionalData ? bytes(alg.additionalData) : undefined).encrypt(bytes(data)))
  },
  async decrypt (alg: { name: string; iv: ArrayBuffer | ArrayBufferView; additionalData?: ArrayBuffer | ArrayBufferView; tagLength?: number }, key: Key, data: ArrayBuffer | ArrayBufferView): Promise<ArrayBuffer> {
    if (nameOf(alg) !== 'AES-GCM' || key.algorithm.name !== 'AES-GCM' || (alg.tagLength ?? 128) !== 128) throw new Error('mlsSubtle: decrypt')
    return buffer(gcm(key.raw, bytes(alg.iv), alg.additionalData ? bytes(alg.additionalData) : undefined).decrypt(bytes(data)))
  },
  async deriveBits (alg: { name: string; hash: string | { name: string }; salt: ArrayBuffer | ArrayBufferView; info: ArrayBuffer | ArrayBufferView }, key: Key, length: number): Promise<ArrayBuffer> {
    if (nameOf(alg) !== 'HKDF') throw new Error('mlsSubtle: deriveBits')
    return buffer(hkdf(hashOf(hashName(alg)), key.raw, bytes(alg.salt), bytes(alg.info), length / 8))
  },
}
