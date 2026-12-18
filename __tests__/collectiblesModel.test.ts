/** Ported from BSV Browser desktop's test/collectiblesModel.test.ts (vitest), for the toolbox's core/collectibles. */
import { LockingScript, P2PKH, PrivateKey, ProtoWallet, PublicKey, Spend, Transaction, UnlockingScript, Utils, type WalletInterface } from '@bsv/sdk'
import {
  basketsToScan, browse, burnConfirmed, collectionOf, displayName, sentenceCase, collectionSlug, estimateMoveFee, groupCollections, itemNumber, matchesCollection, matchesItem,
  parseDelivery, pictureOf, sortCollections, sortItems, toCollectible, type Collectible,
} from '@bsv/expo-wallet-toolbox/core/collectibles/collectiblesModel'
import { MAP_PREFIX, parseOrdinal, parseUnlockParams } from '@bsv/expo-wallet-toolbox/core/collectibles/ordinals'
import { burnCollectible, loadCollectibles, readOutbox, receiveCollectibles, retryOutbox, sendToAddress, sendToIdentity, writeOutbox } from '@bsv/expo-wallet-toolbox/core/collectibles/collectiblesWallet'

import fox from './fixtures/apuFox1469.json'
import { frequency, rarestFirst, stats, parseSigil, relockSigil, SIGIL_PROTOCOL } from '@bsv/expo-wallet-toolbox/core/collectibles/sigil'

const hex = (text: string) => Utils.toHex(Utils.toArray(text, 'utf8'))
function ordScript(owner: string, content: string | number[], metadata: Record<string, string> | null, contentType = 'text/plain;charset=utf-8'): string {
  const body = typeof content === 'string' ? Utils.toArray(content, 'utf8') : content
  let asm = `OP_0 OP_IF ${hex('ord')} OP_1 ${hex(contentType)} OP_0 ${Utils.toHex(body)} OP_ENDIF ${new P2PKH().lock(PublicKey.fromString(owner).toAddress()).toASM()}`
  if (metadata) { asm += ` OP_RETURN ${hex(MAP_PREFIX)} ${hex('SET')}`; for (const [k, v] of Object.entries(metadata)) asm += ` ${hex(k)} ${hex(v)}` }
  return LockingScript.fromASM(asm).toHex()
}
const someKey = () => PrivateKey.fromRandom().toPublicKey().toString()
const txid = (n: number) => n.toString(16).padStart(64, '0')
const card = (door: number, edition: number, extra: Record<string, string> = {}) => ordScript(someKey(), `b://${'ab'.repeat(32)}`, { app: 'seasons greetings calendar', type: 'ord', name: `Door ${door} · 1a2b3c4d #${edition}`, door: String(door), edition: String(edition), artwork: '1a2b3c4d', ...extra })
const instructions = JSON.stringify({ protocolID: [2, 'advent calendar card'], keyID: 'k 1', counterparty: someKey() })

describe('collectibles from wallet outputs', () => {
  it('keeps spendable 1-sat ordinals with their name, number, collection, traits and how to sign them', () => {
    const item = toCollectible({ outpoint: `${txid(1)}.0`, satoshis: 1, lockingScript: card(7, 3), customInstructions: instructions, tags: ['door 7'] }, 'advent calendar cards')!
    expect(item.name).toBe('Door 7 · 1a2b3c4d #3')
    expect(item.number).toBe(3)
    expect(item.collectionName).toBe('Seasons greetings calendar')
    expect(item.picture).toEqual({ kind: 'b', txid: 'ab'.repeat(32) })
    expect(item.traits).toEqual([['door', '7'], ['edition', '3'], ['artwork', '1a2b3c4d']])
    expect(item.unlock?.keyID).toBe('k 1')
    expect(item.tags).toEqual(['door 7'])
  })

  it('skips what is not a collectible: plain coins, more than 1 sat, spent, or no script', () => {
    const plain = new P2PKH().lock(PrivateKey.fromRandom().toAddress()).toHex()
    expect(toCollectible({ outpoint: `${txid(1)}.0`, satoshis: 1, lockingScript: plain }, 'default')).toBeNull()
    expect(toCollectible({ outpoint: `${txid(1)}.0`, satoshis: 2, lockingScript: card(1, 1) }, 'b')).toBeNull()
    expect(toCollectible({ outpoint: `${txid(1)}.0`, satoshis: 1, lockingScript: card(1, 1), spendable: false }, 'b')).toBeNull()
    expect(toCollectible({ outpoint: `${txid(1)}.0`, satoshis: 1 }, 'b')).toBeNull()
  })

  it('marks one the wallet has no signing instructions for as not movable', () => {
    expect(toCollectible({ outpoint: `${txid(1)}.0`, satoshis: 1, lockingScript: card(1, 1) }, 'b')!.unlock).toBeNull()
  })

  it('names a collectible without metadata after its basket', () => {
    const item = toCollectible({ outpoint: `${txid(9)}.2`, satoshis: 1, lockingScript: ordScript(someKey(), [1, 2], null, 'image/png') }, 'my things')!
    expect(item.collectionName).toBe('My things')
    expect(item.name).toBe(`My things ${txid(9).slice(0, 8)}`)
    expect(item.picture).toEqual({ kind: 'inline', contentType: 'image/png', bytes: [1, 2] })
  })

  it('groups by 1Sat collection id, then MAP collection, then app, then basket', () => {
    expect(collectionOf({ subTypeData: '{"collectionId":"abc_0"}', collection: 'Pets' }, 'b')).toEqual({ key: 'collection:abc_0', name: 'Pets' })
    expect(collectionOf({ collection: 'Pets', app: 'x' }, 'b').name).toBe('Pets')
    expect(collectionOf({ app: 'x' }, 'b')).toEqual({ key: 'app:x', name: 'x' })
    expect(collectionOf({}, 'b')).toEqual({ key: 'basket:b', name: 'b' })
    expect(collectionSlug('app:x')).not.toBe(collectionSlug('app:X '))
    expect(collectionSlug('app:Seasons Greetings')).toMatch(/^app-seasons-greetings-[0-9a-z]+$/)
  })

  it('numbers items by edition, number, mintNumber or #N in the name', () => {
    expect(itemNumber({ edition: '12' }, '')).toBe(12)
    expect(itemNumber({ subTypeData: '{"mintNumber":4}' }, '')).toBe(4)
    expect(itemNumber({}, 'Rare cat #77')).toBe(77)
    expect(itemNumber({}, 'No number')).toBeUndefined()
  })

  it('shows text inscriptions as a snippet and others as a typed placeholder', () => {
    expect(pictureOf('text/plain', Utils.toArray('hello', 'utf8'))).toEqual({ kind: 'text', contentType: 'text/plain', text: 'hello' })
    expect(pictureOf('application/json', Utils.toArray('{"a":1}', 'utf8')).kind).toBe('text')
    expect(pictureOf('video/mp4', [1])).toEqual({ kind: 'none', contentType: 'video/mp4' })
    expect(pictureOf('image/svg+xml;charset=utf-8', [1]).kind).toBe('inline')
  })
})

describe('collections', () => {
  const items = [
    toCollectible({ outpoint: `${txid(1)}.0`, satoshis: 1, lockingScript: card(2, 10) }, 'cards')!,
    toCollectible({ outpoint: `${txid(2)}.0`, satoshis: 1, lockingScript: card(1, 2) }, 'cards')!,
    toCollectible({ outpoint: `${txid(3)}.0`, satoshis: 1, lockingScript: ordScript(someKey(), 'hi', { app: 'Another', type: 'ord', name: 'Zed' }) }, 'cards')!,
    toCollectible({ outpoint: `${txid(2)}.0`, satoshis: 1, lockingScript: card(1, 2) }, 'other basket')!,
  ]
  it('groups once per outpoint, sorts items by number and picks a cover with a picture', () => {
    const groups = groupCollections(items)
    expect(groups).toHaveLength(2)
    const advent = groups.find(group => group.name === 'Seasons greetings calendar')!
    expect(advent.items.map(item => item.number)).toEqual([2, 10])
    expect(advent.cover?.number).toBe(2)
    expect(groups.find(group => group.name === 'Another')!.cover?.name).toBe('Zed')
  })
  it('sorts collections by name or size, and items by number or name', () => {
    const groups = groupCollections(items)
    expect(sortCollections(groups, 'name').map(group => group.name)).toEqual(['Another', 'Seasons greetings calendar'])
    expect(sortCollections(groups, 'count').map(group => group.name)).toEqual(['Seasons greetings calendar', 'Another'])
    expect(sortItems(items.slice(0, 2), 'name').map(item => item.number)).toEqual([2, 10])
  })
  it('searches names, numbers and trait values', () => {
    expect(matchesItem(items[0], '#10')).toBe(true)
    expect(matchesItem(items[0], 'door 2')).toBe(true)
    expect(matchesItem(items[0], '1a2b3c4d')).toBe(true)
    expect(matchesItem(items[0], 'nothing')).toBe(false)
    expect(matchesCollection(groupCollections(items)[0], 'SEASONS')).toBe(true)
  })
  it('browses to the previous and next item without wrapping', () => {
    const list = sortItems(items.slice(0, 2), 'number')
    expect(browse(list, list[0].outpoint)).toMatchObject({ position: 1, previous: undefined, next: list[1] })
    expect(browse(list, list[1].outpoint)).toMatchObject({ position: 2, previous: list[0], next: undefined })
    expect(browse(list, 'missing.0').position).toBe(0)
  })
})

describe('small rules', () => {
  it('scans every basket the wallet has, else the known ones', () => {
    expect(basketsToScan([{ name: 'a' }, { name: 'b', isDeleted: true }, { name: 'a' }, { name: 'p btms tokens' }])).toEqual(['a'])
    expect(basketsToScan(null)).toContain('advent calendar cards')
  })
  it('confirms a burn by the name or the word burn', () => {
    expect(burnConfirmed(' BURN ', 'Door 1')).toBe(true)
    expect(burnConfirmed('door 1', 'Door 1')).toBe(true)
    expect(burnConfirmed('door', 'Door 1')).toBe(false)
    expect(burnConfirmed('', 'Door 1')).toBe(false)
  })
  it('confirms a burn by the word in the page\'s language, or either form of the name', () => {
    expect(burnConfirmed('Quemar', 'Door 1', ['quemar'])).toBe(true)
    expect(burnConfirmed('حرق', 'Door 1', ['حرق'])).toBe(true)
    expect(burnConfirmed('burn', 'Door 1', ['quemar'])).toBe(true)
    expect(burnConfirmed('door 2 · 1bbe9ee1', ['Door 2 · 1bbe9ee1 #15', 'Door 2 · 1bbe9ee1'])).toBe(true)
    expect(burnConfirmed('  ', 'Door 1', ['  '])).toBe(false)
  })
  it('shows an item\'s name without the number shown beside it', () => {
    expect(displayName({ name: 'Door 2 · 1bbe9ee1 #15', number: 15 })).toBe('Door 2 · 1bbe9ee1')
    expect(displayName({ name: 'Pet #007', number: 7 })).toBe('Pet')
    expect(displayName({ name: 'Door 2 #150', number: 15 })).toBe('Door 2 #150')
    expect(displayName({ name: 'Door 2 #115', number: 15 })).toBe('Door 2 #115')
    expect(displayName({ name: '#15', number: 15 })).toBe('#15')
    expect(displayName({ name: 'No number #3', number: undefined })).toBe('No number #3')
  })
  it('capitalises the first letter of a collection name', () => {
    expect(sentenceCase('seasons greetings calendar')).toBe('Seasons greetings calendar')
    expect(sentenceCase(' Pets')).toBe('Pets')
    expect(sentenceCase('ñandú')).toBe('Ñandú')
    expect(sentenceCase('')).toBe('')
  })
  it('estimates a move fee from the output size and rate', () => {
    expect(estimateMoveFee(2, 100)).toBeGreaterThan(30)
    expect(estimateMoveFee(400, 100)).toBeGreaterThan(estimateMoveFee(2, 100))
    expect(estimateMoveFee(2, 0)).toBe(1)
  })
  it('checks delivery messages', () => {
    expect(parseDelivery(JSON.stringify({ type: 'collectible', version: 1, transaction: [1, 2], outputIndex: 0, protocolID: [2, '1sat ordinal transfer'], keyID: 'abc' }))).not.toBeNull()
    expect(parseDelivery({ type: 'collectible', version: 1, transaction: [300], outputIndex: 0, protocolID: [2, 'x'], keyID: 'a' })).toBeNull()
    expect(parseDelivery('nope')).toBeNull()
  })
})

/**
 * A stand-in wallet: it builds a transaction that spends the requested input plus a funding
 * coin of its own, signs its funding coin, applies the page's unlocking script and checks that
 * it really unlocks the collectible (the script interpreter), as the network would.
 */
function standInWallet(owner: ProtoWallet, outputs: Record<string, Array<{ outpoint: string; satoshis: number; lockingScript: string; customInstructions?: string; tags?: string[] }>>, sources: Map<string, Transaction>) {
  const funding = PrivateKey.fromRandom()
  const fundingSource = new Transaction()
  fundingSource.addOutput({ lockingScript: new P2PKH().lock(funding.toAddress()), satoshis: 5000 })
  const calls: { createAction: any[]; signAction: any[]; abortAction: any[]; internalizeAction: any[] } = { createAction: [], signAction: [], abortAction: [], internalizeAction: [] }
  let pending: Transaction | null = null
  const wallet = {
    calls,
    listOutputs: async (args: any) => {
      const rows = outputs[args.basket]
      if (!rows) throw new Error('no such basket')
      const page = rows.slice(args.offset ?? 0, (args.offset ?? 0) + (args.limit ?? 10))
      return { totalOutputs: rows.length, outputs: page.map(row => ({ ...row, spendable: true })) }
    },
    createAction: async (args: any) => {
      calls.createAction.push(args)
      const [id, vout] = args.inputs[0].outpoint.split('.')
      const tx = new Transaction()
      tx.addInput({ sourceTransaction: fundingSource, sourceOutputIndex: 0, unlockingScriptTemplate: new P2PKH().unlock(funding) })
      tx.addInput({ sourceTransaction: sources.get(id)!, sourceOutputIndex: Number(vout) })
      for (const output of args.outputs) tx.addOutput({ lockingScript: LockingScript.fromHex(output.lockingScript), satoshis: output.satoshis })
      tx.addOutput({ lockingScript: new P2PKH().lock(funding.toAddress()), satoshis: 4800 })
      // As the wallet returns it: unsigned inputs carry empty scripts until signAction.
      for (const input of tx.inputs) input.unlockingScript = new UnlockingScript()
      pending = tx
      return { signableTransaction: { tx: tx.toAtomicBEEF(true), reference: 'ref-1' } }
    },
    signAction: async (args: any) => {
      calls.signAction.push(args)
      const tx = pending!
      for (const [index, spend] of Object.entries(args.spends) as Array<[string, any]>) tx.inputs[Number(index)].unlockingScript = UnlockingScript.fromHex(spend.unlockingScript)
      tx.inputs[0].unlockingScript = await tx.inputs[0].unlockingScriptTemplate!.sign(tx, 0)
      const input = tx.inputs[1]
      const source = input.sourceTransaction!.outputs[input.sourceOutputIndex]
      const ok = new Spend({ sourceTXID: input.sourceTransaction!.id('hex'), sourceOutputIndex: input.sourceOutputIndex, sourceSatoshis: source.satoshis!, lockingScript: source.lockingScript, transactionVersion: tx.version, otherInputs: [tx.inputs[0]], outputs: tx.outputs, inputIndex: 1, unlockingScript: input.unlockingScript!, inputSequence: input.sequence ?? 0xffffffff, lockTime: tx.lockTime } as any).validate()
      if (!ok) throw new Error('script failed')
      return { txid: tx.id('hex'), tx: tx.toAtomicBEEF(true) }
    },
    abortAction: async (args: any) => { calls.abortAction.push(args); return { aborted: true } },
    internalizeAction: async (args: any) => { calls.internalizeAction.push(args); return { accepted: true } },
    createSignature: (args: any) => owner.createSignature(args),
    getPublicKey: (args: any) => owner.getPublicKey(args),
  }
  return wallet as unknown as WalletInterface & { calls: typeof calls }
}

async function heldCard() {
  const server = new ProtoWallet(PrivateKey.fromRandom())
  const player = new ProtoWallet(PrivateKey.fromRandom())
  const serverKey = (await server.getPublicKey({ identityKey: true })).publicKey
  const playerKey = (await player.getPublicKey({ identityKey: true })).publicKey
  const { publicKey: owner } = await server.getPublicKey({ protocolID: [2, 'advent calendar card'], keyID: 'art 3', counterparty: playerKey, forSelf: false })
  const script = ordScript(owner, `b://${'ab'.repeat(32)}`, { app: 'seasons greetings calendar', type: 'ord', name: 'Door 3 · art #3', edition: '3' })
  const source = new Transaction()
  source.addOutput({ lockingScript: LockingScript.fromHex(script), satoshis: 1 })
  const id = source.id('hex')
  const row = { outpoint: `${id}.0`, satoshis: 1, lockingScript: script, customInstructions: JSON.stringify({ protocolID: [2, 'advent calendar card'], keyID: 'art 3', counterparty: serverKey }) }
  const wallet = standInWallet(player, { 'advent calendar cards': [row], default: [] }, new Map([[id, source]]))
  const [item] = (await loadCollectibles(wallet, 'admin', { findOutputBaskets: async () => [{ name: 'default' }, { name: 'advent calendar cards' }] })).items
  return { wallet, item: item as Collectible, playerKey }
}

describe('send and burn, end to end against a stand-in wallet', () => {
  it('finds the card in its basket', async () => {
    const { item } = await heldCard()
    expect(item.name).toBe('Door 3 · art #3')
    expect(item.unlock).not.toBeNull()
  })

  it('burns the inscription and sends its sat to the genesis address with a valid signature', async () => {
    const { wallet, item } = await heldCard()
    const result = await burnCollectible({ wallet, originator: 'admin', item })
    expect(result.txid).toMatch(/^[0-9a-f]{64}$/)
    const args = wallet.calls.createAction[0]
    expect(args.labels).toEqual(['collectible burn'])
    expect(args.inputs[0]).toMatchObject({ outpoint: item.outpoint, unlockingScriptLength: 108 })
    expect(args.outputs[0]).toMatchObject({ lockingScript: '76a91462e907b15cbf27d5425399ebf6f0fb50ebb88f1888ac', satoshis: 1 })
  })

  it('sends it to an address: same collectible, locked to that address', async () => {
    const { wallet, item } = await heldCard()
    const to = PrivateKey.fromRandom()
    await sendToAddress({ wallet, originator: 'admin', item, address: to.toAddress() })
    const output = wallet.calls.createAction[0].outputs[0]
    expect(output.satoshis).toBe(1)
    const parsed = parseOrdinal(output.lockingScript)!
    expect(parsed.pubKeyHash).toBe(Utils.toHex(to.toPublicKey().toHash() as number[]))
    expect(parsed.map.name).toBe('Door 3 · art #3')
    expect(wallet.calls.createAction[0].labels).toEqual(['collectible send'])
  })

  it('sends it to a wallet identity, and that wallet takes it in and can move it on', async () => {
    const { wallet, item, playerKey } = await heldCard()
    const friend = new ProtoWallet(PrivateKey.fromRandom())
    const friendKey = (await friend.getPublicKey({ identityKey: true })).publicKey
    const sent = await sendToIdentity({ wallet, originator: 'admin', item, recipient: friendKey })
    expect(sent.delivery.protocolID).toEqual([2, '1sat ordinal transfer'])

    const messages = [{ messageId: 'm1', sender: playerKey, body: JSON.stringify(sent.delivery) }, { messageId: 'junk', sender: playerKey, body: 'hello' }]
    const acknowledged: string[] = []
    const inbox = { listMessages: async () => messages, acknowledgeMessage: async ({ messageIds }: { messageIds: string[] }) => { acknowledged.push(...messageIds) } }
    const friendWallet = standInWallet(friend, {}, new Map())
    expect(await receiveCollectibles({ wallet: friendWallet, originator: 'admin', inbox })).toBe(1)
    expect(acknowledged.sort()).toEqual(['junk', 'm1'])
    const intake = friendWallet.calls.internalizeAction[0]
    expect(intake.outputs[0].protocol).toBe('basket insertion')
    expect(intake.outputs[0].insertionRemittance.basket).toBe('collectibles')
    expect(intake.labels).toEqual(['collectible received'])

    // The friend's wallet can sign it with what it stored.
    const unlock = parseUnlockParams(intake.outputs[0].insertionRemittance.customInstructions)!
    const tx = Transaction.fromAtomicBEEF(sent.delivery.transaction)
    const { publicKey } = await friend.getPublicKey({ ...unlock, forSelf: true })
    expect(parseOrdinal(tx.outputs[sent.delivery.outputIndex].lockingScript.toHex())!.pubKeyHash).toBe(Utils.toHex(PublicKey.fromString(publicKey).toHash() as number[]))
  })

  it("doesn't take in a delivery locked to someone else", async () => {
    const { wallet, item, playerKey } = await heldCard()
    const friendKey = (await new ProtoWallet(PrivateKey.fromRandom()).getPublicKey({ identityKey: true })).publicKey
    const sent = await sendToIdentity({ wallet, originator: 'admin', item, recipient: friendKey })
    const stranger = standInWallet(new ProtoWallet(PrivateKey.fromRandom()), {}, new Map())
    const inbox = { listMessages: async () => [{ messageId: 'm1', sender: playerKey, body: sent.delivery }], acknowledgeMessage: async () => undefined }
    expect(await receiveCollectibles({ wallet: stranger, originator: 'admin', inbox })).toBe(0)
    expect(stranger.calls.internalizeAction).toHaveLength(0)
  })

  it('releases the coins when signing fails, and never moves a card it cannot sign', async () => {
    const { wallet, item } = await heldCard()
    const wrong = { ...item, unlock: { ...item.unlock!, keyID: 'other' } }
    await expect(burnCollectible({ wallet, originator: 'admin', item: wrong })).rejects.toThrow()
    expect(wallet.calls.abortAction).toEqual([{ reference: 'ref-1' }])
    expect(wallet.calls.signAction).toHaveLength(0)
    await expect(burnCollectible({ wallet, originator: 'admin', item: { ...item, unlock: null } })).rejects.toThrow()
  })

  it('keeps undelivered sends until they go through', async () => {
    const store = new Map<string, string>()
    const storage = { getItem: (k: string) => store.get(k) ?? null, setItem: (k: string, v: string) => { store.set(k, v) }, removeItem: (k: string) => { store.delete(k) } }
    const delivery = { type: 'collectible' as const, version: 1 as const, transaction: [1], outputIndex: 0, protocolID: [2, '1sat ordinal transfer'] as [number, string], keyID: 'k' }
    await writeOutbox(storage, 'k', [{ recipient: someKey(), delivery, txid: txid(1), createdAt: 1 }])
    const rows = await readOutbox(storage, 'k')
    expect(rows).toHaveLength(1)
    expect(await retryOutbox({ sendMessage: async () => { throw new Error('offline') } }, rows)).toHaveLength(1)
    expect(await retryOutbox({ sendMessage: async () => ({}) }, rows)).toHaveLength(0)
    await writeOutbox(storage, 'k', [])
    expect(store.has('k')).toBe(false)
  })
})

describe('Twetch Sigils', () => {
  it('reads the real Apu Foxes #1469 output without assuming it belongs to us', () => {
    const item = toCollectible(fox, 'sigil')!
    expect(item).toMatchObject({
      name: 'Apu Foxes #1469', number: 1469, collectionName: 'Apu Foxes', unlock: null,
      sigil: { contractId: '032d07205bb89fc56081925a9cfa6a486a4f32d2620e7c4812a43b79a2c554a7' },
      picture: { kind: 'b', txid: '95711487a0c9aed2fafa14e8e2b95a55fe810410d19183fb902ac404f904c14b' }
    })
    expect(item.traits).toHaveLength(13)
    const details = item.twetch!
    expect(stats(details, 'en').map(([, value]) => value)).toEqual(['Common', '#24,310', '42,000', '166.27'])
    expect(rarestFirst(details).slice(0, 3).map(a => [a.value, a.rarity, a.count, frequency(a.count, details.series, 'en')])).toEqual([
      ['Crossbow', 'Rare', 121, '0.29%'],
      ['Chef Hat', 'Uncommon', 189, '0.45%'],
      ['Shocked', 'Rare', 608, '1.45%']
    ])
    expect(item.traits[0]).toEqual(['item', 'Crossbow'])
    expect(frequency(1, 42000, 'en')).toBe('<0.01%')
    expect(frequency(1, undefined)).toBe('')
    expect(basketsToScan(null)).toContain('sigil')
    expect(toCollectible({ ...fox, satoshis: 1 }, 'sigil')).toBeNull()
    expect(toCollectible({ ...fox, spendable: false }, 'sigil')).toBeNull()
    for (const bad of [fox.lockingScript.slice(2), fox.lockingScript.slice(0, -2), fox.lockingScript + '00', fox.lockingScript.replace('88ac6a', '88ad6a')]) {
      expect(parseSigil(bad)).toBeNull()
    }
  })

  it('keeps lookalike collections separate and refuses to sign without the contract preimage', () => {
    const other = { ...fox, lockingScript: fox.lockingScript.replace('429120f9', '029120f9'), customInstructions: instructions }
    const item = toCollectible(other, 'sigil')!
    expect(item.unlock).toBeNull()
    expect(item.collectionId).not.toBe(toCollectible(fox, 'sigil')!.collectionId)
  })

  async function heldFox(satoshis = 546) {
    const owner = new ProtoWallet(PrivateKey.fromRandom())
    const sender = (await owner.getPublicKey({ identityKey: true })).publicKey
    const params = { protocolID: SIGIL_PROTOCOL, keyID: 'test', counterparty: 'self' }
    const key = (await owner.getPublicKey({ ...params, forSelf: true })).publicKey
    const script = relockSigil(fox.lockingScript, PublicKey.fromString(key).toHash() as number[])
    const source = new Transaction()
    source.addOutput({ satoshis, lockingScript: LockingScript.fromHex(script) })
    const id = source.id('hex')
    const wallet = standInWallet(owner, { sigil: [{ ...fox, satoshis, lockingScript: script, outpoint: `${id}.0`, customInstructions: JSON.stringify(params) }] }, new Map([[id, source]]))
    const [item] = (await loadCollectibles(wallet, 'admin', null)).items
    return { wallet, item, sender }
  }

  it('preserves the actual output value for higher denomination Sigils', async () => {
    const { wallet, item } = await heldFox(2180)
    await sendToAddress({ wallet, item, originator: 'admin', address: PrivateKey.fromRandom().toAddress() })
    expect(wallet.calls.createAction[0].outputs[0].satoshis).toBe(2180)
  })

  it('burns a Sigil with a valid contract unlock and sends all 546 sats to the genesis key', async () => {
    const { wallet, item } = await heldFox()
    const result = await burnCollectible({ wallet, item, originator: 'admin' })
    const tx = Transaction.fromAtomicBEEF(result.tx!)
    expect(wallet.calls.createAction[0].labels).toEqual(['collectible burn'])
    expect(wallet.calls.createAction[0].inputs[0].unlockingScriptLength).toBe(141)
    expect(tx.outputs[0].satoshis).toBe(546)
    expect(tx.outputs[0].lockingScript.toHex()).toBe('76a91462e907b15cbf27d5425399ebf6f0fb50ebb88f1888ac')
    expect(tx.outputs.some(out => parseSigil(out.lockingScript.toHex()))).toBe(false)
    expect(Utils.toHex(tx.inputs[1].unlockingScript!.chunks[2].data!)).toBe(item.sigil?.contractId)
  })

  it.each(['address', 'amount'])('aborts if the wallet changes the burn %s before signing', async field => {
    const { wallet, item } = await heldFox()
    const create = wallet.createAction
    wallet.createAction = async args => {
      const output = args.outputs![0]
      if (field === 'address') output.lockingScript = new P2PKH().lock(PrivateKey.fromRandom().toAddress()).toHex()
      else output.satoshis--
      return create(args)
    }
    await expect(burnCollectible({ wallet, item, originator: 'admin' })).rejects.toThrow(/missing/)
    expect(wallet.calls.abortAction).toHaveLength(1)
    expect(wallet.calls.signAction).toHaveLength(0)
  })

  it('validates an identity transfer in the script interpreter, receives it and sends on to an address', async () => {
    const { wallet, item, sender } = await heldFox()
    const friend = new ProtoWallet(PrivateKey.fromRandom())
    const recipient = (await friend.getPublicKey({ identityKey: true })).publicKey
    const { delivery } = await sendToIdentity({ wallet, originator: 'admin', item, recipient })
    const tx = Transaction.fromAtomicBEEF(delivery.transaction)
    const output = tx.outputs[delivery.outputIndex]
    expect(output.satoshis).toBe(546)
    expect(delivery.protocolID).toEqual(SIGIL_PROTOCOL)
    expect(parseDelivery(JSON.stringify(delivery))?.contract).toBe(item.sigil!.contractId)
    const receiver = standInWallet(friend, {}, new Map([[tx.id('hex'), tx]]))
    const inbox = { listMessages: async () => [{ messageId: 's', sender, body: delivery }], acknowledgeMessage: async () => {} }
    expect(await receiveCollectibles({ wallet: receiver, originator: 'admin', inbox })).toBe(1)
    const customInstructions = receiver.calls.internalizeAction[0].outputs[0].insertionRemittance.customInstructions
    const received = toCollectible({ outpoint: `${tx.id('hex')}.${delivery.outputIndex}`, satoshis: 546, lockingScript: output.lockingScript.toHex(), customInstructions }, 'collectibles')!
    const target = PrivateKey.fromRandom()
    await sendToAddress({ wallet: receiver, originator: 'admin', item: received, address: target.toAddress() })
    expect(receiver.calls.createAction[0].outputs[0]).toMatchObject({
      satoshis: 546, lockingScript: relockSigil(fox.lockingScript, target.toPublicKey().toHash() as number[])
    })
  })
})
