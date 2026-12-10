import { quickPeople, recentPayees } from '@bsv/expo-wallet-toolbox/core/contacts/quickPeople'
import { QUICK_AMOUNTS, payPreview, quickAmounts } from '@bsv/expo-wallet-toolbox/core/pay/payPreview'

const key = (n: number) => '02' + n.toString(16).padStart(64, '0')
const paid = (n: number, sats: number, status = 'completed') => ({ satoshis: -sats, status, isOutgoing: true, labels: ['peerpay', key(n)] })

describe('quick people (Home faces)', () => {
  const contacts = [
    { identityKey: key(1), name: 'Zoe', favourite: true },
    { identityKey: key(2), name: 'Adam', favourite: true, cachedAvatarUrl: 'https://x/a.png' },
    { identityKey: key(3), name: 'Bea', favourite: false }
  ]

  it('lists people paid lately, newest first, once each', () => {
    expect(recentPayees([paid(3, 50), paid(4, 20), paid(3, 10), paid(5, 9, 'failed')])).toEqual([
      { identityKey: key(3), lastPaid: 50 },
      { identityKey: key(4), lastPaid: 20 }
    ])
  })

  it('puts favourites first (by name), then recents, at most five, never yourself', () => {
    const people = quickPeople({
      contacts,
      actions: [paid(3, 50), paid(1, 5), paid(9, 7), paid(4, 1), paid(5, 1), paid(6, 1), paid(7, 1)],
      self: key(9)
    })
    expect(people.map(p => p.identityKey)).toEqual([key(2), key(1), key(3), key(4), key(5)])
    expect(people[0]).toMatchObject({ name: 'Adam', photo: 'https://x/a.png', favourite: true })
    expect(people[1]).toMatchObject({ name: 'Zoe', lastPaid: 5 })
    expect(people[2]).toMatchObject({ name: 'Bea', favourite: false, lastPaid: 50 })
    // Someone not saved is named by their short key.
    expect(people[3].name).toContain('…')
  })

  it('ignores money in', () => {
    expect(quickPeople({ contacts: [], actions: [{ satoshis: 100, status: 'completed', senderIdentityKey: key(5) }] })).toEqual([])
  })
})

describe('fee line and quick amounts (desktop payMax / payStepsModel)', () => {
  it('offers desktop presets, with the last amount first', () => {
    expect(QUICK_AMOUNTS).toEqual([1000, 10000, 100000])
    expect(quickAmounts(null).map(r => r.sats)).toEqual([1000, 10000, 100000])
    expect(quickAmounts(2500)[0]).toEqual({ sats: 2500, last: true })
    expect(quickAmounts(10000).map(r => r.sats)).toEqual([10000, 1000, 100000])
  })

  it('estimates the fee and what is left', () => {
    const preview = payPreview({ amount: 1000, balance: 100000, coins: [100000], rate: 100 })!
    expect(preview.exact).toBe(false)
    expect(preview.fee).toBeGreaterThan(0)
    expect(preview.fee).toBeLessThan(100)
    expect(preview.after).toBe(100000 - 1000 - preview.fee)
    expect(preview.over).toBe(false)
  })

  it('says when an amount and its fee are more than the wallet has', () => {
    expect(payPreview({ amount: 100000, balance: 100000, coins: [100000], rate: 100 })!.over).toBe(true)
    expect(payPreview({ amount: 0, balance: 100, coins: null, rate: 100 })).toBeNull()
  })
})
