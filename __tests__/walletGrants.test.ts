import {
  describeGrant,
  formatExpiry,
  groupGrants,
  readWalletGrants,
  revokeGrant,
  revokeGrants,
  summariseSites,
  type GrantManager,
  type GrantToken
} from '@/utils/walletGrants'

/** Echoes the key and its options, so labels can be checked without a catalogue. */
const t = (key: string, options?: Record<string, unknown>) => (options ? `${key} ${JSON.stringify(options)}` : key)

let n = 0
function token(fields: Partial<GrantToken> & { originator: string }): GrantToken {
  n += 1
  return { txid: `tx${n}`, outputIndex: 0, expiry: 0, ...fields }
}

function fakeManager(lists: {
  protocol?: GrantToken[]
  basket?: GrantToken[]
  certificate?: GrantToken[]
  spending?: GrantToken[]
  spent?: number
}): GrantManager & { revoked: GrantToken[] } {
  const revoked: GrantToken[] = []
  return {
    revoked,
    listProtocolPermissions: async () => lists.protocol ?? [],
    listBasketAccess: async () => lists.basket ?? [],
    listCertificateAccess: async () => lists.certificate ?? [],
    listSpendingAuthorizations: async () => lists.spending ?? [],
    querySpentSince: async () => lists.spent ?? 0,
    revokePermission: async tok => {
      revoked.push(tok)
    },
    revokePermissions: async toks => {
      revoked.push(...toks)
      return toks.slice(0, Math.max(0, toks.length - (lists.spent === -1 ? 1 : 0)))
    }
  }
}

describe('groupGrants', () => {
  it('groups by host, folding www. and ports, with sites sorted and spending first', () => {
    const sites = groupGrants([
      { kind: 'protocol', token: token({ originator: 'shop.example', protocol: 'orders', securityLevel: 1, expiry: 100 }) },
      { kind: 'basket', token: token({ originator: 'www.shop.example', basketName: 'receipts', expiry: 200 }) },
      { kind: 'spending', token: token({ originator: 'shop.example:443', authorizedAmount: 5000 }) },
      { kind: 'protocol', token: token({ originator: 'apps.example', protocol: 'todo', securityLevel: 2 }) }
    ])
    expect(sites.map(s => s.host)).toEqual(['apps.example', 'shop.example'])
    const shop = sites[1]
    expect(shop.grants.map(g => g.kind)).toEqual(['spending', 'protocol', 'basket'])
    expect(shop.spendingLimit).toBe(5000)
    expect(sites[0].spendingLimit).toBeUndefined()
  })

  it('keeps a token seen twice once, and drops tokens with no originator', () => {
    const dup = token({ originator: 'a.example', protocol: 'x', securityLevel: 1 })
    const sites = groupGrants([
      { kind: 'protocol', token: dup },
      { kind: 'protocol', token: dup },
      { kind: 'basket', token: token({ originator: '', basketName: 'b' }) }
    ])
    expect(sites).toHaveLength(1)
    expect(sites[0].grants).toHaveLength(1)
    expect(sites[0].grants[0].id).toBe(`${dup.txid}.0`)
  })

  it('treats spending grants as never expiring and keeps the largest limit', () => {
    const sites = groupGrants([
      { kind: 'spending', token: token({ originator: 'p.example', authorizedAmount: 100, expiry: 999 }) },
      { kind: 'spending', token: token({ originator: 'p.example', authorizedAmount: 300 }) }
    ])
    expect(sites[0].grants.every(g => g.expiry === 0)).toBe(true)
    expect(sites[0].spendingLimit).toBe(300)
    expect(summariseSites(sites)).toEqual({ sites: 1, spending: 1 })
  })
})

describe('readWalletGrants', () => {
  it('reads all four lists, filters to one host and reads spending so far', async () => {
    const pm = fakeManager({
      protocol: [token({ originator: 'a.example', protocol: 'p', securityLevel: 1 })],
      basket: [token({ originator: 'b.example', basketName: 'tokens' })],
      certificate: [token({ originator: 'a.example', certType: 'abc', certFields: ['name'] })],
      spending: [token({ originator: 'a.example', authorizedAmount: 1000 })],
      spent: 250
    })
    const all = await readWalletGrants(pm)
    expect(all.map(s => s.host)).toEqual(['a.example', 'b.example'])
    expect(all[0].grants.find(g => g.kind === 'spending')?.spent).toBeUndefined()

    const one = await readWalletGrants(pm, { host: 'https://www.a.example/page', withSpent: true })
    expect(one).toHaveLength(1)
    expect(one[0].grants).toHaveLength(3)
    expect(one[0].grants[0]).toMatchObject({ kind: 'spending', spent: 250 })
  })

  it('fails as a whole when a list fails', async () => {
    const pm = fakeManager({})
    pm.listBasketAccess = async () => {
      throw new Error('offline')
    }
    await expect(readWalletGrants(pm)).rejects.toThrow('offline')
  })
})

describe('describeGrant', () => {
  const site = (kind: 'protocol' | 'basket' | 'certificate' | 'spending', fields: Partial<GrantToken>, spent?: number) => ({
    kind,
    id: 'x.0',
    expiry: 0,
    spent,
    token: token({ originator: 'a.example', ...fields })
  })

  it('names BRC-29 as payments and states level and counterparty', () => {
    expect(describeGrant(site('protocol', { protocol: '3241645161d8', securityLevel: 2, counterparty: 'anyone' }), t)).toEqual({
      title: 'wa_protocol_payments',
      details: ['wa_kind_protocol', 'wa_security_level {"level":2}', 'wa_with_anyone']
    })
    const party = '02' + 'ab'.repeat(32)
    const label = describeGrant(site('protocol', { protocol: 'chat', securityLevel: 2, counterparty: party, privileged: true }), t)
    expect(label.title).toBe('chat')
    expect(label.details).toEqual([
      'wa_kind_protocol',
      'wa_security_level {"level":2}',
      'wa_with_party {"key":"02ababab…abab"}',
      'wa_privileged'
    ])
    // level 1 is the same for every counterparty, so none is named
    expect(describeGrant(site('protocol', { protocol: 'todo', securityLevel: 1 }), t).details).toEqual([
      'wa_kind_protocol',
      'wa_security_level {"level":1}'
    ])
  })

  it('labels baskets, certificates and spending', () => {
    expect(describeGrant(site('basket', { basketName: 'receipts' }), t)).toEqual({
      title: 'receipts',
      details: ['wa_kind_basket']
    })
    expect(describeGrant(site('certificate', { certType: 'Y2VydGlmaWNhdGUtdHlwZQ==', certFields: ['name', 'email'] }), t)).toEqual({
      title: 'wa_cert_title {"type":"Y2VydGlm…ZQ=="}',
      details: ['wa_kind_certificate', 'wa_cert_fields {"fields":"name, email"}']
    })
    expect(describeGrant(site('spending', { authorizedAmount: 10000 }, 2500), t, 'en-US')).toEqual({
      title: 'wa_kind_spending',
      details: ['wa_spending_limit {"amount":"10,000"}', 'wa_spent_this_month {"amount":"2,500"}']
    })
    expect(describeGrant(site('spending', { authorizedAmount: 10000 }), t, 'en-US').details).toHaveLength(1)
  })
})

describe('formatExpiry', () => {
  const now = Date.UTC(2026, 11, 7) / 1000
  it('says never, expires or expired', () => {
    expect(formatExpiry(0, t, 'en-GB', now)).toBe('wa_never_expires')
    expect(formatExpiry(Date.UTC(2027, 0, 7, 12) / 1000, t, 'en-GB', now)).toBe('wa_expires_on {"date":"7 Jan 2027"}')
    expect(formatExpiry(Date.UTC(2026, 0, 7, 12) / 1000, t, 'en-GB', now)).toBe('wa_expired_on {"date":"7 Jan 2026"}')
  })
})

describe('revoking', () => {
  it('revokes one grant, and several best effort, clearing the manager’s remembered checks', async () => {
    const pm = fakeManager({}) as ReturnType<typeof fakeManager> & {
      permissionCache: Map<string, unknown>
      recentGrants: Map<string, unknown>
    }
    pm.permissionCache = new Map([['k', 1]])
    pm.recentGrants = new Map([['k', 1]])
    const sites = groupGrants([
      { kind: 'protocol', token: token({ originator: 'a.example', protocol: 'p', securityLevel: 1 }) },
      { kind: 'basket', token: token({ originator: 'a.example', basketName: 'b' }) }
    ])
    await revokeGrant(pm, sites[0].grants[0])
    expect(pm.revoked).toHaveLength(1)
    expect(pm.permissionCache.size).toBe(0)
    expect(pm.recentGrants.size).toBe(0)

    expect(await revokeGrants(pm, sites[0].grants)).toBe(2)
    expect(await revokeGrants(pm, [])).toBe(0)
  })

  it('reports a partial revoke', async () => {
    const pm = fakeManager({ spent: -1 })
    const sites = groupGrants([
      { kind: 'protocol', token: token({ originator: 'a.example', protocol: 'p', securityLevel: 1 }) },
      { kind: 'basket', token: token({ originator: 'a.example', basketName: 'b' }) }
    ])
    expect(await revokeGrants(pm, sites[0].grants)).toBe(1)
  })
})
