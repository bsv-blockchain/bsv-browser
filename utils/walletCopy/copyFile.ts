/**
 * Copy with a file (docs/copy-to-phone.md §5.3): for when the two devices can't reach each other.
 * The desktop writes a `.bsvcopy` file; its QR carries the file's key and the recovery phrase (the
 * phrase is never in the file). The phone opens the file and replays it into the same steps a
 * live copy takes.
 *
 *   file  = "BSVCOPY1" ‖ frame*
 *   frame = u32be(length) ‖ AES-256-GCM(key, nonce = gcmNonce(n), ad = "bsv-copy/file" ‖ u64be(n), json)
 *   (json as the live messages carry it: binary fields as {"$b": base64}, protocol.ts encodeMessage)
 *
 * The frames, in order: the offer, each profile's sync chunks, the settings-and-notes bundle, and
 * `done` (which counts the chunks per profile). Reading refuses anything else: a wrong key, a frame
 * out of order or missing (the counter is in the nonce and the associated data), a missing `done`.
 *
 * The chunks are what a brand-new receiver would ask for (`readAllChunks`: offsets from zero,
 * advanced by what each chunk carried). The phone hands them to the toolbox's own sync in order
 * (`replayReader`), which merges them as it would a live copy's.
 *
 * Kept free of platform imports; the phone carries a byte-identical copy.
 */
import { concat, utf8 } from './noise'
import { gcmNonce, type Aead } from './suite'
import { decodeMessage, encodeMessage, type ProfileOffer } from './protocol'

export const FILE_MAGIC = 'BSVCOPY1'
export const FILE_EXTENSION = 'bsvcopy'
/** largest frame (one sync chunk is ~10 MB at most) */
export const MAX_FILE_FRAME = 64 * 1024 * 1024
/**
 * Records per page when reading a wallet to copy. The toolbox pages by offset, so a few big
 * pages read a big wallet about twice as fast as its default 1,000 (50,000 payments: 48 s
 * instead of 86 s); its 10 MB size cap still bounds each page.
 */
export const COPY_PAGE_ITEMS = 5000

export type FileMessage =
  | { t: 'offer', identityKey: string, chain: string, profiles: ProfileOffer[], includes: string[], createdAt: number }
  | { t: 'chunk', profile: number, chunk: unknown }
  | { t: 'local', bundle: unknown }
  | { t: 'done', profiles: Array<{ index: number, chunks: number }> }

export interface CopyFileContents {
  offer: Extract<FileMessage, { t: 'offer' }>
  /** per profile index, its chunks in order */
  chunks: Map<number, unknown[]>
  bundle: unknown
}

const AD_PREFIX = utf8('bsv-copy/file')

function associatedData (n: number): Uint8Array {
  const counter = new Uint8Array(8)
  new DataView(counter.buffer).setBigUint64(0, BigInt(n), false)
  return concat(AD_PREFIX, counter)
}

/** The whole file, sealed under `key` (32 random bytes, a new one for every file). */
export async function sealCopyFile (aead: Aead, key: Uint8Array, contents: CopyFileContents): Promise<Uint8Array> {
  if (key.length !== 32) throw new Error('file key must be 32 bytes')
  const messages: FileMessage[] = [contents.offer]
  const counts: Array<{ index: number, chunks: number }> = []
  for (const profile of contents.offer.profiles) {
    const list = contents.chunks.get(profile.index) ?? []
    for (const chunk of list) messages.push({ t: 'chunk', profile: profile.index, chunk })
    counts.push({ index: profile.index, chunks: list.length })
  }
  messages.push({ t: 'local', bundle: contents.bundle }, { t: 'done', profiles: counts })

  const parts: Uint8Array[] = [utf8(FILE_MAGIC)]
  for (let n = 0; n < messages.length; n++) {
    const sealed = await aead.seal(key, gcmNonce(n), associatedData(n), encodeMessage(messages[n]))
    if (sealed.length > MAX_FILE_FRAME) throw new Error('a part of the copy is too large')
    const length = new Uint8Array(4)
    new DataView(length.buffer).setUint32(0, sealed.length, false)
    parts.push(length, sealed)
  }
  return concat(...parts)
}

export class CopyFileError extends Error {
  constructor (readonly reason: 'not-a-copy' | 'wrong-key' | 'damaged') {
    super(reason)
    this.name = 'CopyFileError'
  }
}

/** Open and check a file: every frame in order, the offer first, `done` last and agreeing with what came before. */
export async function openCopyFile (aead: Aead, key: Uint8Array, file: Uint8Array): Promise<CopyFileContents> {
  const magic = utf8(FILE_MAGIC)
  if (file.length < magic.length || magic.some((b, i) => file[i] !== b)) throw new CopyFileError('not-a-copy')
  const view = new DataView(file.buffer, file.byteOffset, file.byteLength)
  let at = magic.length
  let n = 0
  let offer: CopyFileContents['offer'] | undefined
  let bundle: unknown
  let sawLocal = false
  const chunks = new Map<number, unknown[]>()

  while (at < file.length) {
    if (at + 4 > file.length) throw new CopyFileError('damaged')
    const length = view.getUint32(at, false)
    at += 4
    if (length === 0 || length > MAX_FILE_FRAME || at + length > file.length) throw new CopyFileError('damaged')
    let plain: Uint8Array
    try {
      plain = await aead.open(key, gcmNonce(n), associatedData(n), file.subarray(at, at + length))
    } catch {
      // the first frame failing means the key is wrong; a later one, that the file was changed
      throw new CopyFileError(n === 0 ? 'wrong-key' : 'damaged')
    }
    at += length
    let message: FileMessage
    try { message = decodeMessage<FileMessage>(plain) } catch { throw new CopyFileError('damaged') }

    if (n === 0) {
      if (message.t !== 'offer' || !Array.isArray(message.profiles) || message.profiles.length === 0) throw new CopyFileError('damaged')
      offer = message
      for (const p of message.profiles) chunks.set(p.index, [])
    } else if (message.t === 'chunk' && !sawLocal) {
      const list = chunks.get(message.profile)
      if (!list) throw new CopyFileError('damaged')
      list.push(message.chunk)
    } else if (message.t === 'local' && !sawLocal) {
      sawLocal = true
      bundle = message.bundle
    } else if (message.t === 'done' && sawLocal) {
      if (at !== file.length) throw new CopyFileError('damaged')
      const counted = new Map((message.profiles ?? []).map(p => [p.index, p.chunks]))
      for (const [index, list] of chunks) if (counted.get(index) !== list.length) throw new CopyFileError('damaged')
      return { offer: offer!, chunks, bundle }
    } else {
      throw new CopyFileError('damaged')
    }
    n++
  }
  throw new CopyFileError('damaged') // no `done`: cut short
}

// ---------- the records ----------

/** The toolbox's sync entities, in its dependency order (getSyncChunk's offsets), and each one's field in a chunk. */
export const SYNC_ENTITIES: ReadonlyArray<readonly [name: string, field: string]> = [
  ['provenTx', 'provenTxs'], ['outputBasket', 'outputBaskets'], ['outputTag', 'outputTags'], ['txLabel', 'txLabels'],
  ['transaction', 'transactions'], ['output', 'outputs'], ['txLabelMap', 'txLabelMaps'], ['outputTagMap', 'outputTagMaps'],
  ['certificate', 'certificates'], ['certificateField', 'certificateFields'], ['commission', 'commissions'], ['provenTxReq', 'provenTxReqs'],
]

/** How many records a chunk carries (progress counts these). */
export const itemsIn = (chunk: any): number => SYNC_ENTITIES.reduce((sum, [, field]) => sum + (Array.isArray(chunk?.[field]) ? chunk[field].length : 0), 0)

/**
 * Every chunk a brand-new receiver would ask for, from `getSyncChunk` (the sender's storage):
 * offsets start at zero and grow by what each chunk carried, until a chunk carries nothing.
 */
export async function readAllChunks (
  getSyncChunk: (args: unknown) => Promise<any>,
  who: { identityKey: string, fromStorageIdentityKey: string, toStorageIdentityKey: string },
  limits: { maxRoughSize?: number, maxItems?: number, maxChunks?: number } = {},
  /** records read so far, and how many there are when the storage can count them */
  onProgress?: (records: number, total?: number) => void
): Promise<unknown[]> {
  const offsets = new Map(SYNC_ENTITIES.map(([name]) => [name, 0]))
  const chunks: unknown[] = []
  let records = 0
  let total: number | undefined
  for (let i = 0; i < (limits.maxChunks ?? 100_000); i++) {
    const args = {
      ...who,
      maxRoughSize: limits.maxRoughSize ?? 10_000_000,
      maxItems: limits.maxItems ?? COPY_PAGE_ITEMS,
      offsets: SYNC_ENTITIES.map(([name]) => ({ name, offset: offsets.get(name)! })),
    }
    // the first page also asks for the totals (a storage that can't count leaves them out)
    let chunk = await getSyncChunk(i === 0 ? { ...args, includeTotals: true } : args)
    if (chunk?.totals) { if (Number.isSafeInteger(chunk.totals.totalRecords)) total = chunk.totals.totalRecords; const { totals: _t, ...rest } = chunk; chunk = rest }
    if (itemsIn(chunk) === 0) return chunks
    records += itemsIn(chunk)
    onProgress?.(records, total)
    chunks.push(chunk)
    for (const [name, field] of SYNC_ENTITIES) offsets.set(name, offsets.get(name)! + (Array.isArray(chunk?.[field]) ? chunk[field].length : 0))
  }
  throw new Error('too many chunks')
}

/**
 * A sync reader (what the toolbox's `syncFromReader` takes) that hands back a file's chunks in
 * order, then empty ones: the receiver's own sync decides what to merge, as in a live copy.
 */
export function replayReader (settings: unknown, chunks: unknown[]): { makeAvailable(): Promise<any>, getSyncChunk(args: any): Promise<any> } {
  let next = 0
  return {
    makeAvailable: async () => settings,
    getSyncChunk: async (args: any) => {
      if (next < chunks.length) return chunks[next++]
      // the end: every entity reported, and empty (the toolbox counts a missing one as "not done")
      const end: Record<string, unknown> = { fromStorageIdentityKey: args?.fromStorageIdentityKey, toStorageIdentityKey: args?.toStorageIdentityKey, userIdentityKey: args?.identityKey }
      for (const [, field] of SYNC_ENTITIES) end[field] = []
      return end
    },
  }
}
