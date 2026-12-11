import { gatePermissionRequest } from '@bsv/expo-wallet-toolbox/core/permissions/requestGate'
import { createSessionGrants } from '@bsv/expo-wallet-toolbox/core/permissions/sessionGrants'
import {
  clearSessionTrust,
  setTrustPayLimit,
  trustSite,
  trustedSite,
  untrustSite
} from '@bsv/expo-wallet-toolbox/core/permissions/trustedSites'

function memoryStorage() {
  const m = new Map<string, string>()
  return {
    getItem: (k: string) => m.get(k) ?? null,
    setItem: (k: string, v: string) => void m.set(k, v),
    removeItem: (k: string) => void m.delete(k)
  }
}

const ID = '02aa'
const DAY = 24 * 60 * 60 * 1000

describe('trustedSites', () => {
  afterEach(() => clearSessionTrust())

  it('trusts a site by host, with its payment limit', () => {
    const s = memoryStorage()
    trustSite(s, ID, 'https://shop.example', 'always', 218_000, 1_000)
    const t = trustedSite(s, ID, 'shop.example', 2_000)
    expect(t).toMatchObject({ origin: 'shop.example', expiresAt: null, payLimit: 218_000 })
    expect(trustedSite(s, ID, 'other.example')).toBeUndefined()
    expect(trustedSite(s, '02bb', 'shop.example')).toBeUndefined()
  })

  it('a 30-day trust ends after 30 days', () => {
    const s = memoryStorage()
    trustSite(s, ID, 'shop.example', '30d', 0, 0)
    expect(trustedSite(s, ID, 'shop.example', 29 * DAY)).toBeDefined()
    expect(trustedSite(s, ID, 'shop.example', 31 * DAY)).toBeUndefined()
  })

  it('a session trust is not stored and ends with the session', () => {
    const s = memoryStorage()
    trustSite(s, ID, 'shop.example', 'session', 0)
    expect(trustedSite(s, ID, 'shop.example')).toBeDefined()
    expect(trustedSite(memoryStorage(), ID, 'shop.example')).toBeDefined() // in memory, not in storage
    clearSessionTrust()
    expect(trustedSite(s, ID, 'shop.example')).toBeUndefined()
  })

  it('changes the payment limit and turns off', () => {
    const s = memoryStorage()
    trustSite(s, ID, 'shop.example', 'always', 218)
    setTrustPayLimit(s, ID, 'shop.example', 1_000_000)
    expect(trustedSite(s, ID, 'shop.example')?.payLimit).toBe(1_000_000)
    untrustSite(s, ID, 'shop.example')
    expect(trustedSite(s, ID, 'shop.example')).toBeUndefined()
  })
})

describe('the request gate for a trusted site', () => {
  const deps = (trusted: boolean, blocked = false) => ({
    isBlocked: () => blocked,
    isTrusted: () => trusted,
    scope: () => ID,
    sessions: createSessionGrants()
  })
  const req = { requestID: 'r1', originator: 'shop.example' } as any

  it('approves keys, baskets, certificates and a grouped connect', () => {
    for (const kind of ['protocol', 'basket', 'certificate', 'group'] as const) {
      expect(gatePermissionRequest(kind, req, deps(true))).toBe('grant-trusted')
    }
  })

  it('leaves payments to the auto-pay limit, and counterparty grants to a prompt', () => {
    expect(gatePermissionRequest('spending', req, deps(true))).toBe('ask')
    expect(gatePermissionRequest('counterparty', req, deps(true))).toBe('ask')
  })

  it('a blocked site is denied even if trusted; an untrusted site asks', () => {
    expect(gatePermissionRequest('protocol', req, deps(true, true))).toBe('deny')
    expect(gatePermissionRequest('protocol', req, deps(false))).toBe('ask')
  })
})
