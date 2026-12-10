import * as fs from 'fs'
import * as path from 'path'
import {
  addressesInName, cachedAppListings, checkAppTrust, clearAppTrustCache, decideAppTrust, findNameMismatch, hostOf,
  listingMatchesSite, primeAppListings, publisherForSite, registrableDomain, sameRegistrableDomain, trustedCertificates,
  type AppTrustLookups,
  directoryListings, hasAppListingsSource, setAppListingsSource,
} from '@bsv/expo-wallet-toolbox/core/apps/verifiedApps'

const read = (file: string) => fs.readFileSync(path.join(__dirname, '../..', file), 'utf-8')

const PUBLISHER = '02' + 'aa'.repeat(32)
const OTHER = '03' + 'bb'.repeat(32)
const CERTIFIER = '02' + 'cc'.repeat(32)
const STRANGER = '02' + 'dd'.repeat(32)
// identiCert (xCert) type: name from firstName/lastName
const cert = (over: Record<string, unknown> = {}) => ({
  type: 'z40BOInXkI8m7f/wBrv4MJ09bZfzZbTj2fJqCtONqCY=', serialNumber: 's1', subject: PUBLISHER, certifier: CERTIFIER,
  revocationOutpoint: 'x.0', signature: 'abcd', fields: {}, decryptedFields: { firstName: 'Acme', lastName: 'Ltd' },
  publiclyRevealedKeyring: {}, certifierInfo: { name: 'Certifier', iconUrl: '', description: '', trust: 5 }, ...over,
}) as any

describe('registrable domains', () => {
  it('reads the host from an originator', () => {
    expect(hostOf('https://App.Example.com:8443/path?q=1')).toBe('app.example.com')
    expect(hostOf('babbage_app_example.com')).toBe('example.com')
    expect(hostOf('example.com.')).toBe('example.com')
    expect(hostOf('localhost:3000')).toBe('localhost')
  })

  it('keeps one label beyond the public suffix, including country second levels and shared hosts', () => {
    expect(registrableDomain('app.example.com')).toBe('example.com')
    expect(registrableDomain('example.com')).toBe('example.com')
    expect(registrableDomain('shop.example.co.uk')).toBe('example.co.uk')
    expect(registrableDomain('alice.github.io')).toBe('alice.github.io')
    expect(registrableDomain('x.mallory.vercel.app')).toBe('mallory.vercel.app')
    expect(registrableDomain('127.0.0.1')).toBe('127.0.0.1')
    expect(registrableDomain('localhost')).toBe('localhost')
  })

  it('tells sites on a shared host apart', () => {
    expect(sameRegistrableDomain('login.paypal.com', 'www.paypal.com')).toBe(true)
    expect(sameRegistrableDomain('alice.github.io', 'mallory.github.io')).toBe(false)
    expect(sameRegistrableDomain('paypal.com.evil.io', 'paypal.com')).toBe(false)
  })
})

describe('name mismatch', () => {
  it('flags a name that mentions another site', () => {
    expect(findNameMismatch('paypal-login.io', 'PayPal.com Wallet')).toEqual({ claimed: 'paypal.com', domain: 'paypal-login.io' })
    expect(findNameMismatch('https://paypal.com.evil.io', 'paypal.com')).toEqual({ claimed: 'paypal.com', domain: 'paypal.com.evil.io' })
    expect(findNameMismatch('alice.github.io', 'Wallet on bob.github.io')).toEqual({ claimed: 'bob.github.io', domain: 'alice.github.io' })
  })

  it("doesn't flag the app's own site, a subdomain of it, or plain names", () => {
    expect(findNameMismatch('paypal.com', 'PayPal.com')).toBeNull()
    expect(findNameMismatch('app.paypal.com', 'paypal.com')).toBeNull()
    expect(findNameMismatch('www.example.co.uk', 'Example.co.uk shop')).toBeNull()
    expect(findNameMismatch('evil.io', 'PayPal')).toBeNull()
    expect(findNameMismatch('evil.io', 'Wallet v2.0')).toBeNull()
    expect(findNameMismatch('evil.io', 'Hello.World')).toBeNull()
    expect(findNameMismatch('evil.io', undefined)).toBeNull()
  })

  it('leaves apps on this computer alone', () => {
    expect(findNameMismatch('localhost:3000', 'paypal.com')).toBeNull()
    expect(findNameMismatch('127.0.0.1:8080', 'paypal.com')).toBeNull()
  })

  it('finds only real-looking web addresses', () => {
    expect(addressesInName('Send to bob@Example.COM via pay.app')).toEqual(['example.com', 'pay.app'])
    expect(addressesInName('Version 1.2.3')).toEqual([])
  })
})

describe('verified', () => {
  const listing = { domain: 'acme.com', url: 'https://app.acme.com', publisher: PUBLISHER }

  it('matches the site to its listing by host (www aside), not by registrable domain', () => {
    expect(listingMatchesSite('https://www.acme.com', listing)).toBe(true)
    expect(listingMatchesSite('app.acme.com', listing)).toBe(true)
    expect(listingMatchesSite('other.acme.com', listing)).toBe(false)
    expect(listingMatchesSite('acme.com.evil.io', listing)).toBe(false)
  })

  it('needs exactly one publisher for the site', () => {
    expect(publisherForSite('acme.com', [listing])).toBe(PUBLISHER)
    expect(publisherForSite('acme.com', [listing, { domain: 'acme.com', publisher: OTHER }])).toBeUndefined()
    expect(publisherForSite('acme.com', [{ domain: 'acme.com' }])).toBeUndefined()
    expect(publisherForSite('acme.com', [{ domain: 'else.com', publisher: OTHER }])).toBeUndefined()
  })

  it('counts certificates from a trusted certifier only, never a saved contact standing in', () => {
    expect(trustedCertificates([cert()], PUBLISHER, [CERTIFIER])).toHaveLength(1)
    expect(trustedCertificates([cert({ certifier: STRANGER })], PUBLISHER, [CERTIFIER])).toHaveLength(0)
    expect(trustedCertificates([cert({ signature: '', certifier: PUBLISHER })], PUBLISHER, [CERTIFIER, PUBLISHER])).toHaveLength(0)
    expect(trustedCertificates([cert({ subject: OTHER })], PUBLISHER, [CERTIFIER])).toHaveLength(0)
  })

  it('is verified with a certified publisher and a matching site, and names the publisher', () => {
    expect(decideAppTrust({ originator: 'acme.com', listings: [listing], publisher: PUBLISHER, certificates: [cert()], trustedCertifiers: [CERTIFIER] }))
      .toEqual({ verified: true, publisherName: 'Acme Ltd' })
  })

  it('is not verified when any part is missing', () => {
    const base = { originator: 'acme.com', listings: [listing], publisher: PUBLISHER, certificates: [cert()], trustedCertifiers: [CERTIFIER] }
    expect(decideAppTrust({ ...base, originator: 'acme-login.com' }).verified).toBe(false)
    expect(decideAppTrust({ ...base, certificates: [] }).verified).toBe(false)
    expect(decideAppTrust({ ...base, trustedCertifiers: [STRANGER] }).verified).toBe(false)
    expect(decideAppTrust({ ...base, publisher: OTHER }).verified).toBe(false)
  })
})

describe('checkAppTrust', () => {
  beforeEach(() => clearAppTrustCache())
  const lookups = (over: Partial<AppTrustLookups> = {}): AppTrustLookups => ({
    scope: 'w1:main', trustedCertifiers: [CERTIFIER],
    findListings: jest.fn(async () => [{ domain: 'acme.com', publisher: PUBLISHER }]),
    discover: jest.fn(async () => [cert()]),
    ...over,
  })

  it('looks once per session', async () => {
    const deps = lookups()
    expect((await checkAppTrust(deps, 'https://acme.com')).verified).toBe(true)
    expect((await checkAppTrust(deps, 'acme.com')).verified).toBe(true)
    expect(deps.findListings).toHaveBeenCalledTimes(1)
    expect(deps.discover).toHaveBeenCalledTimes(1)
  })

  it('uses a listing it is given, and skips one known not to exist', async () => {
    const deps = lookups()
    expect((await checkAppTrust(deps, 'acme.com', { domain: 'acme.com', publisher: PUBLISHER })).verified).toBe(true)
    expect(deps.findListings).not.toHaveBeenCalled()
    expect(await checkAppTrust(deps, 'unlisted.com', null)).toEqual({ verified: false })
    expect(deps.discover).toHaveBeenCalledTimes(1)
  })

  it('gives up after the cap without blocking, and keeps the late answer for next time', async () => {
    let finish: (certs: any[]) => void = () => {}
    const deps = lookups({ discover: jest.fn(() => new Promise<any[]>(resolve => { finish = resolve })) })
    expect(await checkAppTrust(deps, 'acme.com', undefined, 20)).toEqual({ verified: false })
    finish([cert()])
    await new Promise(resolve => setTimeout(resolve, 0))
    expect((await checkAppTrust(deps, 'acme.com', undefined, 20)).verified).toBe(true)
    expect(deps.discover).toHaveBeenCalledTimes(1)
  })

  it("doesn't cache a failure", async () => {
    const discover = jest.fn().mockRejectedValueOnce(new Error('offline')).mockResolvedValueOnce([cert()])
    const deps = lookups({ discover })
    expect((await checkAppTrust(deps, 'acme.com')).verified).toBe(false)
    expect((await checkAppTrust(deps, 'acme.com')).verified).toBe(true)
  })

  it('never checks apps on this computer', async () => {
    const deps = lookups()
    expect((await checkAppTrust(deps, 'localhost:3000')).verified).toBe(false)
    expect(deps.findListings).not.toHaveBeenCalled()
  })

  it('shares a primed directory instead of loading it again', async () => {
    primeAppListings('testnet-prime', [{ domain: 'acme.com', publisher: PUBLISHER }])
    const load = jest.fn(async () => [])
    expect(await cachedAppListings('testnet-prime', load)).toHaveLength(1)
    expect(load).not.toHaveBeenCalled()
  })
})

describe('wiring', () => {
  it('shows the Verified chip and the name warning on prompts, and the chip on wallet access', () => {
    const sheet = read('node_modules/@bsv/expo-wallet-toolbox/ui/components/ui/PermissionSheet.tsx')
    expect(sheet).toMatch(/useAppTrust\(active\?\.originator \?\? '', siteInfo\.appName\)/)
    expect(sheet).toMatch(/<VerifiedBadge /)
    expect(sheet).toMatch(/trustx_name_mismatch/)
    const access = read('components/browser/WalletAccess.tsx')
    expect(access.match(/<AppTrustBadge originator=/g)?.length).toBeGreaterThanOrEqual(2)
  })

  it('verifies nothing until a directory source is registered', async () => {
    expect(hasAppListingsSource()).toBe(false)
    expect(await directoryListings('mainnet')).toEqual([])
    setAppListingsSource(async () => [{ domain: 'acme.com', publisher: PUBLISHER }])
    expect(hasAppListingsSource()).toBe(true)
    expect(await directoryListings('mainnet')).toEqual([{ domain: 'acme.com', publisher: PUBLISHER }])
    setAppListingsSource(null)
  })
})
