/** The pure-JS HMAC/HKDF the chat library's HPKE uses on the phone matches WebCrypto's. */
import { webcrypto } from 'crypto'
import { mlsSubtle } from '../components/wallet/messages/mlsSubtle'

const subtle = webcrypto.subtle
const bytes = (n: number, seed: number) => Uint8Array.from({ length: n }, (_, i) => (i * 31 + seed) & 0xff)

describe('mlsSubtle', () => {
  it('HMAC sign and verify match WebCrypto for SHA-256/384/512', async () => {
    for (const hash of ['SHA-256', 'SHA-384', 'SHA-512']) {
      const raw = bytes(48, 7)
      const data = bytes(100, 3)
      const ours = await mlsSubtle.importKey('raw', raw, { name: 'HMAC', hash: { name: hash } }, false, ['sign'])
      const theirs = await subtle.importKey('raw', raw, { name: 'HMAC', hash: { name: hash } }, false, ['sign'])
      const a = new Uint8Array(await mlsSubtle.sign('HMAC', ours, data))
      const b = new Uint8Array(await subtle.sign('HMAC', theirs, data))
      expect(Array.from(a)).toEqual(Array.from(b))
      expect(await mlsSubtle.verify('HMAC', ours, a, data)).toBe(true)
    }
  })

  it('HKDF deriveBits matches WebCrypto', async () => {
    const ikm = bytes(32, 11)
    const salt = bytes(32, 5)
    const info = bytes(20, 9)
    const ours = await mlsSubtle.importKey('raw', ikm, 'HKDF', false, ['deriveBits'])
    const theirs = await subtle.importKey('raw', ikm, 'HKDF', false, ['deriveBits'])
    const a = new Uint8Array(await mlsSubtle.deriveBits({ name: 'HKDF', hash: 'SHA-256', salt, info }, ours, 512))
    const b = new Uint8Array(await subtle.deriveBits({ name: 'HKDF', hash: 'SHA-256', salt, info }, theirs, 512))
    expect(Array.from(a)).toEqual(Array.from(b))
  })

  it('AES-GCM matches WebCrypto both ways', async () => {
    const raw = bytes(16, 2)
    const iv = bytes(12, 4)
    const additionalData = bytes(9, 6)
    const data = bytes(70, 8)
    const ours = await mlsSubtle.importKey('raw', raw, { name: 'AES-GCM' }, false, ['encrypt', 'decrypt'])
    const theirs = await subtle.importKey('raw', raw, { name: 'AES-GCM' }, false, ['encrypt', 'decrypt'])
    const a = new Uint8Array(await mlsSubtle.encrypt({ name: 'AES-GCM', iv, additionalData }, ours, data))
    const b = new Uint8Array(await subtle.encrypt({ name: 'AES-GCM', iv, additionalData }, theirs, data))
    expect(Array.from(a)).toEqual(Array.from(b))
    expect(Array.from(new Uint8Array(await mlsSubtle.decrypt({ name: 'AES-GCM', iv, additionalData }, ours, b)))).toEqual(Array.from(data))
  })

  it('refuses what it does not cover', async () => {
    await expect(mlsSubtle.importKey('pkcs8', bytes(4, 1), 'Ed25519', false, ['sign'])).rejects.toThrow()
  })
})
