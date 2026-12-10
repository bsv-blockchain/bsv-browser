import {
  checkRecipient,
  editDistance,
  loadKnownRecipients,
  shortRecipient,
  type KnownRecipient
} from '@bsv/expo-wallet-toolbox/core/services/recipientCheck'
import { addressLabel, TO_ADDRESS_LABEL_PREFIX } from '@bsv/expo-wallet-toolbox/core/pay/counterparty'

const KEY_A = '0279be667ef9dcbbac55a06295ce870b07029bfcdb2dce28d959f2815b16f81798'
// same parity-stripped first/last 4, different middle
const KEY_A_POISON = '0379be' + '0'.repeat(56) + '1798'
const KEY_B = '02c6047f9441ed7d6d3045406e95c07cd85c778e4b8cef3ca7abac09b95c709ee5'

const ADDR_REAL = '1BvBMSEYstWetqTFn5Au4m4GFg7xJaNVN2'
const ADDR_POISON = '1BvBzzzzzzzzzzzzzzzzzzzzzzzzzzNVN2'
const ADDR_OTHER = '1A1zP1eP5QGefi2DMPTfTL5SLmv7DivfNa'

describe('checkRecipient', () => {
  const known: KnownRecipient[] = [
    { kind: 'address', value: ADDR_REAL },
    { kind: 'identityKey', value: KEY_A, label: 'Alice' },
    { kind: 'handle', value: 'alice.smith@handcash.io', label: 'Alice' }
  ]

  it('flags an address sharing the first and last four characters (address poisoning)', () => {
    const r = checkRecipient({ kind: 'address', value: ADDR_POISON }, known)
    expect(r.firstTime).toBe(true)
    expect(r.lookalikeOf).toEqual({ label: shortRecipient(ADDR_REAL), value: ADDR_REAL })
  })

  it('flags an identity key with matching ends, naming the contact', () => {
    const r = checkRecipient({ kind: 'identityKey', value: KEY_A_POISON }, known)
    expect(r.lookalikeOf).toEqual({ label: 'Alice', value: KEY_A })
  })

  it('flags a handle one or two edits from a known one', () => {
    expect(checkRecipient({ kind: 'handle', value: 'alice.smiht@handcash.io' }, known).lookalikeOf?.label).toBe('Alice')
    expect(checkRecipient({ kind: 'handle', value: '@Alice.smth@handcash.io' }, known).lookalikeOf?.label).toBe('Alice')
  })

  it('does not flag an exact match, whatever its spelling case', () => {
    expect(checkRecipient({ kind: 'address', value: ADDR_REAL }, known)).toEqual({ firstTime: false })
    expect(checkRecipient({ kind: 'identityKey', value: KEY_A.toUpperCase() }, known)).toEqual({ firstTime: false })
    expect(checkRecipient({ kind: 'handle', value: 'Alice.Smith@HandCash.io' }, known)).toEqual({ firstTime: false })
  })

  it('treats a saved contact as not first time', () => {
    expect(checkRecipient({ kind: 'identityKey', value: KEY_A }, known).firstTime).toBe(false)
  })

  it('an exact key match wins over a resembling handle', () => {
    const r = checkRecipient(
      [
        { kind: 'handle', value: 'alice.smiht@handcash.io' },
        { kind: 'identityKey', value: KEY_A }
      ],
      known
    )
    expect(r).toEqual({ firstTime: false })
  })

  it('reports an unrelated new recipient as first time, not a lookalike', () => {
    expect(checkRecipient({ kind: 'address', value: ADDR_OTHER }, known)).toEqual({ firstTime: true })
    expect(checkRecipient({ kind: 'identityKey', value: KEY_B }, known)).toEqual({ firstTime: true })
    expect(checkRecipient({ kind: 'handle', value: 'bob@handcash.io' }, known)).toEqual({ firstTime: true })
  })

  it('does not fuzzy-match very short handles', () => {
    const r = checkRecipient({ kind: 'handle', value: 'rob' }, [{ kind: 'handle', value: 'bob', label: 'Bob' }])
    expect(r).toEqual({ firstTime: true })
  })

  it('does not compare across kinds', () => {
    expect(checkRecipient({ kind: 'address', value: ADDR_POISON }, [{ kind: 'identityKey', value: KEY_A }])).toEqual({
      firstTime: true
    })
  })

  it('prefers naming a contact over a bare past payee', () => {
    const r = checkRecipient({ kind: 'identityKey', value: KEY_A_POISON }, [
      { kind: 'identityKey', value: '0279be' + '1'.repeat(56) + '1798' },
      { kind: 'identityKey', value: KEY_A, label: 'Alice' }
    ])
    expect(r.lookalikeOf?.label).toBe('Alice')
  })
})

describe('editDistance', () => {
  it('counts a swap of neighbours as one edit', () => {
    expect(editDistance('smith', 'smiht')).toBe(1)
    expect(editDistance('abc', 'xyz', 1)).toBe(2)
  })
})

describe('loadKnownRecipients', () => {
  it('merges contacts, outbound payees and token counterparties, skipping inbound and failed', async () => {
    const wallet = {
      listActions: jest.fn(async () => ({
        actions: [
          { isOutgoing: true, status: 'completed', labels: ['peerpay', KEY_B] },
          { isOutgoing: true, status: 'completed', labels: ['legacy', 'outbound', addressLabel(TO_ADDRESS_LABEL_PREFIX, ADDR_REAL)] },
          { isOutgoing: false, status: 'completed', labels: ['peerpay'] },
          { isOutgoing: true, status: 'failed', labels: ['peerpay', KEY_A_POISON] }
        ]
      }))
    }
    const db = { getAllAsync: jest.fn(async () => [{ counterpartyKey: KEY_A_POISON }]) }
    const contacts = {
      listContacts: jest.fn(async () => [{ identityKey: KEY_A, name: 'Alice', cachedHandle: 'alice@handcash.io' }])
    }
    const known = await loadKnownRecipients({ wallet, db, contacts, userId: 1, adminOriginator: 'admin' })
    expect(known).toEqual([
      { kind: 'identityKey', value: KEY_A, label: 'Alice' },
      { kind: 'handle', value: 'alice@handcash.io', label: 'Alice' },
      { kind: 'identityKey', value: KEY_B },
      { kind: 'address', value: ADDR_REAL },
      { kind: 'identityKey', value: KEY_A_POISON }
    ])
  })

  it('survives a failing source', async () => {
    const wallet = { listActions: jest.fn(async () => Promise.reject(new Error('down'))) }
    const contacts = { listContacts: jest.fn(async () => [{ identityKey: KEY_A, name: 'Alice' }]) }
    const known = await loadKnownRecipients({ wallet, contacts, userId: 1 })
    expect(known).toEqual([{ kind: 'identityKey', value: KEY_A, label: 'Alice' }])
  })
})
