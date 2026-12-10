import {
  CACHED_ACTIONS_LIMIT,
  OVERVIEW_CACHE_PREFIX,
  buildOverviewEntry,
  overviewCacheKey,
  overviewCacheKeys,
  parseOverviewEntry,
  readOverviewCache,
  trimAction,
  writeOverviewCache
} from '@bsv/expo-wallet-toolbox/core/walletOverviewCache'

jest.mock('@react-native-async-storage/async-storage', () => ({
  setItem: jest.fn(() => Promise.resolve()),
  getItem: jest.fn(() => Promise.resolve(null)),
  removeItem: jest.fn(() => Promise.resolve())
}))

const KEY = '02' + 'ab'.repeat(32)
const SENDER = '03' + 'cd'.repeat(32)
const txid = (n: number) => n.toString(16).padStart(64, '0')

const memory = () => {
  const map = new Map<string, string>()
  return {
    map,
    getItem: async (k: string) => map.get(k) ?? null,
    setItem: async (k: string, v: string) => {
      map.set(k, v)
    }
  }
}

const fullAction = (n: number) => ({
  txid: txid(n),
  satoshis: -1000 * n,
  status: 'completed',
  isOutgoing: true,
  description: `Payment ${n}`,
  version: 1,
  lockTime: 0,
  labels: ['peerpay', SENDER],
  created_at: '2026-12-01T10:00:00.000Z',
  senderIdentityKey: SENDER,
  // Everything below must never reach storage.
  inputs: [{ sourceOutpoint: 'x.0', unlockingScript: 'deadbeef' }],
  outputs: [{ lockingScript: '76a9', customInstructions: 'secret' }],
  reference: 'ref' + n
})

describe('wallet overview cache (instant start)', () => {
  it('keeps only the fields the rows draw', () => {
    const trimmed = trimAction(fullAction(1))
    expect(Object.keys(trimmed).sort()).toEqual(
      [
        'created_at',
        'description',
        'isOutgoing',
        'labels',
        'lockTime',
        'reference',
        'satoshis',
        'senderIdentityKey',
        'status',
        'txid',
        'version'
      ].sort()
    )
    expect(JSON.stringify(trimmed)).not.toContain('secret')
    expect(JSON.stringify(trimmed)).not.toContain('deadbeef')
  })

  it('normalises times and drops a sender that is not a key', () => {
    const trimmed = trimAction({ ...fullAction(2), created_at: 1764583200000, senderIdentityKey: 'not a key' })
    expect(trimmed.created_at).toBe(new Date(1764583200000).toISOString())
    expect(trimmed.senderIdentityKey).toBeUndefined()
  })

  it('keeps the newest 30, trimmed, with the total', () => {
    const actions = Array.from({ length: 45 }, (_, i) => fullAction(i + 1))
    const entry = buildOverviewEntry({ balance: 5000, actions, totalActions: 120 }, 1_000)!
    expect(entry.actions).toHaveLength(CACHED_ACTIONS_LIMIT)
    expect(entry.actions[0].txid).toBe(txid(1))
    expect(entry.totalActions).toBe(120)
    expect(entry.savedAt).toBe(1_000)
  })

  it('writes nothing without a balance', () => {
    expect(buildOverviewEntry({ balance: null, actions: [fullAction(1)] })).toBeNull()
  })

  it('round-trips per identity and network, and never mixes them', async () => {
    const storage = memory()
    await writeOverviewCache(storage, KEY, 'main', { balance: 42, actions: [fullAction(1)], totalActions: 1 }, 0, 7)
    const back = await readOverviewCache(storage, KEY, 'main', 0)
    expect(back).toEqual({ balance: 42, actions: [trimAction(fullAction(1))], totalActions: 1, savedAt: 7 })
    expect(await readOverviewCache(storage, KEY, 'test', 0)).toBeNull()
    expect(await readOverviewCache(storage, SENDER, 'main', 0)).toBeNull()
    expect(await readOverviewCache(storage, undefined, 'main', 0)).toBeNull()
  })

  it('scopes the key to the profile, so a removed profile sweeps it', () => {
    expect(overviewCacheKey(KEY, 'main', 0)).toBe(`${OVERVIEW_CACHE_PREFIX}${KEY}:main`)
    expect(overviewCacheKey(KEY, 'main', 3)).toBe(`${OVERVIEW_CACHE_PREFIX}${KEY}:main__p3`)
  })

  it('refuses entries it did not write', () => {
    expect(parseOverviewEntry('not json')).toBeNull()
    expect(parseOverviewEntry(JSON.stringify({ balance: 'lots', actions: [], totalActions: 0, savedAt: 1 }))).toBeNull()
    expect(
      parseOverviewEntry(
        JSON.stringify({ balance: 1, actions: [{ ...trimAction(fullAction(1)), txid: 'zz' }], totalActions: 1, savedAt: 1 })
      )
    ).toBeNull()
    expect(
      parseOverviewEntry(
        JSON.stringify({
          balance: 1,
          actions: Array.from({ length: CACHED_ACTIONS_LIMIT + 1 }, (_, i) => trimAction(fullAction(i + 1))),
          totalActions: 99,
          savedAt: 1
        })
      )
    ).toBeNull()
  })

  it('finds every key it wrote, for logout', () => {
    const keys = [overviewCacheKey(KEY, 'main', 0), overviewCacheKey(KEY, 'test', 2), 'cached_wallet_balance_main', 'other']
    expect(overviewCacheKeys(keys)).toEqual([keys[0], keys[1]])
  })
})
