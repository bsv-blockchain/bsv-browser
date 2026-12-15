/**
 * The two sides of a copy (docs/copy-to-phone.md §4.4), over an open `CopyChannel`.
 *
 * - The **sender** has the wallet. It waits for the person to approve the matching code, offers
 *   the wallet (identity, chosen profiles, what comes along), then answers the receiver's
 *   requests: the phrase, sync chunks per profile, and the settings-and-notes bundle.
 * - The **receiver** gets it. It shows the offer ("Is this your wallet?"), takes the phrase,
 *   builds the wallet, then pulls each profile's records through the wallet toolbox's own
 *   storage sync (`syncFromReader`), with a reader whose `getSyncChunk` asks the sender.
 *
 * Neither side knows about screens, storage or keys: the app passes those in. Kept free of
 * platform imports; the phone carries a byte-identical copy.
 */
import type { CopyChannel, CopyMessage, ProfileOffer } from './protocol'
import { itemsIn } from './copyFile'

export type CopyErrorCode = 'declined' | 'rejected' | 'expired' | 'busy' | 'version' | 'wallet-type' | 'storage' | 'internal' | 'protocol'

export class CopyError extends Error {
  constructor (readonly code: CopyErrorCode, message?: string) {
    super(message ?? code)
    this.name = 'CopyError'
  }
}

const ERROR_CODES: readonly string[] = ['declined', 'rejected', 'expired', 'busy', 'version', 'wallet-type', 'storage', 'internal', 'protocol']

type Received = Awaited<ReturnType<CopyChannel['receive']>>

async function expect<T extends Received['t']> (channel: CopyChannel, ...types: T[]): Promise<Extract<Received, { t: T }>> {
  const message = await channel.receive()
  if (message.t === 'error') throw new CopyError(ERROR_CODES.includes(message.code) ? message.code as CopyErrorCode : 'protocol', `peer: ${message.code}`)
  if (!(types as string[]).includes(message.t)) throw new CopyError('protocol', `unexpected ${message.t}`)
  return message as Extract<Received, { t: T }>
}

async function fail (channel: CopyChannel, code: CopyErrorCode): Promise<never> {
  try { await channel.send({ t: 'error', code }) } catch { /* the peer may be gone */ }
  throw new CopyError(code)
}

// ---------- sender ----------

export interface SenderDeps {
  /** show "Does your phone show 4719?" and resolve with the person's answer */
  approve(code: string, peer: CopyChannel['peer']): Promise<boolean>
  /** what's offered: the wallet's identity, its network and the chosen profiles */
  offer(): Promise<{ identityKey: string, chain: string, profiles: ProfileOffer[], includes: string[], messages?: { w: string, chats: number } }>
  /** the recovery phrase, read only now (after approval and the receiver's accept) */
  mnemonic(): Promise<string>
  /**
   * one sync chunk from this profile's storage. If the storage can count (the toolbox's
   * `includeTotals`), the first chunk may carry `totals.totalRecords`: it's sent on as `progress`.
   */
  syncChunk(profile: ProfileOffer, args: unknown): Promise<unknown>
  /** the settings-and-notes bundle */
  localBundle(): Promise<unknown>
  /** Messages' side of a device link (made on the first request; closed when the copy ends) */
  linkMessages?(w: string): { handle(request: unknown): Promise<unknown>, close(): void } | null
  onStage?(stage: 'waiting-approval' | 'offered' | 'sending' | 'messages' | 'done', detail?: { profile?: number, chunks?: number, records?: number, total?: number }): void
}

export interface SenderResult { profiles: Array<{ index: number, inserts: number, updates: number }> }

export async function runSender (channel: CopyChannel, deps: SenderDeps): Promise<SenderResult> {
  deps.onStage?.('waiting-approval')
  if (!(await deps.approve(channel.code, channel.peer))) {
    await channel.send({ t: 'declined' })
    throw new CopyError('declined')
  }
  await channel.send({ t: 'approved' })
  const offer = await deps.offer()
  await channel.send({ t: 'offer', ...offer })
  deps.onStage?.('offered')
  const answer = await expect(channel, 'accept', 'reject')
  if (answer.t === 'reject') throw new CopyError('rejected')

  await channel.send({ t: 'secret', mnemonic: await deps.mnemonic() })
  deps.onStage?.('sending')
  const chunks = new Map<number, number>()
  const records = new Map<number, number>()
  const totals = new Map<number, number>()
  let link: { handle(request: unknown): Promise<unknown>, close(): void } | null | undefined
  try {
  for (;;) {
    const request = await expect(channel, 'sync', 'local', 'msg', 'done')
    if (request.t === 'msg') {
      // Only what was offered: Messages for the profile named in the offer.
      if (link === undefined) link = offer.messages ? deps.linkMessages?.(offer.messages.w) ?? null : null
      deps.onStage?.('messages')
      const reply = link ? await link.handle(request.req).catch(() => ({ k: 'error', reason: 'internal' })) : { k: 'error', reason: 'not offered' }
      await channel.send({ t: 'msg', reply })
    } else if (request.t === 'sync') {
      const profile = offer.profiles.find(p => p.index === request.profile)
      if (!profile) return await fail(channel, 'protocol')
      let chunk: any
      try { chunk = await deps.syncChunk(profile, request.args) } catch { return await fail(channel, 'storage') }
      const total = chunk?.totals?.totalRecords
      if (chunk?.totals) { const { totals: _t, ...rest } = chunk; chunk = rest }
      if (Number.isSafeInteger(total) && !totals.has(profile.index)) {
        totals.set(profile.index, total)
        await channel.send({ t: 'progress', profile: profile.index, total })
      }
      await channel.send({ t: 'chunk', profile: profile.index, chunk })
      chunks.set(profile.index, (chunks.get(profile.index) ?? 0) + 1)
      records.set(profile.index, (records.get(profile.index) ?? 0) + itemsIn(chunk))
      deps.onStage?.('sending', { profile: profile.index, chunks: chunks.get(profile.index), records: records.get(profile.index), total: totals.get(profile.index) })
    } else if (request.t === 'local') {
      await channel.send({ t: 'local', bundle: await deps.localBundle() })
    } else {
      await channel.send({ t: 'bye' })
      deps.onStage?.('done')
      return { profiles: request.profiles }
    }
  }
  } finally {
    link?.close()
  }
}

// ---------- receiver ----------

/** What the wallet toolbox's `syncFromReader` needs from the other side (WalletStorageSyncReader). */
export interface CopySyncReader {
  makeAvailable(): Promise<any>
  getSyncChunk(args: any): Promise<any>
}

export interface ReceiverDeps {
  /** "Check that your computer shows 4719": shown while the sender decides */
  showCode(code: string, peer: CopyChannel['peer']): void
  /** "Is this your wallet?" with the identity fingerprint and profile names */
  confirmWallet(offer: Extract<CopyMessage, { t: 'offer' }>): Promise<boolean>
  /** build the wallet from the phrase, with these profiles (names, colours) */
  createWallet(mnemonic: string, offer: Extract<CopyMessage, { t: 'offer' }>): Promise<void>
  /** run the toolbox's storage sync for this profile from `reader`; resolve with its counts */
  syncProfile(profile: ProfileOffer, reader: CopySyncReader): Promise<{ inserts: number, updates: number }>
  /** merge the settings-and-notes bundle (never wiping) */
  applyLocal(bundle: unknown): Promise<void>
  /**
   * When the offer carries Messages: join its chats over this link. `talk` sends one request and
   * resolves with the reply. Messages are a bonus: a failure here doesn't fail the copy.
   */
  joinMessages?(offer: Extract<CopyMessage, { t: 'offer' }>, talk: (request: unknown) => Promise<unknown>): Promise<void>
  onStage?(stage: 'waiting-approval' | 'confirming' | 'copying' | 'messages' | 'done', detail?: { profile?: number, records?: number, total?: number }): void
}

export async function runReceiver (channel: CopyChannel, deps: ReceiverDeps): Promise<SenderResult> {
  deps.onStage?.('waiting-approval')
  deps.showCode(channel.code, channel.peer)
  const decision = await expect(channel, 'approved', 'declined')
  if (decision.t === 'declined') throw new CopyError('declined')
  const offer = await expect(channel, 'offer')
  if (!Array.isArray(offer.profiles) || offer.profiles.length === 0) return await fail(channel, 'protocol')
  deps.onStage?.('confirming')
  if (!(await deps.confirmWallet(offer))) {
    await channel.send({ t: 'reject' })
    throw new CopyError('rejected')
  }
  await channel.send({ t: 'accept' })
  const { mnemonic } = await expect(channel, 'secret')
  await deps.createWallet(mnemonic, offer)

  const results: SenderResult['profiles'] = []
  for (const profile of offer.profiles) {
    deps.onStage?.('copying', { profile: profile.index, records: 0 })
    let records = 0
    let total: number | undefined
    const reader: CopySyncReader = {
      makeAvailable: async () => profile.settings,
      getSyncChunk: async (args) => {
        await channel.send({ t: 'sync', profile: profile.index, args })
        let reply = await expect(channel, 'chunk', 'progress')
        if (reply.t === 'progress') {
          if (reply.profile === profile.index && Number.isSafeInteger(reply.total) && reply.total >= 0) total = reply.total
          reply = await expect(channel, 'chunk')
        }
        if (reply.profile !== profile.index) throw new CopyError('protocol', 'chunk for another profile')
        records += itemsIn(reply.chunk)
        deps.onStage?.('copying', { profile: profile.index, records, total })
        return reply.chunk
      },
    }
    const counts = await deps.syncProfile(profile, reader)
    results.push({ index: profile.index, ...counts })
  }
  await channel.send({ t: 'local' })
  const local = await expect(channel, 'local')
  await deps.applyLocal(local.bundle)
  if (offer.messages && typeof offer.messages.w === 'string' && deps.joinMessages) {
    deps.onStage?.('messages')
    const talk = async (request: unknown) => {
      await channel.send({ t: 'msg', req: request })
      return (await expect(channel, 'msg')).reply
    }
    try { await deps.joinMessages(offer, talk) } catch (error) {
      // A broken link fails the copy as before; anything else here only costs the chats.
      if (error instanceof CopyError) throw error
    }
  }
  await channel.send({ t: 'done', profiles: results })
  await expect(channel, 'bye')
  deps.onStage?.('done')
  return { profiles: results }
}
