/**
 * Old-key generations go only once the new-key snapshot is confirmed, and only the ones
 * proven to be under another key, and only this device's own.
 */
import { Hash, PrivateKey, Utils } from '@bsv/sdk'
import { BackupHttpError } from '@bsv/expo-wallet-toolbox/core/backup/client'
import { emptyChunk, encodeChunk } from '@bsv/expo-wallet-toolbox/core/backup/codec'
import { BACKUP_PROTOCOL, backupKeyId } from '@bsv/expo-wallet-toolbox/core/backup/constants'
import { freshCursor, type PushCursor } from '@bsv/expo-wallet-toolbox/core/backup/cursor'
import { deriveBackupWallet } from '@bsv/expo-wallet-toolbox/core/backup/derive'
import { pruneLegacyGenerations } from '@bsv/expo-wallet-toolbox/core/backup/push'
import type { SyncChunk } from '@bsv/expo-wallet-toolbox/core/toolboxTypes'
import { testEncryptionKey } from './testBackupKey'

const PRIMARY = new PrivateKey(31).toArray('be', 32)
const KEY = testEncryptionKey(PRIMARY, 'main')
const ME = 'a'.repeat(32)
const OTHER = 'b'.repeat(32)
const sha = (b: number[]) => Utils.toHex(Hash.sha256(b))
const chunk = () => emptyChunk('a', 'b', 'user') as SyncChunk

/** A blob as format 2 wrote it: BRC-42 from the primary key, through wallet.encrypt. */
async function oldKeyBlob(): Promise<number[]> {
  const { ciphertext } = await deriveBackupWallet(PRIMARY, 'main').encrypt({
    plaintext: Utils.toArray(JSON.stringify({ chain: 'main', chunk: chunk() }), 'utf8'),
    protocolID: BACKUP_PROTOCOL,
    keyID: backupKeyId('main'),
    counterparty: 'self'
  })
  return ciphertext
}

const newKeyBlob = async (device: string, generation: number) =>
  await encodeChunk(KEY, chunk(), 'main', undefined, undefined, { deviceId: device, generation, seq: 1 })

/** Server stand-in: one blob per (device, generation); the current head is `head`. */
function server(blobs: Record<string, number[]>, head: { generation: number; seq: number; sha: string }, over = {}) {
  const at = (d: string, g: number) => blobs[`${d}/${g}`]
  const devices = Object.keys(blobs).map(k => {
    const [deviceId, g] = k.split('/')
    const generation = Number(g)
    const own = deviceId === ME && generation === head.generation
    return {
      deviceId,
      generation,
      headSeq: own ? head.seq : 1,
      headSha256: own ? head.sha : sha(blobs[k]),
      totalBytes: 1,
      updatedAt: 'z'
    }
  })
  return {
    manifest: jest.fn(async () => devices),
    index: jest.fn(async (d: string, g: number) =>
      at(d, g) ? [{ seq: 1, sha256: sha(at(d, g)), size: at(d, g).length, createdAt: 'z' }] : []
    ),
    blob: jest.fn(async (d: string, g: number) => new Uint8Array(at(d, g))),
    pruneGeneration: jest.fn(async () => {}),
    ...over
  } as any
}

/** A cursor whose generation-3 initial snapshot is complete, two chunks in. */
function confirmedCursor(over: Partial<PushCursor> = {}): PushCursor {
  return {
    ...freshCursor(3),
    legacyPrune: true,
    seq: 2,
    prevSha256: 'c'.repeat(64),
    chunksInGeneration: 2,
    initialChunkCount: 2,
    initialHeadSha256: 'c'.repeat(64),
    ...over
  }
}

describe('pruneLegacyGenerations', () => {
  it("deletes only this device's generations that are under the old key", async () => {
    const client = server(
      {
        [`${ME}/1`]: await oldKeyBlob(),
        [`${ME}/2`]: await newKeyBlob(ME, 2),
        [`${ME}/3`]: await newKeyBlob(ME, 3),
        [`${OTHER}/1`]: await oldKeyBlob()
      },
      { generation: 3, seq: 2, sha: 'c'.repeat(64) }
    )

    const next = await pruneLegacyGenerations(client, KEY, 'main', ME, confirmedCursor())

    expect(client.pruneGeneration).toHaveBeenCalledTimes(1)
    expect(client.pruneGeneration).toHaveBeenCalledWith(ME, 1)
    expect(next.legacyPrune).toBeUndefined()
  })

  it('deletes nothing until the initial snapshot is complete', async () => {
    const client = server({ [`${ME}/1`]: await oldKeyBlob() }, { generation: 3, seq: 2, sha: 'c'.repeat(64) })

    const next = await pruneLegacyGenerations(
      client,
      KEY,
      'main',
      ME,
      confirmedCursor({ initialChunkCount: undefined })
    )

    expect(client.pruneGeneration).not.toHaveBeenCalled()
    expect(next.legacyPrune).toBe(true)
  })

  it("deletes nothing while the server's head differs from what this device wrote", async () => {
    for (const head of [
      { generation: 3, seq: 1, sha: 'c'.repeat(64) },
      { generation: 3, seq: 2, sha: 'd'.repeat(64) }
    ]) {
      const client = server({ [`${ME}/1`]: await oldKeyBlob(), [`${ME}/3`]: [1] }, head)

      const next = await pruneLegacyGenerations(client, KEY, 'main', ME, confirmedCursor())

      expect(client.pruneGeneration).not.toHaveBeenCalled()
      expect(next.legacyPrune).toBe(true)
    }
  })

  it('keeps a generation whose blob fails the digest check, which is not proof of another key', async () => {
    const old = await oldKeyBlob()
    const client = server(
      { [`${ME}/1`]: old, [`${ME}/3`]: [1] },
      { generation: 3, seq: 2, sha: 'c'.repeat(64) },
      {
        index: jest.fn(async () => [{ seq: 1, sha256: 'f'.repeat(64), size: old.length, createdAt: 'z' }])
      }
    )

    await pruneLegacyGenerations(client, KEY, 'main', ME, confirmedCursor())

    expect(client.pruneGeneration).not.toHaveBeenCalled()
  })

  it('stays pending when the server refuses, so a later pass tries again', async () => {
    const client = server(
      { [`${ME}/1`]: await oldKeyBlob(), [`${ME}/3`]: [1] },
      { generation: 3, seq: 2, sha: 'c'.repeat(64) },
      {
        pruneGeneration: jest.fn(async () => {
          throw new BackupHttpError(409, 'ERR_RETENTION_GUARD', 'generation is within the retained window')
        })
      }
    )

    const next = await pruneLegacyGenerations(client, KEY, 'main', ME, confirmedCursor())

    expect(client.pruneGeneration).toHaveBeenCalledWith(ME, 1)
    expect(next.legacyPrune).toBe(true)
  })
})
