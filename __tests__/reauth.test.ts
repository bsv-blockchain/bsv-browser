import { createReauthMemory, isReauthFresh, reauthenticate, REAUTH_WINDOW_MS } from '@/utils/reauth'

describe('reauth window (desktop services/reauth.ts)', () => {
  it('is fresh for five minutes after confirming, and not before or after', () => {
    expect(isReauthFresh(null, 1000)).toBe(false)
    expect(isReauthFresh(1000, 1000)).toBe(true)
    expect(isReauthFresh(1000, 1000 + REAUTH_WINDOW_MS - 1)).toBe(true)
    expect(isReauthFresh(1000, 1000 + REAUTH_WINDOW_MS)).toBe(false)
    // a clock set back doesn't count
    expect(isReauthFresh(5000, 4000)).toBe(false)
    expect(isReauthFresh(Number.NaN, 4000)).toBe(false)
  })

  it('remembers in memory only, and locking forgets it', () => {
    let now = 0
    const memory = createReauthMemory(() => now)
    expect(memory.isFresh()).toBe(false)
    memory.confirm()
    now = 4 * 60_000
    expect(memory.isFresh()).toBe(true)
    memory.clear()
    expect(memory.isFresh()).toBe(false)
  })

  it('asks once, then not again within the window', async () => {
    let now = 0
    const memory = createReauthMemory(() => now)
    const authenticate = jest.fn().mockResolvedValue(true)
    const deps = { memory, available: async () => true, authenticate }
    await expect(reauthenticate('Show recovery phrase', deps)).resolves.toBe(true)
    now = 60_000
    await expect(reauthenticate('Print emergency kit', deps)).resolves.toBe(true)
    expect(authenticate).toHaveBeenCalledTimes(1)
    expect(authenticate).toHaveBeenCalledWith('Show recovery phrase')
    now = REAUTH_WINDOW_MS + 1
    await reauthenticate('Delete wallet', deps)
    expect(authenticate).toHaveBeenCalledTimes(2)
  })

  it('a failed or cancelled prompt starts no window', async () => {
    const memory = createReauthMemory(() => 0)
    const authenticate = jest.fn().mockResolvedValue(false)
    await expect(reauthenticate('x', { memory, available: async () => true, authenticate })).resolves.toBe(false)
    expect(memory.isFresh()).toBe(false)
  })

  it('goes straight on with nothing to check on this phone', async () => {
    const memory = createReauthMemory(() => 0)
    const authenticate = jest.fn()
    await expect(reauthenticate('x', { memory, available: async () => false, authenticate })).resolves.toBe(true)
    expect(authenticate).not.toHaveBeenCalled()
  })
})
