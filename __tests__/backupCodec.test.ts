import { PrivateKey, Utils } from '@bsv/sdk'
import {
  CHUNK_ENTITIES,
  decodeChunk,
  decodeEntry,
  emptyChunk,
  encodeChunk,
  isEmptyChunk
} from '@bsv/expo-wallet-toolbox/core/backup/codec'
import type { SyncChunk } from '@bsv/expo-wallet-toolbox/core/toolboxTypes'
import { testEncryptionKey } from './testBackupKey'

const KEY = new PrivateKey(7).toArray('be', 32)

/** Every byte value, so a lossy encoding cannot slip through. */
const ALL_BYTES = Array.from({ length: 256 }, (_, i) => i)

function chunkWithBinary(): SyncChunk {
  const base = emptyChunk('from', 'to', 'user') as unknown as Record<string, unknown>
  base.provenTxs = [
    {
      provenTxId: 1,
      txid: 'deadbeefcafe',
      height: 800000,
      index: 0,
      merklePath: ALL_BYTES,
      rawTx: ALL_BYTES,
      blockHash: 'abc'
    }
  ]
  return base as unknown as SyncChunk
}

describe('backup chunk codec', () => {
  it('round-trips binary fields byte-exactly', async () => {
    const w = testEncryptionKey(KEY, 'main')
    const decoded = await decodeChunk(w, await encodeChunk(w, chunkWithBinary(), 'main'), 'main')

    expect(decoded.provenTxs?.[0].rawTx).toEqual(ALL_BYTES)
    expect(decoded.provenTxs?.[0].merklePath).toEqual(ALL_BYTES)
  })

  it('returns binary fields as number[], not Uint8Array', async () => {
    // The toolbox's processSyncChunk expects number[]; handing it a typed array would
    // fail deep inside storage rather than here.
    const w = testEncryptionKey(KEY, 'main')
    const decoded = await decodeChunk(w, await encodeChunk(w, chunkWithBinary(), 'main'), 'main')

    expect(Array.isArray(decoded.provenTxs?.[0].rawTx)).toBe(true)
    expect(decoded.provenTxs?.[0].rawTx).not.toBeInstanceOf(Uint8Array)
  })

  it('revives created_at/updated_at as Date instances', async () => {
    // BinaryJson has no Date support: encode writes ISO strings. The merge
    // entities call .getTime() on these columns (EntityProvenTxReq.mergeExisting
    // crashed the real on-device restore on a string), so decode must revive
    // them. Other string fields must stay strings.
    const w = testEncryptionKey(KEY, 'main')
    const base = emptyChunk('from', 'to', 'user') as unknown as Record<string, unknown>
    base.provenTxReqs = [
      {
        provenTxReqId: 1,
        created_at: new Date('2026-01-02T03:04:05.000Z'),
        updated_at: new Date('2026-02-03T04:05:06.000Z'),
        txid: 'aa',
        status: 'completed',
        attempts: 0,
        notified: false,
        history: '{}',
        notify: '{}',
        rawTx: ALL_BYTES
      }
    ]
    const decoded = await decodeChunk(w, await encodeChunk(w, base as unknown as SyncChunk, 'main'), 'main')
    const req = decoded.provenTxReqs?.[0] as any
    expect(req.created_at).toBeInstanceOf(Date)
    expect(req.updated_at).toBeInstanceOf(Date)
    expect(req.updated_at.getTime()).toBe(new Date('2026-02-03T04:05:06.000Z').getTime())
    expect(typeof req.txid).toBe('string')
    expect(typeof req.history).toBe('string')
  })

  it('packs byte arrays instead of expanding them to decimal', async () => {
    // Without packing, binaryJsonReplacer ignores number[] — every binary field on the
    // toolbox's tables is typed number[] — and each byte costs ~2.9 characters as decimal
    // against ~1.37 as base64. On a realistically sized transaction the payload should
    // therefore land near half the naive size; 0.7 leaves room for the JSON envelope and
    // the 48-byte AES-GCM overhead without making the test meaningless.
    const w = testEncryptionKey(KEY, 'main')
    const chunk = emptyChunk('a', 'b', 'c') as unknown as Record<string, unknown>
    const rawTx = Array.from({ length: 2048 }, (_, i) => i % 256)
    chunk.provenTxs = [{ provenTxId: 1, txid: 'ab', height: 1, index: 0, rawTx, merklePath: rawTx }]

    const packed = (await encodeChunk(w, chunk as unknown as SyncChunk, 'main')).length
    const naive = JSON.stringify(chunk).length

    expect(packed).toBeLessThan(naive * 0.7)
  })

  it('preserves all twelve entity arrays', async () => {
    // The toolbox's consumer loops forever on an undefined entity array rather than
    // treating it as empty, so every one must survive the round trip.
    const w = testEncryptionKey(KEY, 'main')
    const decoded = (await decodeChunk(
      w,
      await encodeChunk(w, chunkWithBinary(), 'main'),
      'main'
    )) as unknown as Record<string, unknown>

    for (const name of CHUNK_ENTITIES) {
      expect(Array.isArray(decoded[name])).toBe(true)
    }
  })

  it('leaves short numeric arrays untouched in value', async () => {
    const w = testEncryptionKey(KEY, 'main')
    const chunk = emptyChunk('a', 'b', 'c') as unknown as Record<string, unknown>
    chunk.outputs = [{ outputId: 1, tags: [1, 2, 3], vout: 0 }]

    const decoded = (await decodeChunk(
      w,
      await encodeChunk(w, chunk as unknown as SyncChunk, 'main'),
      'main'
    )) as unknown as Record<string, any>
    expect(decoded.outputs[0].tags).toEqual([1, 2, 3])
  })

  it('round-trips a long non-byte numeric array unchanged', async () => {
    // Values above 255 must not be mistaken for bytes.
    const w = testEncryptionKey(KEY, 'main')
    const big = Array.from({ length: 64 }, (_, i) => 1000 + i)
    const chunk = emptyChunk('a', 'b', 'c') as unknown as Record<string, unknown>
    chunk.outputs = [{ heights: big }]

    const decoded = (await decodeChunk(
      w,
      await encodeChunk(w, chunk as unknown as SyncChunk, 'main'),
      'main'
    )) as unknown as Record<string, any>
    expect(decoded.outputs[0].heights).toEqual(big)
  })

  it('round-trips a byte-like id array losslessly', async () => {
    // A long array of small integers is packed as bytes; it must come back identical.
    const w = testEncryptionKey(KEY, 'main')
    const ids = Array.from({ length: 100 }, (_, i) => i % 200)
    const chunk = emptyChunk('a', 'b', 'c') as unknown as Record<string, unknown>
    chunk.outputs = [{ ids }]

    const decoded = (await decodeChunk(
      w,
      await encodeChunk(w, chunk as unknown as SyncChunk, 'main'),
      'main'
    )) as unknown as Record<string, any>
    expect(decoded.outputs[0].ids).toEqual(ids)
  })

  it('produces ciphertext another wallet cannot read', async () => {
    const mine = testEncryptionKey(KEY, 'main')
    const theirs = testEncryptionKey(new PrivateKey(8).toArray('be', 32), 'main')

    await expect(decodeChunk(theirs, await encodeChunk(mine, chunkWithBinary(), 'main'), 'main')).rejects.toThrow()
  })

  it('produces ciphertext the other network cannot read', async () => {
    // The network-separation property at the codec level: a blob written on mainnet must
    // not decrypt for the same seed operating on testnet. The keyID folds the chain into
    // the derivation, so this fails at decryption, before any label is even consulted.
    const main = testEncryptionKey(KEY, 'main')
    const test = testEncryptionKey(KEY, 'test')

    await expect(decodeChunk(test, await encodeChunk(main, chunkWithBinary(), 'main'), 'test')).rejects.toThrow()
  })

  it('rejects a decrypted payload whose chain label disagrees', async () => {
    // Belt and braces behind the per-chain key: if a future refactor ever collapsed the
    // derivations back onto one key, the label inside the plaintext still stops a
    // cross-network restore. Forge that exact scenario: a payload labeled 'test',
    // encrypted under the MAIN keyID, presented to a 'main' decode.
    const w = testEncryptionKey(KEY, 'main')
    const forged = {
      chain: 'test',
      chunk: emptyChunk('a', 'b', 'c')
    }
    const { ciphertext } = { ciphertext: w.encrypt(Utils.toArray(JSON.stringify(forged), 'utf8')) as number[] }

    await expect(decodeChunk(w, ciphertext, 'main')).rejects.toThrow(/chain/)
  })

  it('does not leak plaintext into the ciphertext', async () => {
    const w = testEncryptionKey(KEY, 'main')
    const ct = await encodeChunk(w, chunkWithBinary(), 'main')

    expect(Buffer.from(ct).toString('utf8')).not.toContain('deadbeefcafe')
    expect(Buffer.from(ct).toString('utf8')).not.toContain('provenTxs')
  })

  it('recognises an empty chunk as the completion sentinel', () => {
    expect(isEmptyChunk(emptyChunk('a', 'b', 'c'))).toBe(true)
    expect(isEmptyChunk(chunkWithBinary())).toBe(false)
  })
})

describe('backup chunk seals', () => {
  it('round-trips a chunk with a seal, in the same envelope', async () => {
    const w = testEncryptionKey(KEY, 'main')
    const seal = { generation: 3, initialChunkCount: 17 }
    const ciphertext = await encodeChunk(w, chunkWithBinary(), 'main', seal)

    const decoded = await decodeEntry(w, ciphertext, 'main')

    expect(decoded.kind).toBe('chunk')
    expect(decoded.seal).toEqual(seal)
    expect(decoded.chunk.provenTxs?.[0].txid).toBe('deadbeefcafe')
  })

  it('decodes a chunk with no seal exactly as decodeChunk always has, with seal undefined', async () => {
    const w = testEncryptionKey(KEY, 'main')
    const ciphertext = await encodeChunk(w, chunkWithBinary(), 'main')

    const decoded = await decodeEntry(w, ciphertext, 'main')
    const direct = await decodeChunk(w, ciphertext, 'main')

    expect(decoded.kind).toBe('chunk')
    expect(decoded.seal).toBeUndefined()
    expect(decoded.chunk).toEqual(direct)
  })

  it('old-format ciphertext (no seal field at all) decodes unchanged', async () => {
    // Simulates a blob written before sealing existed: the {chain, chunk} envelope with no
    // third field. decodeEntry must not choke on its absence.
    const w = testEncryptionKey(KEY, 'main')
    const ciphertext = await encodeChunk(w, chunkWithBinary(), 'main', undefined)

    const decoded = await decodeEntry(w, ciphertext, 'main')

    expect(decoded).toEqual({ kind: 'chunk', chunk: await decodeChunk(w, ciphertext, 'main'), seal: undefined })
  })

  it('rejects a malformed seal', async () => {
    const w = testEncryptionKey(KEY, 'main')
    // emptyChunk carries no binary fields, so it needs no packing to forge by hand.
    const forged = { chain: 'main', chunk: emptyChunk('a', 'b', 'c'), seal: { generation: 'x' } }
    const { ciphertext } = { ciphertext: w.encrypt(Utils.toArray(JSON.stringify(forged), 'utf8')) as number[] }

    await expect(decodeEntry(w, ciphertext, 'main')).rejects.toThrow(/seal is malformed/)
  })
})

describe('XR-011: backup chunk appData', () => {
  const appData = {
    localpayPending: '[{"id":"p1","status":"pending"}]',
    peerpayOutbox: '[{"id":"o1","status":"unsent"}]',
    receiveIssuedDates: ['2026-08-01', '2026-09-01']
  }

  it('round-trips the contacts in appData, encrypted with the rest', async () => {
    const w = testEncryptionKey(KEY, 'main')
    const withContacts = {
      ...appData,
      contacts:
        '[{"identityKey":"02aa","name":"Ana","source":"pay","favourite":true,"createdAt":"2026-10-01T00:00:00Z","updatedAt":"2026-10-02T00:00:00Z"}]'
    }
    const ciphertext = await encodeChunk(w, chunkWithBinary(), 'main', undefined, withContacts)
    const decoded = await decodeEntry(w, ciphertext, 'main')
    expect(decoded.appData).toEqual(withContacts)
  })

  it('round-trips the wallet look in appData, and refuses one that is not a string', async () => {
    const w = testEncryptionKey(KEY, 'main')
    const withLook = { ...appData, walletLook: '{"avatarPortrait":"whale"}' }
    const ciphertext = await encodeChunk(w, chunkWithBinary(), 'main', undefined, withLook)
    const decoded = await decodeEntry(w, ciphertext, 'main')
    expect(decoded.appData).toEqual(withLook)
    const bad = await encodeChunk(w, chunkWithBinary(), 'main', undefined, { ...appData, walletLook: 7 } as never)
    await expect(decodeEntry(w, bad, 'main')).rejects.toThrow('backup appData.walletLook is malformed')
  })

  it('round-trips appData in the same envelope as the chunk', async () => {
    const w = testEncryptionKey(KEY, 'main')
    const ciphertext = await encodeChunk(w, chunkWithBinary(), 'main', undefined, appData)

    const decoded = await decodeEntry(w, ciphertext, 'main')

    expect(decoded.kind).toBe('chunk')
    expect(decoded.appData).toEqual(appData)
    expect(decoded.chunk.provenTxs?.[0].txid).toBe('deadbeefcafe')
  })

  it('round-trips appData alongside a seal, in the same envelope as both', async () => {
    const w = testEncryptionKey(KEY, 'main')
    const seal = { generation: 3, initialChunkCount: 17 }
    const ciphertext = await encodeChunk(w, chunkWithBinary(), 'main', seal, appData)

    const decoded = await decodeEntry(w, ciphertext, 'main')

    expect(decoded.seal).toEqual(seal)
    expect(decoded.appData).toEqual(appData)
  })

  it('older-reader tolerance: decodeChunk (predates appData) still returns the same chunk from an appData-carrying entry', async () => {
    // decodeChunk is the thin wrapper every reader used before appData existed (see its own
    // docs). A writer that now always includes appData must not change what decodeChunk
    // returns for existing callers/tests that only ever cared about the chunk.
    const w = testEncryptionKey(KEY, 'main')
    const ciphertext = await encodeChunk(w, chunkWithBinary(), 'main', undefined, appData)

    const viaDecodeChunk = await decodeChunk(w, ciphertext, 'main')
    const viaDecodeEntry = await decodeEntry(w, ciphertext, 'main')

    expect(viaDecodeChunk).toEqual(viaDecodeEntry.chunk)
  })

  it('an appData of undefined serialises to the exact old-format envelope (no appData field at all)', async () => {
    // encodeChunk itself only drops `undefined` (JSON.stringify's own behaviour) — it is
    // pushOnce's job to turn "nothing app-owned queued" into literally `undefined` rather
    // than an empty object before calling encodeChunk (see appData.ts's isEmptyAppData,
    // exercised directly in appData.test.ts). This test pins encodeChunk's half of that
    // contract: passing undefined must decode with appData omitted, exactly like a
    // pre-XR-011 blob.
    const w = testEncryptionKey(KEY, 'main')
    const withUndefined = await encodeChunk(w, chunkWithBinary(), 'main', undefined, undefined)

    expect((await decodeEntry(w, withUndefined, 'main')).appData).toBeUndefined()
  })

  it('old-format ciphertext (no appData field at all) decodes with appData undefined', async () => {
    const w = testEncryptionKey(KEY, 'main')
    const ciphertext = await encodeChunk(w, chunkWithBinary(), 'main')

    const decoded = await decodeEntry(w, ciphertext, 'main')

    expect(decoded.appData).toBeUndefined()
  })

  it('rejects a malformed appData.localpayPending', async () => {
    const w = testEncryptionKey(KEY, 'main')
    const forged = { chain: 'main', chunk: emptyChunk('a', 'b', 'c'), appData: { localpayPending: 123 } }
    const { ciphertext } = { ciphertext: w.encrypt(Utils.toArray(JSON.stringify(forged), 'utf8')) as number[] }

    await expect(decodeEntry(w, ciphertext, 'main')).rejects.toThrow(/appData\.localpayPending is malformed/)
  })

  it('rejects a malformed appData.receiveIssuedDates', async () => {
    const w = testEncryptionKey(KEY, 'main')
    const forged = { chain: 'main', chunk: emptyChunk('a', 'b', 'c'), appData: { receiveIssuedDates: ['ok', 5] } }
    const { ciphertext } = { ciphertext: w.encrypt(Utils.toArray(JSON.stringify(forged), 'utf8')) as number[] }

    await expect(decodeEntry(w, ciphertext, 'main')).rejects.toThrow(/appData\.receiveIssuedDates is malformed/)
  })

  it('does not leak appData plaintext into the ciphertext', async () => {
    const w = testEncryptionKey(KEY, 'main')
    const ct = await encodeChunk(w, chunkWithBinary(), 'main', undefined, appData)

    expect(Buffer.from(ct).toString('utf8')).not.toContain('localpayPending')
    expect(Buffer.from(ct).toString('utf8')).not.toContain('2026-08-01')
  })
})
