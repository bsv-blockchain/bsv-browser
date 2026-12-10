/**
 * All app permissions (utils/appPermissions.ts, after desktop's permissionsModel.ts): filters,
 * search, expiry, Renew, revoking in chunks, and the check-up's app review.
 */
import {
  REVOKE_CHUNK,
  canRenew,
  countByFilter,
  expiryState,
  filterSites,
  isDenied,
  lastUsedIndex,
  planRevoke,
  renewGrant,
  reviewApps,
  revokePlan,
  summarize
} from '@/utils/appPermissions'
import { groupGrants, siteKey, type GrantKind, type GrantToken } from '@/utils/walletGrants'
import { securityOverview } from '@/utils/securityCheckup'

const NOW = Date.UTC(2026, 11, 8, 12)
const DAY = 86_400_000
const sec = (ms: number) => Math.floor(ms / 1000)

let n = 0
const token = (originator: string, extra: Partial<GrantToken> = {}): GrantToken => ({
  txid: `tx${n++}`,
  outputIndex: 0,
  originator,
  expiry: 0,
  ...extra
})
const sites = (...tokens: [GrantKind, GrantToken][]) => groupGrants(tokens.map(([kind, t]) => ({ kind, token: t })))

describe('expiry', () => {
  it('reads never, expired, soon (14 days) and later', () => {
    expect(expiryState(0, NOW)).toEqual({ state: 'never' })
    expect(expiryState(sec(NOW - DAY), NOW).state).toBe('expired')
    expect(expiryState(sec(NOW + 3 * DAY), NOW).state).toBe('soon')
    expect(expiryState(sec(NOW + 40 * DAY), NOW).state).toBe('later')
  })
  it('renews only an expired grant that is not a spending limit', () => {
    expect(canRenew({ kind: 'protocol', expiry: sec(NOW - DAY) }, NOW)).toBe(true)
    expect(canRenew({ kind: 'protocol', expiry: sec(NOW + DAY) }, NOW)).toBe(false)
    expect(canRenew({ kind: 'protocol', expiry: 0 }, NOW)).toBe(false)
    expect(canRenew({ kind: 'spending', expiry: sec(NOW - DAY) }, NOW)).toBe(false)
  })
})

describe('filters and search', () => {
  const list = sites(
    ['spending', token('shop.example', { authorizedAmount: 1000 })],
    ['certificate', token('id.example', { certType: 'abc', certFields: ['email'] })],
    ['protocol', token('notes.example', { protocol: 'todo list', expiry: sec(NOW - DAY) })],
    ['basket', token('notes.example', { basketName: 'todo' })]
  )
  it('counts each filter', () => {
    expect(countByFilter(list, NOW)).toEqual({ all: 4, spending: 1, identity: 1, data: 2, expiring: 1 })
    expect(summarize(list, NOW)).toEqual({ permissions: 4, apps: 3, expiringSoon: 1 })
  })
  it('keeps only matching grants and drops sites left empty', () => {
    expect(filterSites(list, 'data', '', NOW).map(s => [s.host, s.grants.length])).toEqual([['notes.example', 2]])
    expect(filterSites(list, 'all', 'email', NOW).map(s => s.host)).toEqual(['id.example'])
    expect(filterSites(list, 'all', 'notes todo', NOW)[0].grants).toHaveLength(2)
    expect(filterSites(list, 'expiring', '', NOW)[0].grants.map(g => g.kind)).toEqual(['protocol'])
    expect(filterSites(list, 'all', 'nothing-like-this', NOW)).toEqual([])
  })
})

describe('renew', () => {
  it("asks through the toolbox's own ensure* prompt", async () => {
    const pm = {
      ensureProtocolPermission: jest.fn(async () => true),
      ensureBasketAccess: jest.fn(async () => true),
      ensureCertificateAccess: jest.fn(async () => true)
    }
    const [site] = sites(['protocol', token('a.example', { protocol: 'todo', securityLevel: 2, counterparty: '02ab', expiry: 1 })])
    await renewGrant(pm, site.grants[0], 'Renew access you allowed before')
    expect(pm.ensureProtocolPermission).toHaveBeenCalledWith(
      expect.objectContaining({ originator: 'a.example', protocolID: [2, 'todo'], counterparty: '02ab', seekPermission: true })
    )
    expect(isDenied(Object.assign(new Error('Permission denied.'), { code: 'ERR_PERMISSION_DENIED' }))).toBe(true)
    expect(isDenied(new Error('offline'))).toBe(false)
  })
})

describe('revoking', () => {
  it(`batches per site, at most ${REVOKE_CHUNK} a call`, () => {
    const many = sites(...Array.from({ length: 20 }, () => ['protocol', token('a.example')] as [GrantKind, GrantToken]))
    const plan = planRevoke(many[0].grants.map(grant => ({ host: 'a.example', grant })))
    expect(plan.total).toBe(20)
    expect(plan.batches.map(b => b.grants.length)).toEqual([15, 5])
  })
  it('keeps what failed listed, never throws', async () => {
    const list = sites(['protocol', token('a.example')], ['protocol', token('b.example')])
    const chosen = list.flatMap(s => s.grants.map(grant => ({ host: s.host, grant })))
    const pm = {
      revokePermission: jest.fn(),
      revokePermissions: jest.fn(async (tokens: GrantToken[]) => {
        if (tokens[0].originator === 'b.example') throw new Error('broadcast failed')
        return tokens
      })
    }
    const progress: number[] = []
    const result = await revokePlan(pm, planRevoke(chosen), done => progress.push(done))
    expect([...result.revoked]).toEqual([list[0].grants[0].id])
    expect(result.failed.map(g => g.token.originator)).toEqual(['b.example'])
    expect(progress).toEqual([1, 2])
  })
})

describe("the check-up's app review", () => {
  it('counts spending sites unused for 3 months and sites that can see who you are', () => {
    const list = sites(
      ['spending', token('old.example', { authorizedAmount: 10 })],
      ['spending', token('fresh.example', { authorizedAmount: 10 })],
      ['spending', token('www.visited.example', { authorizedAmount: 10 })],
      ['certificate', token('id.example', { certType: 'x' })]
    )
    const index = lastUsedIndex(
      [
        { origin: 'fresh.example', at: NOW - DAY },
        { origin: 'old.example', at: NOW - 100 * DAY }
      ],
      [{ url: 'https://visited.example/page', timestamp: NOW - 2 * DAY }],
      siteKey
    )
    expect(reviewApps(list, host => index.get(host), NOW)).toEqual({ staleSpending: 1, identity: 1 })
  })
  it('scores unused spending limits; apps that can see who you are are information only', () => {
    expect(
      securityOverview([
        { id: 'backup', status: 'ok' },
        { id: 'stale-spending', status: 'review' },
        { id: 'identity-apps', status: 'info' }
      ])
    ).toEqual({ done: 1, total: 2, next: 'stale-spending' })
  })
})
