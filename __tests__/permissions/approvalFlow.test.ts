/**
 * The approval controls in the permission flow (the toolbox's core/permissions), ported from
 * desktop's promptDuration.test.ts and blockedAppsGate.test.ts / requestLogWiring.test.ts:
 *   - how long an approval lasts, and the remembered last choice per prompt kind;
 *   - blocked apps are denied before any prompt; "Until I lock" repeats are granted silently;
 *   - each request is logged once with how it was answered;
 *   - "Don't allow and block" denies everything the app has waiting.
 */
import AsyncStorage from '@react-native-async-storage/async-storage'
import { WalletPermissionsManager } from '@bsv/wallet-toolbox-mobile'
import { GRANT_30_DAYS_SECONDS, grantParamsFor } from '@bsv/expo-wallet-toolbox/ui/components/ui/grantDuration'
import {
  DEFAULT_DURATION,
  durationKey,
  durationsFor,
  readDuration,
  writeDuration
} from '@bsv/expo-wallet-toolbox/core/permissions/promptDuration'
import { gatePermissionRequest } from '@bsv/expo-wallet-toolbox/core/permissions/requestGate'
import {
  clearSessionGrants,
  createSessionGrants,
  getSessionEnd,
  sessionGrants,
  sessionKey,
  setSessionEnd
} from '@bsv/expo-wallet-toolbox/core/permissions/sessionGrants'
import { blockAppNow, isBlockedNow, unblockAppNow } from '@bsv/expo-wallet-toolbox/core/permissions/blockedApps'
import { listRequestsNow } from '@bsv/expo-wallet-toolbox/core/permissions/requestLog'
import {
  attachPermissionsManager,
  blockAndDenyAll,
  gateRequest,
  logAs,
  setDenyAllHandler
} from '@bsv/expo-wallet-toolbox/core/permissions/permissionFlow'
import { __resetPermissionStoreForTests } from '@bsv/expo-wallet-toolbox/core/permissions/store'
import { mintGrantTag, unverifiedOriginator } from '@bsv/expo-wallet-toolbox/core/bridge/unverifiedOriginator'

const ALICE = '02' + 'aa'.repeat(32)
const BOB = '03' + 'bb'.repeat(32)
const NOW = Date.UTC(2026, 11, 7, 12, 0, 0)

const memory = (seed: Record<string, string> = {}) => {
  const data = { ...seed }
  return { data, getItem: (k: string) => (k in data ? data[k] : null), setItem: (k: string, v: string) => void (data[k] = v) }
}

const protocolReq = (requestID: string, originator = 'evil.example') => ({
  requestID,
  originator,
  privileged: false,
  protocolID: [2, 'todo list'] as [number, string],
  counterparty: 'self'
})
const basketReq = (requestID: string, originator = 'evil.example', basket = 'todo') => ({ requestID, originator, basket })

const flush = () => new Promise(resolve => setTimeout(resolve, 0))

/** A manager whose answer calls are mocks; `mocks` keeps them, since attaching wraps the methods. */
function fakeManager() {
  const mocks = {
    grantPermission: jest.fn(async (_: unknown) => {}),
    denyPermission: jest.fn(async (_: string) => {}),
    grantGroupedPermission: jest.fn(async (_: unknown) => {}),
    denyGroupedPermission: jest.fn(async (_: string) => {}),
    dismissGroupedPermission: jest.fn(async (_: string) => {})
  }
  return { ...mocks, mocks }
}

afterAll(() => __resetPermissionStoreForTests())

beforeEach(async () => {
  // AsyncStorage (the jest mock) outlives each test: start every one with nothing saved.
  await AsyncStorage.clear()
  __resetPermissionStoreForTests()
  clearSessionGrants()
  setDenyAllHandler(null)
})

describe('grant arguments', () => {
  it('"Always" is exactly the grant Allow made before (no expiry, not ephemeral)', () => {
    expect(DEFAULT_DURATION).toBe('always')
    expect(grantParamsFor('always', NOW)).toEqual({})
  })
  it('"Just this time" and "Until I lock" grant ephemerally, storing nothing', () => {
    expect(grantParamsFor('once', NOW)).toEqual({ ephemeral: true })
    expect(grantParamsFor('session', NOW)).toEqual({ ephemeral: true })
  })
  it('"For 30 days" stores a grant expiring in 30 days, in unix seconds', () => {
    expect(grantParamsFor('30d', NOW)).toEqual({ expiry: Math.floor(NOW / 1000) + GRANT_30_DAYS_SECONDS })
  })
})

describe('choices per prompt kind', () => {
  it('protocol, basket and certificate prompts offer all four', () => {
    for (const kind of ['protocol', 'basket', 'certificate'] as const) {
      expect(durationsFor(kind)).toEqual(['once', 'session', '30d', 'always'])
    }
  })
  it('counterparty and grouped prompts have no one-time grant, so only 30 days and Always', () => {
    expect(durationsFor('counterparty')).toEqual(['30d', 'always'])
    expect(durationsFor('group')).toEqual(['30d', 'always'])
  })
  it('says what "Until I lock" means: until the app locks, or with app lock off, until I leave', () => {
    setSessionEnd('lock')
    expect(getSessionEnd()).toBe('lock')
    setSessionEnd('leave')
    expect(getSessionEnd()).toBe('leave')
  })
})

describe('the remembered choice', () => {
  it('defaults to Always and remembers the last choice per kind, under desktop\'s names', () => {
    const store = memory()
    expect(readDuration(store, 'protocol')).toBe('always')
    writeDuration(store, 'protocol', 'once')
    writeDuration(store, 'basket', '30d')
    expect(store.data).toEqual({ [durationKey('protocol')]: 'once', [durationKey('basket')]: 'days30' })
    expect(durationKey('protocol')).toBe('prompts-duration-v1:protocol')
    expect(readDuration(store, 'protocol')).toBe('once')
    expect(readDuration(store, 'basket')).toBe('30d')
    expect(readDuration(store, 'certificate')).toBe('always')
  })
  it('ignores a choice the kind does not offer, and unknown or unreadable values', () => {
    const store = memory({ [durationKey('group')]: 'once', [durationKey('protocol')]: 'forever' })
    expect(readDuration(store, 'group')).toBe('always')
    expect(readDuration(store, 'protocol')).toBe('always')
    writeDuration(store, 'counterparty', 'session')
    expect(store.data[durationKey('counterparty')]).toBeUndefined()
    const broken = {
      getItem: () => {
        throw new Error('denied')
      },
      setItem: () => {
        throw new Error('quota')
      }
    }
    expect(readDuration(broken, 'basket')).toBe('always')
    expect(() => writeDuration(broken, 'basket', 'once')).not.toThrow()
    expect(readDuration(null, 'basket')).toBe('always')
  })
})

describe('gatePermissionRequest', () => {
  it('denies a blocked app, asks otherwise', () => {
    const sessions = createSessionGrants()
    const deps = { isBlocked: (o?: string) => o === 'evil.example', scope: () => ALICE, sessions }
    expect(gatePermissionRequest('spending', { requestID: 'r1', originator: 'evil.example' }, deps)).toBe('deny')
    expect(gatePermissionRequest('group', { requestID: 'r2', originator: 'evil.example' }, deps)).toBe('deny')
    expect(gatePermissionRequest('spending', { requestID: 'r3', originator: 'good.example' }, deps)).toBe('ask')
  })

  it('grants silently what was approved "Until I lock", for the same request only', () => {
    const sessions = createSessionGrants()
    const deps = { isBlocked: () => false, scope: () => ALICE, sessions }
    expect(gatePermissionRequest('protocol', protocolReq('p1', 'good.example'), deps)).toBe('ask')
    expect(sessions.remember('p1')).toBe(true)
    expect(gatePermissionRequest('protocol', protocolReq('p2', 'good.example'), deps)).toBe('grant-session')
    expect(gatePermissionRequest('protocol', { ...protocolReq('p3', 'good.example'), protocolID: [2, 'other'] }, deps)).toBe('ask')
    expect(gatePermissionRequest('protocol', protocolReq('p4', 'other.example'), deps)).toBe('ask')
    expect(gatePermissionRequest('protocol', { ...protocolReq('p5', 'good.example'), privileged: true }, deps)).toBe('ask')
    // Another profile never inherits it.
    expect(gatePermissionRequest('protocol', protocolReq('p6', 'good.example'), { ...deps, scope: () => BOB })).toBe('ask')
  })
})

describe('session keys', () => {
  it("follow the toolbox's own grant matching", () => {
    expect(sessionKey('protocol', protocolReq('x', 'https://a.example:3000') as any, ALICE)).toBe(
      sessionKey('protocol', protocolReq('y', 'a.example') as any, ALICE)
    )
    // Level 1 protocols are not tied to a counterparty.
    const l1 = (counterparty: string) => sessionKey('protocol', { originator: 'a.example', protocolID: [1, 'p'], counterparty }, ALICE)
    expect(l1('self')).toBe(l1('02ff'))
    expect(
      sessionKey('certificate', { originator: 'a.example', certificate: { certType: 'T', verifier: 'V', fields: ['b', 'a'] } }, ALICE)
    ).toBe(sessionKey('certificate', { originator: 'a.example', certificate: { certType: 'T', verifier: 'V', fields: ['a', 'b'] } }, ALICE))
    expect(sessionKey('basket', { originator: 'a.example' }, ALICE)).toBeNull()
    expect(sessionKey('basket', { originator: 'a.example', basket: 'b' }, '')).toBeNull()
  })

  it('are forgotten when the app locks', () => {
    sessionGrants.note('r', 'k')
    sessionGrants.remember('r')
    expect(sessionGrants.has('k')).toBe(true)
    clearSessionGrants()
    expect(sessionGrants.has('k')).toBe(false)
  })
})

describe('the permission flow', () => {
  it('denies every kind of request from a blocked app with its requestID, logs it, and asks for nothing', async () => {
    const pm = fakeManager()
    await attachPermissionsManager(pm, { identityKey: ALICE, chain: 'main' })
    blockAppNow('evil.example')
    const asked = await Promise.all([
      gateRequest('basket', basketReq('b1')),
      gateRequest('protocol', protocolReq('p1', 'https://evil.example:8080')),
      gateRequest('spending', { requestID: 's1', originator: 'evil.example', spending: { satoshis: 5 } }),
      gateRequest('group', { requestID: 'g1', originator: 'evil.example', permissions: {} })
    ])
    await flush()
    expect(asked).toEqual([false, false, false, false])
    expect(pm.mocks.denyPermission.mock.calls.map(c => c[0]).sort()).toEqual(['b1', 'g1', 'p1', 's1'])
    expect(listRequestsNow().map(e => e.outcome)).toEqual(['blocked', 'blocked', 'blocked', 'blocked'])
  })

  it('still asks for other apps, and for the same app on another profile', async () => {
    const pm = fakeManager()
    await attachPermissionsManager(pm, { identityKey: ALICE, chain: 'main' })
    blockAppNow('evil.example')
    expect(await gateRequest('basket', basketReq('b1', 'good.example'))).toBe(true)
    await attachPermissionsManager(pm, { identityKey: BOB, chain: 'main' })
    expect(isBlockedNow('evil.example')).toBe(false)
    expect(await gateRequest('basket', basketReq('b2'))).toBe(true)
    expect(pm.mocks.denyPermission).not.toHaveBeenCalled()
  })

  it('answers an "Until I lock" request again with an ephemeral grant, logged as automatic', async () => {
    const pm = fakeManager()
    await attachPermissionsManager(pm, { identityKey: ALICE, chain: 'main' })
    expect(await gateRequest('basket', basketReq('b1', 'good.example'))).toBe(true)
    // The prompt's "Until I lock": remember, then the ephemeral grant.
    sessionGrants.remember('b1')
    await (pm as any).grantPermission({ requestID: 'b1', ephemeral: true })
    expect(await gateRequest('basket', basketReq('b2', 'good.example'))).toBe(false)
    await flush()
    expect(pm.mocks.grantPermission).toHaveBeenLastCalledWith({ requestID: 'b2', ephemeral: true })
    // A different basket still asks.
    expect(await gateRequest('basket', basketReq('b3', 'good.example', 'other'))).toBe(true)
    expect(listRequestsNow().map(e => e.outcome)).toEqual(['auto', 'session'])
  })

  it('always asks an unverified site, even for a request approved "Until I lock"', async () => {
    const pm = fakeManager()
    await attachPermissionsManager(pm, { identityKey: ALICE, chain: 'main' })
    const forged = unverifiedOriginator('good.example', mintGrantTag())
    expect(await gateRequest('basket', basketReq('b1', forged))).toBe(true)
    sessionGrants.remember('b1')
    await (pm as any).grantPermission({ requestID: 'b1', ephemeral: true })
    pm.mocks.grantPermission.mockClear()
    // The same request again from the same unverified origin: asked, never granted silently.
    expect(await gateRequest('basket', basketReq('b2', forged))).toBe(true)
    await flush()
    expect(pm.mocks.grantPermission).not.toHaveBeenCalled()
  })

  it('answers the manager that raised the request, not the attached one', async () => {
    const attached = fakeManager()
    await attachPermissionsManager(attached, { identityKey: ALICE, chain: 'main' })
    const raisedBy = { ...fakeManager(), hasActiveRequest: () => true }
    blockAppNow('evil.example')
    expect(await gateRequest('basket', basketReq('b1'), raisedBy)).toBe(false)
    await flush()
    expect(raisedBy.mocks.denyPermission).toHaveBeenCalledWith('b1')
    expect(attached.mocks.denyPermission).not.toHaveBeenCalled()
  })

  it('neither answers nor queues a request withdrawn while the block list loaded', async () => {
    const pm = fakeManager()
    await attachPermissionsManager(pm, { identityKey: ALICE, chain: 'main' })
    const raisedBy = { ...fakeManager(), hasActiveRequest: () => false }
    blockAppNow('evil.example')
    expect(await gateRequest('basket', basketReq('b1'), raisedBy)).toBe(false)
    expect(await gateRequest('basket', basketReq('b2', 'good.example'), raisedBy)).toBe(false)
    await flush()
    expect(raisedBy.mocks.denyPermission).not.toHaveBeenCalled()
    expect(pm.mocks.denyPermission).not.toHaveBeenCalled()
    expect(listRequestsNow()).toEqual([])
  })

  it('logs each answer once, as the person gave it', async () => {
    const pm = fakeManager()
    await attachPermissionsManager(pm, { identityKey: ALICE, chain: 'main' })
    const wrapped = pm as any
    await gateRequest('protocol', protocolReq('p1', 'a.example'))
    await gateRequest('protocol', protocolReq('p2', 'b.example'))
    await gateRequest('basket', basketReq('b1', 'c.example'))
    await gateRequest('spending', { requestID: 's1', originator: 'd.example', spending: { satoshis: 500 } })
    await gateRequest('spending', { requestID: 's2', originator: 'e.example', spending: { satoshis: 20 } })
    await wrapped.grantPermission({ requestID: 'p1', ephemeral: true })
    await wrapped.grantPermission({ requestID: 'p2', expiry: Math.floor(NOW / 1000) + GRANT_30_DAYS_SECONDS })
    await wrapped.grantPermission({ requestID: 'p2' }) // a second answer is not logged twice
    await wrapped.denyPermission('b1')
    await wrapped.grantPermission({ requestID: 's1', ephemeral: false, amount: 500 })
    logAs('s2', 'autopaid')
    await wrapped.grantPermission({ requestID: 's2', ephemeral: true, amount: 20 })
    const byOrigin = Object.fromEntries(listRequestsNow().map(e => [e.origin, [e.kind, e.outcome, e.duration, e.sats]]))
    expect(byOrigin).toEqual({
      'a.example': ['protocol', 'approved', undefined, undefined],
      'b.example': ['protocol', 'remembered', 'days30', undefined],
      'c.example': ['basket', 'denied', undefined, undefined],
      'd.example': ['spend', 'remembered', 'always', 500],
      'e.example': ['spend', 'autopaid', undefined, 20]
    })
  })

  it('"Don\'t allow and block" blocks the app and denies everything it has waiting', async () => {
    const pm = fakeManager()
    await attachPermissionsManager(pm, { identityKey: ALICE, chain: 'main' })
    const queue = [basketReq('b1'), basketReq('b2', 'good.example'), protocolReq('p1', 'https://evil.example:8080')]
    await Promise.all(queue.map(r => gateRequest('basket', r)))
    setDenyAllHandler(matches => {
      const gone = queue.filter(r => matches(r.originator))
      for (const r of gone) queue.splice(queue.indexOf(r), 1)
      return gone.map(r => r.requestID)
    })
    expect(await blockAndDenyAll('evil.example', ['admin.example'])).toBe(true)
    expect(pm.mocks.denyPermission.mock.calls.map(c => c[0]).sort()).toEqual(['b1', 'p1'])
    expect(queue.map(r => r.requestID)).toEqual(['b2'])
    expect(isBlockedNow('evil.example')).toBe(true)
    expect(listRequestsNow().map(e => e.outcome)).toEqual(['blocked', 'blocked'])
    // The wallet itself is never blocked.
    expect(await blockAndDenyAll('admin.example', ['admin.example'])).toBe(false)
    unblockAppNow('evil.example')
    expect(isBlockedNow('evil.example')).toBe(false)
  })
})

describe('with the real WalletPermissionsManager', () => {
  it("a blocked app's call is rejected as denied, not left waiting", async () => {
    const wallet: any = {
      listOutputs: jest.fn(async () => ({ totalOutputs: 0, outputs: [] })),
      listActions: jest.fn(async () => ({ totalActions: 0, actions: [] }))
    }
    const pm = new WalletPermissionsManager(wallet, 'admin.example.com', {
      seekBasketInsertionPermissions: true,
      seekGroupedPermission: false
    } as any)
    const queued: string[] = []
    pm.bindCallback('onBasketAccessRequested', async (r: any) => {
      if (await gateRequest('basket', r)) queued.push(r.requestID)
    })
    await attachPermissionsManager(pm as any, { identityKey: ALICE, chain: 'main' })
    blockAppNow('evil.example')
    const result = await Promise.race([
      (pm as any)
        .ensureBasketAccess({ originator: 'evil.example', basket: 'todo', reason: 'x', usageType: 'insertion' })
        .then(
          () => 'granted',
          (e: any) => e?.code ?? String(e)
        ),
      new Promise(resolve => setTimeout(() => resolve('hung'), 2000))
    ])
    expect(result).toBe('ERR_PERMISSION_DENIED')
    expect(queued).toEqual([])
  })
})
