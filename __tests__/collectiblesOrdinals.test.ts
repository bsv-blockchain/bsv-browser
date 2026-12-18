/** Ported from BSV Browser desktop's test/collectiblesOrdinals.test.ts (vitest), for the toolbox's core/collectibles. */
import { Hash, LockingScript, P2PKH, PrivateKey, ProtoWallet, PublicKey, Spend, Transaction, UnlockingScript, Utils, type WalletProtocol } from '@bsv/sdk'
import {
  B_PREFIX, MAP_PREFIX, bFileFromTransaction, bLinkTxid, burnAddress, burnScript, keyHashOf, parseBScript, parseOrdinal, parseUnlockParams, relockOrdinal, signOrdinalInput,
} from '@bsv/expo-wallet-toolbox/core/collectibles/ordinals'

/** As the advent calendar minter builds a card (@bsv/wallet-helper WalletOrdP2PKH.lock + applyInscription). */
const hex = (text: string) => Utils.toHex(Utils.toArray(text, 'utf8'))
function cardScript(owner: string, content: string, metadata: Record<string, string>, contentType = 'text/plain;charset=utf-8'): string {
  const p2pkh = new P2PKH().lock(PublicKey.fromString(owner).toAddress()).toASM()
  let asm = `OP_0 OP_IF ${hex('ord')} OP_1 ${hex(contentType)} OP_0 ${Utils.toHex(Utils.toArray(content, 'utf8'))} OP_ENDIF ${p2pkh}`
  asm += ` OP_RETURN ${hex(MAP_PREFIX)} ${hex('SET')}`
  for (const [k, v] of Object.entries(metadata)) asm += ` ${hex(k)} ${hex(v)}`
  return LockingScript.fromASM(asm).toHex()
}

const CARD_PROTOCOL: WalletProtocol = [2, 'advent calendar card']
const ARTWORK_TXID = 'ab'.repeat(32)
const META = { app: 'seasons greetings calendar', type: 'ord', name: 'Door 7 · 1a2b3c4d #3', door: '7', edition: '3', artwork: '1a2b3c4d-0000' }

async function mint() {
  const server = new ProtoWallet(PrivateKey.fromRandom())
  const player = new ProtoWallet(PrivateKey.fromRandom())
  const serverKey = (await server.getPublicKey({ identityKey: true })).publicKey
  const playerKey = (await player.getPublicKey({ identityKey: true })).publicKey
  const keyID = '1a2b3c4d-0000 3'
  const { publicKey: owner } = await server.getPublicKey({ protocolID: CARD_PROTOCOL, keyID, counterparty: playerKey, forSelf: false })
  const script = cardScript(owner, `b://${ARTWORK_TXID}`, META)
  return { server, player, serverKey, playerKey, keyID, owner, script }
}

it('pays the hash of the original uncompressed genesis key on both networks', () => {
  const key = '04678afdb0fe5548271967f1a67130b7105cd6a828e03909a67962e0ea1f61deb649f6bc3f4cef38c4f35504e51ec112de5c384df7ba0b8d578a4c702b6bf11d5f'
  const hash = Hash.hash160(Utils.toArray(key, 'hex'))
  expect(burnAddress(true)).toBe('1A1zP1eP5QGefi2DMPTfTL5SLmv7DivfNa')
  expect(burnAddress(false)).toBe(Utils.toBase58Check(hash, [111]))
  expect(burnScript()).toBe(new P2PKH().lock(hash).toHex())
})

describe('reading a 1Sat Ordinal', () => {
  it('reads an advent card: the b:// link, its MAP metadata and the key it is locked to', async () => {
    const { script, owner, player, serverKey, keyID } = await mint()
    const parsed = parseOrdinal(script)!
    expect(parsed.contentType).toBe('text/plain;charset=utf-8')
    expect(Utils.toUTF8(parsed.content)).toBe(`b://${ARTWORK_TXID}`)
    expect(parsed.map).toEqual(META)
    expect(parsed.pubKeyHash).toBe(keyHashOf(owner))
    // The player's wallet derives the same key with the server as counterparty.
    const mine = await player.getPublicKey({ protocolID: CARD_PROTOCOL, keyID, counterparty: serverKey, forSelf: true })
    expect(keyHashOf(mine.publicKey)).toBe(parsed.pubKeyHash)
    expect(bLinkTxid(Utils.toUTF8(parsed.content))).toBe(ARTWORK_TXID)
  })

  it('reads an image inscribed directly, and scripts without metadata', () => {
    const owner = PrivateKey.fromRandom().toPublicKey().toString()
    const png = [0x89, 0x50, 0x4e, 0x47, 1, 2, 3]
    const p2pkh = new P2PKH().lock(PublicKey.fromString(owner).toAddress()).toASM()
    const script = LockingScript.fromASM(`OP_0 OP_IF ${hex('ord')} OP_1 ${hex('image/png')} OP_0 ${Utils.toHex(png)} OP_ENDIF ${p2pkh}`).toHex()
    const parsed = parseOrdinal(script)!
    expect(parsed.contentType).toBe('image/png')
    expect(parsed.content).toEqual(png)
    expect(parsed.map).toEqual({})
  })

  it('is not fooled by plain P2PKH, OP_RETURN data or broken envelopes', () => {
    const plain = new P2PKH().lock(PrivateKey.fromRandom().toAddress()).toHex()
    expect(parseOrdinal(plain)).toBeNull()
    expect(parseOrdinal(burnScript())).toBeNull()
    expect(parseOrdinal(LockingScript.fromASM(`OP_0 OP_IF ${hex('ord')} OP_1 ${hex('text/plain')}`).toHex())).toBeNull()
    expect(parseOrdinal('zz')).toBeNull()
  })

  it('reads a B:// upload, as the minter writes the artwork', () => {
    const bytes = [1, 2, 3, 250]
    const b = LockingScript.fromASM(`OP_0 OP_RETURN ${hex(B_PREFIX)} ${Utils.toHex(bytes)} ${hex('image/webp')}`)
    expect(parseBScript(b.toHex())).toEqual({ bytes, mediaType: 'image/webp' })
    const tx = new Transaction()
    tx.addOutput({ lockingScript: b, satoshis: 0 })
    expect(bFileFromTransaction(tx.toHex())).toEqual({ bytes, mediaType: 'image/webp' })
    expect(parseBScript(burnScript())).toBeNull()
  })

  it('accepts only complete signing instructions', () => {
    const counterparty = PrivateKey.fromRandom().toPublicKey().toString()
    expect(parseUnlockParams(JSON.stringify({ protocolID: [2, 'advent calendar card'], keyID: 'x 1', counterparty }))).toEqual({ protocolID: [2, 'advent calendar card'], keyID: 'x 1', counterparty })
    expect(parseUnlockParams(JSON.stringify({ protocolID: [2, 'p'], keyID: 'k' }))?.counterparty).toBe('self')
    expect(parseUnlockParams(undefined)).toBeNull()
    expect(parseUnlockParams('{"derivationPrefix":"a","derivationSuffix":"b"}')).toBeNull()
    expect(parseUnlockParams(JSON.stringify({ protocolID: [5, 'p'], keyID: 'k' }))).toBeNull()
    expect(parseUnlockParams(JSON.stringify({ protocolID: [2, 'p'], keyID: 'k', counterparty: 'nobody' }))).toBeNull()
    expect(parseUnlockParams('not json')).toBeNull()
  })
})

describe('moving a collectible', () => {
  it('relocks it to another key: same inscription, same metadata, only the key hash changes', async () => {
    const { script } = await mint()
    const to = PrivateKey.fromRandom().toPublicKey()
    const moved = relockOrdinal(script, to.toHash() as number[])
    const parsed = parseOrdinal(moved)!
    expect(parsed.pubKeyHash).toBe(Utils.toHex(to.toHash() as number[]))
    expect(parsed.map).toEqual(META)
    expect(Utils.toUTF8(parsed.content)).toBe(`b://${ARTWORK_TXID}`)
    expect(moved.length).toBe(script.length)
    expect(() => relockOrdinal(script, [1, 2, 3])).toThrow()
    expect(() => relockOrdinal(new P2PKH().lock(PrivateKey.fromRandom().toAddress()).toHex(), to.toHash() as number[])).toThrow()
  })

  it("signs the card with the player's wallet so the network accepts the spend", async () => {
    const { script, player, serverKey, keyID } = await mint()
    const source = new Transaction()
    source.addOutput({ lockingScript: LockingScript.fromHex(script), satoshis: 1 })
    const funding = PrivateKey.fromRandom()
    source.addOutput({ lockingScript: new P2PKH().lock(funding.toAddress()), satoshis: 1000 })

    const spend = new Transaction()
    spend.addInput({ sourceTransaction: source, sourceOutputIndex: 1, unlockingScriptTemplate: new P2PKH().unlock(funding) })
    spend.addInput({ sourceTransaction: source, sourceOutputIndex: 0, sequence: 0xffffffff })
    spend.addOutput({ lockingScript: LockingScript.fromHex(burnScript()), satoshis: 1 })
    spend.addOutput({ lockingScript: new P2PKH().lock(funding.toAddress()), satoshis: 900 })

    const unlock = await signOrdinalInput({ wallet: player, tx: spend, inputIndex: 1, lockingScript: script, sourceSatoshis: 1, params: { protocolID: CARD_PROTOCOL, keyID, counterparty: serverKey } })
    expect(Utils.toArray(unlock, 'hex').length).toBeLessThanOrEqual(108)
    spend.inputs[1].unlockingScript = UnlockingScript.fromHex(unlock)
    spend.inputs[0].unlockingScript = await spend.inputs[0].unlockingScriptTemplate!.sign(spend, 0)

    const input = spend.inputs[1]
    const check = new Spend({
      sourceTXID: source.id('hex'), sourceOutputIndex: 0, sourceSatoshis: 1, lockingScript: LockingScript.fromHex(script),
      transactionVersion: spend.version, otherInputs: [spend.inputs[0]], outputs: spend.outputs, inputIndex: 1,
      unlockingScript: input.unlockingScript!, inputSequence: input.sequence ?? 0xffffffff, lockTime: spend.lockTime,
    } as any)
    expect(check.validate()).toBe(true)
  })

  it("refuses to sign with a key that isn't the one the card is locked to", async () => {
    const { script, serverKey, keyID } = await mint()
    const stranger = new ProtoWallet(PrivateKey.fromRandom())
    const source = new Transaction()
    source.addOutput({ lockingScript: LockingScript.fromHex(script), satoshis: 1 })
    const spend = new Transaction()
    spend.addInput({ sourceTransaction: source, sourceOutputIndex: 0 })
    spend.addOutput({ lockingScript: LockingScript.fromHex(burnScript()), satoshis: 1 })
    await expect(signOrdinalInput({ wallet: stranger, tx: spend, inputIndex: 0, lockingScript: script, sourceSatoshis: 1, params: { protocolID: CARD_PROTOCOL, keyID, counterparty: serverKey } })).rejects.toThrow(/doesn't match/)
  })
})
