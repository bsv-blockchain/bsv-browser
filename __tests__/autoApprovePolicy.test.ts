import AsyncStorage from '@react-native-async-storage/async-storage'
import {
  createAutoApprovePolicy,
  sumLedgerByOriginator,
  type AutoApprovePolicyDeps
} from '@bsv/expo-wallet-toolbox/core/services/autoApprovePolicy'
import { autoApproveSiteLimits, parseSiteLimits } from '@bsv/expo-wallet-toolbox/core/services/autoApproveSiteLimits'
import { AUTO_APPROVE_SITE_LIMITS_STORAGE_KEY } from '@bsv/expo-wallet-toolbox/core/constants'

const DAY = 24 * 60 * 60 * 1000

function setup(overrides: Partial<AutoApprovePolicyDeps> = {}) {
  let now = 1_000_000_000
  const policy = createAutoApprovePolicy({
    now: () => now,
    threshold: () => 1_000,
    cooldownMs: 10_000,
    dailyCapSats: 5_000,
    ...overrides
  })
  const approve = (originator: string, satoshis: number) => {
    const decision = policy.shouldAutoApprove({ originator, satoshis })
    if (decision.approve) policy.record({ originator, satoshis, at: now })
    return decision
  }
  return {
    policy,
    approve,
    advance: (ms: number) => {
      now += ms
    }
  }
}

describe('autoApprovePolicy — global threshold (unchanged behaviour)', () => {
  it('approves at or under the threshold and asks above it', () => {
    const { approve } = setup()
    expect(approve('a.com', 1_000)).toEqual({ approve: true, reason: null })
    expect(approve('b.com', 1_001)).toEqual({ approve: false, reason: 'over-threshold' })
  })

  it('works without thresholdFor (backward compatible)', () => {
    const { approve } = setup({ thresholdFor: undefined })
    expect(approve('a.com', 500).approve).toBe(true)
  })
})

describe('autoApprovePolicy — per-site override', () => {
  it('a site limit replaces the global threshold for that site only', () => {
    const limits: Record<string, number> = { 'big.com': 10_000, 'small.com': 100 }
    const { approve } = setup({ thresholdFor: o => limits[o] })
    expect(approve('big.com', 4_000).approve).toBe(true) // above global 1,000, within its own 10,000
    expect(approve('small.com', 500)).toEqual({ approve: false, reason: 'over-threshold' }) // under global, over its own 100
    expect(approve('other.com', 500).approve).toBe(true) // no override: global applies
  })

  it('a site set to Off (0) always asks, even when the global threshold would allow it', () => {
    const { approve } = setup({ thresholdFor: o => (o === 'off.com' ? 0 : undefined) })
    expect(approve('off.com', 1)).toEqual({ approve: false, reason: 'over-threshold' })
    expect(approve('on.com', 1).approve).toBe(true)
  })

  it('a site limit applies even when the global threshold is off', () => {
    const { approve } = setup({ threshold: () => 0, thresholdFor: o => (o === 'a.com' ? 100 : undefined) })
    expect(approve('a.com', 100).approve).toBe(true)
    expect(approve('b.com', 1)).toEqual({ approve: false, reason: 'over-threshold' })
  })

  it('reads the override fresh on every decision', () => {
    let limit: number | undefined = 0
    const { approve } = setup({ thresholdFor: () => limit })
    expect(approve('a.com', 50).approve).toBe(false)
    limit = 100
    expect(approve('a.com', 50).approve).toBe(true)
  })

  it('the global 24h cap still binds over a generous site limit', () => {
    const { approve, advance } = setup({ thresholdFor: () => 4_000 })
    expect(approve('a.com', 4_000).approve).toBe(true)
    advance(20_000)
    expect(approve('a.com', 1_500)).toEqual({ approve: false, reason: 'daily-cap' }) // 5,500 > 5,000 cap
    expect(approve('b.com', 1_500)).toEqual({ approve: false, reason: 'daily-cap' }) // cap is across sites
    expect(approve('b.com', 1_000).approve).toBe(true) // exactly reaches the cap
    advance(DAY)
    expect(approve('a.com', 4_000).approve).toBe(true) // window rolled over
  })

  it('the per-site cooldown still applies under an override', () => {
    const { approve, advance } = setup({ thresholdFor: () => 4_000 })
    expect(approve('a.com', 10).approve).toBe(true)
    expect(approve('a.com', 10)).toEqual({ approve: false, reason: 'cooldown' })
    advance(10_000)
    expect(approve('a.com', 10).approve).toBe(true)
  })
})

describe('auto-paid totals per site', () => {
  it('spentByOriginator sums the last 24h per site and drops older entries', () => {
    const { approve, advance, policy } = setup()
    approve('a.com', 300)
    advance(DAY - 1_000)
    approve('a.com', 200)
    approve('b.com', 50)
    expect(Object.fromEntries(policy.spentByOriginator())).toEqual({ 'a.com': 500, 'b.com': 50 })
    advance(2_000) // the first a.com payment is now over 24h old
    expect(Object.fromEntries(policy.spentByOriginator())).toEqual({ 'a.com': 200, 'b.com': 50 })
  })

  it('sumLedgerByOriginator skips malformed entries', () => {
    const now = 10 * DAY
    const totals = sumLedgerByOriginator(
      [
        { originator: 'a.com', satoshis: 10, at: now - 1 },
        { originator: 'a.com', satoshis: -5, at: now - 1 },
        { originator: 'b.com', satoshis: 10, at: now - DAY },
        null as never
      ],
      now
    )
    expect(Object.fromEntries(totals)).toEqual({ 'a.com': 10 })
  })
})

describe('autoApproveSiteLimits store', () => {
  beforeEach(async () => {
    await AsyncStorage.clear()
    await autoApproveSiteLimits.reload()
  })

  it('parseSiteLimits keeps only non-negative integer limits', () => {
    expect(Object.fromEntries(parseSiteLimits({ 'a.com': 100, 'b.com': 0, 'c.com': -1, 'd.com': '5', 'e.com': 1.5 }))).toEqual({
      'a.com': 100,
      'b.com': 0
    })
    expect(parseSiteLimits([1, 2]).size).toBe(0)
    expect(parseSiteLimits(null).size).toBe(0)
  })

  it('persists overrides, reloads them, and clears one', async () => {
    autoApproveSiteLimits.set('a.com', 1_000)
    autoApproveSiteLimits.set('b.com', 0)
    expect(autoApproveSiteLimits.get('a.com')).toBe(1_000)
    expect(autoApproveSiteLimits.get('b.com')).toBe(0)
    expect(autoApproveSiteLimits.get('c.com')).toBeUndefined()
    await new Promise(r => setTimeout(r, 0))
    expect(JSON.parse((await AsyncStorage.getItem(AUTO_APPROVE_SITE_LIMITS_STORAGE_KEY))!)).toEqual({
      'a.com': 1_000,
      'b.com': 0
    })

    autoApproveSiteLimits.clear('a.com')
    await new Promise(r => setTimeout(r, 0))
    await autoApproveSiteLimits.reload()
    expect(autoApproveSiteLimits.get('a.com')).toBeUndefined()
    expect(autoApproveSiteLimits.get('b.com')).toBe(0)
  })
})
