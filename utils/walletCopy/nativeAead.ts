/**
 * AES-256-GCM with associated data for wallet copy (docs/copy-to-phone.md §4.1), from the crypto
 * the app already has: react-native-quick-crypto (native OpenSSL), which index.js installs and
 * exposes as globalThis.__bsvNativeCrypto. Under Jest (Node) the same API comes from Node's own
 * crypto. @bsv/sdk's AESGCM takes no associated data, which Noise needs.
 */
import type { Aead } from './suite'

type NodeLikeCrypto = {
  createCipheriv(alg: string, key: Uint8Array, iv: Uint8Array): { setAAD(ad: Uint8Array): unknown, update(d: Uint8Array): Uint8Array, final(): Uint8Array, getAuthTag(): Uint8Array }
  createDecipheriv(alg: string, key: Uint8Array, iv: Uint8Array): { setAAD(ad: Uint8Array): unknown, setAuthTag(tag: Uint8Array): unknown, update(d: Uint8Array): Uint8Array, final(): Uint8Array }
}

function backend (): NodeLikeCrypto {
  const native = (globalThis as { __bsvNativeCrypto?: NodeLikeCrypto }).__bsvNativeCrypto
  if (native?.createCipheriv) return native
  // eslint-disable-next-line @typescript-eslint/no-require-imports
  return require('crypto') as NodeLikeCrypto
}

const join = (...parts: Uint8Array[]): Uint8Array => {
  const out = new Uint8Array(parts.reduce((n, p) => n + p.length, 0))
  let at = 0
  for (const p of parts) { out.set(p, at); at += p.length }
  return out
}

export const nativeAead: Aead = {
  async seal (key, nonce, ad, plaintext) {
    const c = backend().createCipheriv('aes-256-gcm', key, nonce)
    c.setAAD(ad)
    return join(new Uint8Array(c.update(plaintext)), new Uint8Array(c.final()), new Uint8Array(c.getAuthTag()))
  },
  async open (key, nonce, ad, ciphertext) {
    if (ciphertext.length < 16) throw new Error('short ciphertext')
    const d = backend().createDecipheriv('aes-256-gcm', key, nonce)
    d.setAAD(ad)
    d.setAuthTag(ciphertext.subarray(ciphertext.length - 16))
    return join(new Uint8Array(d.update(ciphertext.subarray(0, ciphertext.length - 16))), new Uint8Array(d.final()))
  },
}
