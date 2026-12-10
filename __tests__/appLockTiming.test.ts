import { APP_LOCK_TIMEOUT_MS, isAppLockTimeout, shouldLockOnResume } from '@/utils/appLockTiming'

const T0 = 1_700_000_000_000
const MIN = 60_000

describe('shouldLockOnResume', () => {
  it('never locks when the app was not backgrounded', () => {
    expect(shouldLockOnResume(null, T0, 'immediately')).toBe(false)
    expect(shouldLockOnResume(null, T0, '15m')).toBe(false)
  })

  it('"immediately" locks after any time in the background', () => {
    expect(shouldLockOnResume(T0, T0, 'immediately')).toBe(true)
    expect(shouldLockOnResume(T0, T0 + 1, 'immediately')).toBe(true)
  })

  it.each([
    ['1m', 1],
    ['5m', 5],
    ['15m', 15]
  ] as const)('%s stays unlocked just under the limit and locks at it', (timeout, minutes) => {
    expect(shouldLockOnResume(T0, T0 + minutes * MIN - 1, timeout)).toBe(false)
    expect(shouldLockOnResume(T0, T0 + minutes * MIN, timeout)).toBe(true)
    expect(shouldLockOnResume(T0, T0 + minutes * MIN + 1, timeout)).toBe(true)
  })

  it('locks if the clock went backwards while away (fails closed)', () => {
    expect(shouldLockOnResume(T0, T0 - 1000, '15m')).toBe(true)
  })

  it('ignores a non-finite timestamp', () => {
    expect(shouldLockOnResume(Number.NaN, T0, 'immediately')).toBe(false)
  })

  it('falls back to 1 minute for an unknown stored timeout', () => {
    const bogus = 'forever' as unknown as '1m'
    expect(shouldLockOnResume(T0, T0 + MIN - 1, bogus)).toBe(false)
    expect(shouldLockOnResume(T0, T0 + MIN, bogus)).toBe(true)
  })
})

describe('isAppLockTimeout', () => {
  it('accepts only the known choices', () => {
    for (const key of Object.keys(APP_LOCK_TIMEOUT_MS)) expect(isAppLockTimeout(key)).toBe(true)
    expect(isAppLockTimeout('30m')).toBe(false)
    expect(isAppLockTimeout(60)).toBe(false)
    expect(isAppLockTimeout(undefined)).toBe(false)
  })
})
