/**
 * Copy from BSV Desktop (docs/copy-to-phone.md, in bsv-desktop): the phone's side of the protocol.
 *
 * - The shared files (noise, protocol, session, suite) are byte-identical to BSV Desktop's: their
 *   SHA-256 is pinned here and in bsv-desktop's test/walletCopyShared.test.ts. Change both, or neither.
 * - The phone's AES-GCM (quick-crypto's API; Node's under Jest) reproduces the official Noise vector.
 * - A whole copy between the phone suite and the desktop's (WebCrypto) suite: they interoperate.
 */
import crypto from 'crypto'
import fs from 'fs'
import path from 'path'
import fixture from './fixtures/noise-nkpsk0-25519-aesgcm-sha256.json'
import { NKpsk0Initiator, NKpsk0Responder, type NoiseKeyPair, type NoiseSuite } from '../utils/walletCopy/noise'
import { gcmNonce, secp256k1Suite, webCryptoAead } from '../utils/walletCopy/suite'
import { nativeAead } from '../utils/walletCopy/nativeAead'
import { acceptAsResponder, connectAsInitiator, encodeInvite, makeInvite, parseInvite, type FramePipe, type ProfileOffer } from '../utils/walletCopy/protocol'
import { runReceiver, runSender } from '../utils/walletCopy/session'
import { openCopyFile, replayReader, sealCopyFile } from '../utils/walletCopy/copyFile'
import { errorCode } from '../utils/walletCopy/errors'

/** SHA-256 of the files shared with bsv-desktop (src/lib/services/walletCopy/). */
export const SHARED_FILES: Record<string, string> = {
  'copyFile.ts': 'ed21f1b7c5c5bc5cb376167dda401f1480e481d592fe0aa8a701dc09b4c38e15',
  'noise.ts': '78beca4d76c7db0cc4eff12866f93acf3d58b3cbaeed5775f7ab4f27650f51d9',
  'protocol.ts': 'fd0ee7f81c74522ae830be5cfdffb0b494c0cd52c01d3b574ec2071ec1edd5c1',
  'session.ts': '913f5cd405cc7462885a6fea262f94b35544dfa1d5ec9495b68a45512a9242b5',
  'suite.ts': 'a7f3eb35db3bbc71584509f234d64bca4b02da259c47f1d0493b448e8548aed0',
}

const hex = (h: string) => Uint8Array.from(Buffer.from(h, 'hex'))
const toHex = (b: Uint8Array) => Buffer.from(b).toString('hex')
const X25519_PKCS8 = Buffer.from('302e020100300506032b656e04220420', 'hex')
const X25519_SPKI = Buffer.from('302a300506032b656e032100', 'hex')
const priv = (raw: Uint8Array) => crypto.createPrivateKey({ key: Buffer.concat([X25519_PKCS8, raw]), format: 'der', type: 'pkcs8' })
const x25519 = (raw: Uint8Array): NoiseKeyPair => {
  const pub = crypto.createPublicKey(priv(raw)).export({ format: 'der', type: 'spki' }) as Buffer
  return { privateKey: raw, publicKey: Uint8Array.from(pub.subarray(pub.length - 32)) }
}

describe('wallet copy (phone)', () => {
  it('shares its protocol files with BSV Desktop byte for byte', () => {
    for (const [file, sum] of Object.entries(SHARED_FILES)) {
      const bytes = fs.readFileSync(path.join(__dirname, '../utils/walletCopy', file))
      expect([file, crypto.createHash('sha256').update(bytes).digest('hex')]).toEqual([file, sum])
    }
  })

  it('reproduces the official Noise vector with the phone\'s AES-GCM', async () => {
    const v = fixture.vector
    const suite: NoiseSuite = {
      name: '25519_AESGCM_SHA256', publicKeyLength: 32,
      generateKeyPair: () => x25519(Uint8Array.from(crypto.randomBytes(32))),
      dh: (p, pub) => Uint8Array.from(crypto.diffieHellman({ privateKey: priv(p), publicKey: crypto.createPublicKey({ key: Buffer.concat([X25519_SPKI, pub]), format: 'der', type: 'spki' }) })),
      hash: d => Uint8Array.from(crypto.createHash('sha256').update(d).digest()),
      hmac: (k, d) => Uint8Array.from(crypto.createHmac('sha256', k).update(d).digest()),
      encrypt: (k, n, ad, pt) => nativeAead.seal(k, gcmNonce(n), ad, pt),
      decrypt: (k, n, ad, ct) => nativeAead.open(k, gcmNonce(n), ad, ct),
    }
    const rs = x25519(hex(v.resp_static))
    const i = new NKpsk0Initiator({ suite, prologue: hex(v.init_prologue), psk: hex(v.init_psks[0]), responderStatic: rs.publicKey, ephemeral: x25519(hex(v.init_ephemeral)) })
    const r = new NKpsk0Responder({ suite, prologue: hex(v.resp_prologue), psk: hex(v.resp_psks[0]), staticKeyPair: rs, ephemeral: x25519(hex(v.resp_ephemeral)) })
    const m1 = await i.writeMessage1(hex(v.messages[0].payload))
    expect(toHex(m1)).toBe(v.messages[0].ciphertext)
    await r.readMessage1(m1)
    const { message: m2 } = await r.writeMessage2(hex(v.messages[1].payload))
    expect(toHex(m2)).toBe(v.messages[1].ciphertext)
    expect(toHex((await i.readMessage2(m2)).handshakeHash)).toBe(v.handshake_hash)
  })

  it('copies a wallet from a desktop running the WebCrypto suite', async () => {
    const phoneSuite = secp256k1Suite(nativeAead)
    const desktopSuite = secp256k1Suite(webCryptoAead)
    const { invite, staticKeyPair } = makeInvite(desktopSuite, 'pull', 'MacBook Pro')
    const parsed = parseInvite(encodeInvite(invite))
    if (parsed.kind !== 'live') throw new Error('parse')
    const queues = [[] as Uint8Array[], [] as Uint8Array[]]
    const waiters = [[] as Array<(f: Uint8Array) => void>, [] as Array<(f: Uint8Array) => void>]
    const pipe = (me: 0 | 1): FramePipe => ({
      send: async f => { const w = waiters[1 - me].shift(); if (w) w(f); else queues[1 - me].push(f) },
      next: async () => queues[me].shift() ?? await new Promise(res => waiters[me].push(res)),
      close: () => {},
    })
    const profiles: ProfileOffer[] = [{ index: 0, name: 'main', identityKey: '02'.padEnd(66, 'a'), settings: { storageIdentityKey: 'desk' } }]
    const mnemonic = 'abandon '.repeat(11) + 'about'
    let got = ''
    const [sent, received] = await Promise.all([
      (async () => runSender(await acceptAsResponder(desktopSuite, pipe(0), invite, staticKeyPair, { name: 'MacBook Pro', platform: 'macos' }), {
        approve: async () => true,
        offer: async () => ({ identityKey: profiles[0].identityKey, chain: 'main', profiles, includes: ['records'] }),
        mnemonic: async () => mnemonic,
        syncChunk: async () => ({ rows: 'x'.repeat(120_000) }),
        localBundle: async () => ({ v: 1 }),
      }))(),
      (async () => runReceiver(await connectAsInitiator(phoneSuite, pipe(1), parsed.invite, { name: 'iPhone', platform: 'ios' }), {
        showCode: () => {}, confirmWallet: async () => true,
        createWallet: async m => { got = m },
        syncProfile: async (_p, reader) => { const c = await reader.getSyncChunk({}); expect(c.rows).toHaveLength(120_000); return { inserts: 1, updates: 0 } },
        applyLocal: async () => {},
      }))(),
    ])
    expect(got).toBe(mnemonic)
    expect(sent.profiles).toEqual(received.profiles)
  })
})

import { phoneSettingsFromDesktop } from '../utils/walletCopy/localBundle'

describe('wallet copy: desktop settings onto the phone', () => {
  const tx = 'a'.repeat(64)
  const local = { format: 'bsv-copy-local', v: 1, profiles: { 0: { createdAt: 1700000000000, items: {
    notes: { main: JSON.stringify({ [tx]: ' lunch ', nottxid: 'x' }), test: JSON.stringify({ ['b'.repeat(64)]: 'test only' }) },
    blockedApps: { '': JSON.stringify({ v: 1, apps: [{ origin: 'spam.example', blockedAt: 5 }, { origin: 7 }] }) },
    display: { hideBalance: '1' },
    walletLook: { color: 'teal', label: 'main' },
  } } } }

  it('carries notes for this network, blocked apps, Hide balance and the colour', () => {
    expect(phoneSettingsFromDesktop(local, 0, 'main')).toEqual({
      v: 1, savedAt: 1700000000000, txNotes: { [tx]: 'lunch' }, blockedApps: [{ origin: 'spam.example', blockedAt: 5 }], hideBalance: true, profileColor: 'teal',
    })
  })
  it('nothing for a profile it doesn\'t have, or a bundle it doesn\'t know', () => {
    expect(phoneSettingsFromDesktop(local, 3, 'main')).toBeUndefined()
    expect(phoneSettingsFromDesktop({ format: 'other' }, 0, 'main')).toBeUndefined()
    expect(phoneSettingsFromDesktop(null, 0, 'main')).toBeUndefined()
  })
})

describe('wallet copy: a file from BSV Desktop', () => {
  const offer = { t: 'offer' as const, identityKey: '02'.padEnd(66, '1'), chain: 'main', includes: ['records'], createdAt: 1,
    profiles: [{ index: 0, name: 'main', identityKey: '02'.padEnd(66, '1'), settings: { storageIdentityKey: 'd' } }] }

  it('opens a file the desktop sealed (WebCrypto) with the phone\'s AES-GCM, and replays its chunks then an end', async () => {
    const key = Uint8Array.from(crypto.randomBytes(32))
    const file = await sealCopyFile(webCryptoAead, key, { offer, chunks: new Map([[0, [{ outputs: [1] }, { outputs: [2] }]]]), bundle: { format: 'bsv-copy-local' } })
    const opened = await openCopyFile(nativeAead, key, file)
    const reader = replayReader(opened.offer.profiles[0].settings, opened.chunks.get(0)!)
    expect(await reader.makeAvailable()).toEqual({ storageIdentityKey: 'd' })
    expect(await reader.getSyncChunk({})).toEqual({ outputs: [1] })
    expect(await reader.getSyncChunk({})).toEqual({ outputs: [2] })
    const end = await reader.getSyncChunk({ identityKey: 'k' })
    expect(end.outputs).toEqual([])
    expect(end.provenTxReqs).toEqual([])
  })

  it('a wrong key reads as wrong-key, by name (no instanceof)', async () => {
    const file = await sealCopyFile(webCryptoAead, Uint8Array.from(crypto.randomBytes(32)), { offer, chunks: new Map(), bundle: null })
    const error = await openCopyFile(nativeAead, Uint8Array.from(crypto.randomBytes(32)), file).catch(e => e)
    expect(errorCode(error, 'x')).toBe('file-wrong-key')
  })
})
