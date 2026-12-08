import {
  leaveTryOutPlan,
  moveMoneyPath,
  parseTryOutMarker,
  tryOutKey,
  TRY_OUT_FEE_ALLOWANCE,
  FAUCET_URL
} from '@/utils/tryOut'

const KEY = '02' + 'ab'.repeat(32)
const MAX = '2099999999999999'

describe('leaving a try-out wallet never strands money (desktop LeaveTryOutDialog)', () => {
  it('waits for the balance before offering anything', () => {
    expect(leaveTryOutPlan({ balance: null, testCoins: false, otherProfiles: 0, target: 'create' })).toEqual({ kind: 'checking' })
  })

  it('removes an empty wallet after one confirmation', () => {
    expect(leaveTryOutPlan({ balance: 0, testCoins: false, otherProfiles: 0, target: 'create' })).toEqual({ kind: 'remove', leftover: 0 })
    expect(leaveTryOutPlan({ balance: 0, testCoins: false, otherProfiles: 0, target: 'import' })).toEqual({ kind: 'remove', leftover: 0 })
  })

  it('counts a few sats that cannot pay their own fee as empty, and says what is left behind', () => {
    expect(leaveTryOutPlan({ balance: TRY_OUT_FEE_ALLOWANCE, testCoins: false, otherProfiles: 0 })).toEqual({
      kind: 'remove',
      leftover: TRY_OUT_FEE_ALLOWANCE
    })
  })

  it('never strands test coins: they are worth nothing', () => {
    expect(leaveTryOutPlan({ balance: 1_000_000, testCoins: true, otherProfiles: 0, target: 'import' })).toEqual({
      kind: 'remove',
      leftover: 1_000_000
    })
  })

  it('keeps a wallet with money when going to create: it already is a new wallet', () => {
    expect(leaveTryOutPlan({ balance: 5000, testCoins: false, otherProfiles: 0, target: 'create' })).toEqual({
      kind: 'keep',
      balance: 5000,
      reason: 'funded'
    })
  })

  it('moves the money first when going to a wallet you have', () => {
    expect(leaveTryOutPlan({ balance: 5000, testCoins: false, otherProfiles: 0, target: 'import' })).toEqual({
      kind: 'move',
      balance: 5000
    })
  })

  it('keeps an empty wallet that has other profiles on its phrase', () => {
    expect(leaveTryOutPlan({ balance: 0, testCoins: false, otherProfiles: 1, target: 'create' })).toEqual({
      kind: 'keep',
      balance: 0,
      reason: 'profiles'
    })
  })

  it('moves the money with Max, to a real Identifier only', () => {
    expect(moveMoneyPath(` ${KEY.toUpperCase()} `, MAX)).toBe(`/pay?identityKey=${KEY}&sats=${MAX}`)
    expect(moveMoneyPath('1BoatSLRHtKNngkdXEeobR76b53LETtpyT', MAX)).toBeNull()
    expect(moveMoneyPath('', MAX)).toBeNull()
  })
})

describe('the try-out marker', () => {
  it('is keyed by the Identifier, in lower case', () => {
    expect(tryOutKey(KEY.toUpperCase())).toBe(`tryOutWallet_${KEY}`)
  })

  it('reads only a well-formed marker', () => {
    expect(parseTryOutMarker(JSON.stringify({ v: 1, at: 1, chain: 'test' }))).toEqual({ v: 1, at: 1, chain: 'test' })
    expect(parseTryOutMarker(null)).toBeNull()
    expect(parseTryOutMarker('{')).toBeNull()
    expect(parseTryOutMarker(JSON.stringify({ v: 2, at: 1, chain: 'main' }))).toBeNull()
  })

  it('sends test coins to the faucet', () => {
    expect(FAUCET_URL).toBe('https://bsvblockchain.com/faucet')
  })
})
