/**
 * Blocked apps (desktop src/lib/components/permissions/blockedApps.ts, ported to the toolbox core/permissions): kept per profile identity key in
 * localStorage, matched by host, never blocking the wallet itself.
 */
import {
  blockApp, blockedAppsKey, blockHost, isAppBlocked, listBlockedApps, MAX_BLOCKED_APPS, unblockApp, type BlockStorage,
} from '@bsv/expo-wallet-toolbox/core/permissions/blockedApps'

const memory = (seed: Record<string, string> = {}): BlockStorage & { data: Record<string, string> } => {
  const data = { ...seed }
  return { data, getItem: k => (k in data ? data[k] : null), setItem: (k, v) => { data[k] = v } }
}
const ALICE = '02' + 'aa'.repeat(32)
const BOB = '03' + 'bb'.repeat(32)

describe('blockHost', () => {
  it('matches an app by host: no scheme, path, port or case', () => {
    expect(blockHost('https://Example.com:8080/pay?x=1')).toBe('example.com')
    expect(blockHost('example.com')).toBe('example.com')
    expect(blockHost('http://localhost:3000')).toBe('localhost')
    expect(blockHost('')).toBe('')
    expect(blockHost(undefined)).toBe('')
  })
})

describe('blocked apps storage', () => {
  it('blocks per profile, under blocked-apps-v1:<identityKey>', () => {
    const store = memory()
    blockApp(store, ALICE, 'https://evil.example', { now: 1000 })
    expect(Object.keys(store.data)).toEqual([blockedAppsKey(ALICE)])
    expect(blockedAppsKey(ALICE)).toBe(`blocked-apps-v1:${ALICE}`)
    expect(isAppBlocked(store, ALICE, 'evil.example')).toBe(true)
    expect(isAppBlocked(store, BOB, 'evil.example')).toBe(false)
    expect(listBlockedApps(store, ALICE)).toEqual([{ origin: 'evil.example', blockedAt: 1000 }])
  })

  it('a block covers every port and scheme of the host, as the wallet\'s own grants do', () => {
    const store = memory()
    blockApp(store, ALICE, 'evil.example:3000')
    expect(isAppBlocked(store, ALICE, 'https://evil.example')).toBe(true)
    expect(isAppBlocked(store, ALICE, 'http://evil.example:4000/x')).toBe(true)
    expect(isAppBlocked(store, ALICE, 'notevil.example')).toBe(false)
  })

  it('keeps one entry per host, newest first, and unblocks by host', () => {
    const store = memory()
    blockApp(store, ALICE, 'a.example', { now: 1 })
    blockApp(store, ALICE, 'b.example', { now: 2 })
    blockApp(store, ALICE, 'https://a.example:9', { now: 3 })
    expect(listBlockedApps(store, ALICE).map(a => a.origin)).toEqual(['a.example:9', 'b.example'])
    expect(unblockApp(store, ALICE, 'A.EXAMPLE').map(a => a.origin)).toEqual(['b.example'])
    expect(isAppBlocked(store, ALICE, 'a.example')).toBe(false)
  })

  it('never blocks a protected origin (the wallet itself), or without a profile', () => {
    const store = memory()
    expect(blockApp(store, ALICE, 'admin.example.com', { protectedOrigins: ['admin.example.com'] })).toEqual([])
    expect(blockApp(store, '', 'evil.example')).toEqual([])
    expect(store.data).toEqual({})
  })

  it('reads broken or foreign data as nothing blocked', () => {
    expect(listBlockedApps(memory({ [blockedAppsKey(ALICE)]: '{nope' }), ALICE)).toEqual([])
    expect(listBlockedApps(memory({ [blockedAppsKey(ALICE)]: JSON.stringify({ v: 2, apps: [] }) }), ALICE)).toEqual([])
    const mixed = memory({ [blockedAppsKey(ALICE)]: JSON.stringify({ v: 1, apps: [{ origin: 'ok.example', blockedAt: 1 }, { origin: 5 }, null] }) })
    expect(listBlockedApps(mixed, ALICE)).toEqual([{ origin: 'ok.example', blockedAt: 1 }])
    const throwing: BlockStorage = { getItem: () => { throw new Error('denied') }, setItem: () => { throw new Error('quota') } }
    expect(isAppBlocked(throwing, ALICE, 'x.example')).toBe(false)
    expect(() => blockApp(throwing, ALICE, 'x.example')).not.toThrow()
  })

  it('keeps at most MAX_BLOCKED_APPS, dropping the oldest', () => {
    const store = memory()
    for (let i = 0; i <= MAX_BLOCKED_APPS; i++) blockApp(store, ALICE, `app${i}.example`, { now: i })
    const apps = listBlockedApps(store, ALICE)
    expect(apps).toHaveLength(MAX_BLOCKED_APPS)
    expect(isAppBlocked(store, ALICE, 'app0.example')).toBe(false)
    expect(isAppBlocked(store, ALICE, `app${MAX_BLOCKED_APPS}.example`)).toBe(true)
  })
})
