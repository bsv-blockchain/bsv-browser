/**
 * The suite wallet copy runs on: Noise_NKpsk0_secp256k1_AESGCM_SHA256 (docs/copy-to-phone.md §4.1).
 *
 * - DH on secp256k1 with @bsv/sdk: 33-byte compressed public keys, output = SHA-256 of the
 *   compressed shared point (the convention of Lightning's BOLT 8, which also runs Noise on
 *   secp256k1). An invalid public key throws.
 * - SHA-256 and HMAC from @bsv/sdk.
 * - AES-256-GCM with associated data from the platform: @bsv/sdk's AESGCM takes none, which Noise
 *   needs. `webCryptoAead` (Electron, browsers, Node) here; the phone passes its own
 *   (react-native-quick-crypto).
 *
 * No dependency beyond @bsv/sdk and the platform. The phone carries a byte-identical copy.
 */
import { Hash, PrivateKey, PublicKey } from '@bsv/sdk'
import type { NoiseKeyPair, NoiseSuite } from './noise'

/** AES-256-GCM seal and open with a 12-byte nonce and associated data; the tag is appended */
export interface Aead {
  seal(key: Uint8Array, nonce: Uint8Array, ad: Uint8Array, plaintext: Uint8Array): Promise<Uint8Array>
  open(key: Uint8Array, nonce: Uint8Array, ad: Uint8Array, ciphertext: Uint8Array): Promise<Uint8Array>
}

/** Noise §12.4: 4 zero bytes, then the 64-bit counter big-endian */
export function gcmNonce (n: number): Uint8Array {
  const nonce = new Uint8Array(12)
  new DataView(nonce.buffer).setBigUint64(4, BigInt(n), false)
  return nonce
}

const bytes = (a: number[] | Uint8Array): Uint8Array => a instanceof Uint8Array ? a : Uint8Array.from(a)
const toHex = (b: Uint8Array): string => Array.from(b, x => x.toString(16).padStart(2, '0')).join('')

/** bytes as WebCrypto takes them (newer TypeScript types a plain Uint8Array more narrowly) */
const bs = (b: Uint8Array): BufferSource => b as unknown as BufferSource

/** AES-GCM from WebCrypto (`globalThis.crypto.subtle`) */
export const webCryptoAead: Aead = {
  async seal (key, nonce, ad, plaintext) {
    const k = await crypto.subtle.importKey('raw', bs(key), 'AES-GCM', false, ['encrypt'])
    return new Uint8Array(await crypto.subtle.encrypt({ name: 'AES-GCM', iv: bs(nonce), additionalData: bs(ad), tagLength: 128 }, k, bs(plaintext)))
  },
  async open (key, nonce, ad, ciphertext) {
    const k = await crypto.subtle.importKey('raw', bs(key), 'AES-GCM', false, ['decrypt'])
    return new Uint8Array(await crypto.subtle.decrypt({ name: 'AES-GCM', iv: bs(nonce), additionalData: bs(ad), tagLength: 128 }, k, bs(ciphertext)))
  },
}

export function keyPairFromPrivate (privateKey: Uint8Array): NoiseKeyPair {
  const key = new PrivateKey(Array.from(privateKey))
  return { privateKey, publicKey: bytes(key.toPublicKey().encode(true) as number[]) }
}

export function secp256k1Suite (aead: Aead): NoiseSuite {
  return {
    name: 'secp256k1_AESGCM_SHA256',
    publicKeyLength: 33,
    generateKeyPair: () => keyPairFromPrivate(bytes(PrivateKey.fromRandom().toArray('be', 32))),
    dh (privateKey, publicKey) {
      if (publicKey.length !== 33 || (publicKey[0] !== 2 && publicKey[0] !== 3)) throw new Error('not a compressed secp256k1 key')
      // fromString validates the point is on the curve
      const pub = PublicKey.fromString(toHex(publicKey))
      const shared = new PrivateKey(Array.from(privateKey)).deriveSharedSecret(pub)
      return bytes(Hash.sha256(shared.encode(true) as number[]))
    },
    hash: data => bytes(Hash.sha256(Array.from(data))),
    hmac: (key, data) => bytes(Hash.sha256hmac(Array.from(key), Array.from(data))),
    encrypt: async (key, n, ad, plaintext) => await aead.seal(key, gcmNonce(n), ad, plaintext),
    decrypt: async (key, n, ad, ciphertext) => await aead.open(key, gcmNonce(n), ad, ciphertext),
  }
}
