import {
  FIRST_SPEND_WARN_SATS, MAX_SITES, approvalNotes, getSiteHistory, historyKey, normalizeOrigin,
  readRecentDomains, recordApproval, recordAsk, siteContextNote, spendRiskNote, type HistoryStorage, type SiteHistory
} from '@bsv/expo-wallet-toolbox/core/permissions/approvalHistory'

const memory = (seed: Record<string, string> = {}): HistoryStorage & { data: Record<string, string> } => {
  const data = { ...seed }
  return { data, getItem: k => (k in data ? data[k] : null), setItem: (k, v) => { data[k] = v } }
}

const history = (over: Partial<SiteHistory> = {}): SiteHistory => ({
  asks: 0, approvals: 0, spendApprovals: 0, largestSpend: 0, updatedAt: 0, ...over,
})

describe('normalizeOrigin', () => {
  it('treats scheme, case, path and trailing dot as the same site', () => {
    expect(normalizeOrigin('https://Example.com/pay?x=1')).toBe('example.com')
    expect(normalizeOrigin('example.com')).toBe('example.com')
    expect(normalizeOrigin('http://example.com.')).toBe('example.com')
    expect(normalizeOrigin('  EXAMPLE.com/  ')).toBe('example.com')
  })
  it('keeps the port, so two local apps stay apart', () => {
    expect(normalizeOrigin('http://localhost:8080')).toBe('localhost:8080')
    expect(normalizeOrigin('localhost:3000')).not.toBe(normalizeOrigin('localhost:8080'))
  })
  it('is empty for nothing', () => {
    expect(normalizeOrigin(undefined)).toBe('')
    expect(normalizeOrigin('')).toBe('')
  })
})

describe('the stored history', () => {
  it('starts empty for a new site and counts asks and approvals', () => {
    const s = memory()
    expect(getSiteHistory(s, 'p', 'https://a.com')).toMatchObject({ asks: 0, approvals: 0 })
    recordAsk(s, 'p', 'https://a.com', 1)
    recordApproval(s, 'p', 'a.com', {}, 2)
    recordApproval(s, 'p', 'A.com/x', {}, 3)
    expect(getSiteHistory(s, 'p', 'a.com')).toMatchObject({ asks: 1, approvals: 2, spendApprovals: 0, largestSpend: 0, updatedAt: 3 })
  })

  it('keeps the largest approved payment', () => {
    const s = memory()
    recordApproval(s, 'p', 'a.com', { spend: 500 })
    recordApproval(s, 'p', 'a.com', { spend: 2000 })
    recordApproval(s, 'p', 'a.com', { spend: 100 })
    expect(getSiteHistory(s, 'p', 'a.com')).toMatchObject({ approvals: 3, spendApprovals: 3, largestSpend: 2000 })
  })

  it('ignores a non-numeric or negative spend', () => {
    const s = memory()
    recordApproval(s, 'p', 'a.com', { spend: Number.NaN })
    recordApproval(s, 'p', 'a.com', { spend: -5 })
    expect(getSiteHistory(s, 'p', 'a.com')).toMatchObject({ approvals: 2, spendApprovals: 0, largestSpend: 0 })
  })

  it('keeps profiles apart', () => {
    const s = memory()
    recordApproval(s, 'one', 'a.com')
    expect(getSiteHistory(s, 'two', 'a.com').approvals).toBe(0)
    expect(s.data[historyKey('one')]).toBeTruthy()
  })

  it('marks the sites already in recent apps as known before, once', () => {
    const s = memory({ brc100_recent_apps_p: JSON.stringify({ apps: [{ domain: 'old.com', name: 'Old', timestamp: 1 }] }) })
    expect(readRecentDomains(s, 'p')).toEqual(['old.com'])
    expect(getSiteHistory(s, 'p', 'https://old.com').knownBefore).toBe(true)
    // A site added to recent apps later is new to the history, not "known before".
    s.data.brc100_recent_apps_p = JSON.stringify({ apps: [{ domain: 'old.com' }, { domain: 'new.com' }] })
    expect(getSiteHistory(s, 'p', 'new.com').knownBefore).toBeUndefined()
  })

  it('survives corrupt storage and storage that throws', () => {
    const s = memory({ [historyKey('p')]: '{not json' })
    expect(getSiteHistory(s, 'p', 'a.com').approvals).toBe(0)
    recordApproval(s, 'p', 'a.com')
    expect(getSiteHistory(s, 'p', 'a.com').approvals).toBe(1)
    const broken: HistoryStorage = { getItem: () => { throw new Error('blocked') }, setItem: () => { throw new Error('full') } }
    expect(() => recordApproval(broken, 'p', 'a.com')).not.toThrow()
    expect(getSiteHistory(broken, 'p', 'a.com').approvals).toBe(0)
  })

  it('drops the least recently changed sites past the limit', () => {
    const s = memory()
    for (let i = 0; i <= MAX_SITES; i++) recordAsk(s, 'p', `site${i}.com`, i + 1)
    const sites = JSON.parse(s.data[historyKey('p')]).sites
    expect(Object.keys(sites)).toHaveLength(MAX_SITES)
    expect(sites['site0.com']).toBeUndefined()
    expect(sites[`site${MAX_SITES}.com`]).toBeTruthy()
  })
})

describe('the context line', () => {
  it('says first time for a site never seen', () => {
    expect(siteContextNote(history()).key).toBe('approval_first_time')
  })
  it('counts approvals', () => {
    expect(siteContextNote(history({ approvals: 1, asks: 1 })).key).toBe('approval_seen_once')
    expect(siteContextNote(history({ approvals: 4, asks: 5 }))).toEqual({ key: 'approval_seen_count', values: { count: 4 }, tone: 'quiet' })
  })
  it('says the site asked before but was never approved', () => {
    expect(siteContextNote(history({ asks: 2 })).key).toBe('approval_not_approved_yet')
  })
  it('does not call a site from before counting began "first time"', () => {
    expect(siteContextNote(history({ knownBefore: true })).key).toBe('approval_used_before')
  })
  it('is always quiet', () => {
    expect(siteContextNote(history()).tone).toBe('quiet')
  })
})

describe('payment risk notes', () => {
  it('notes a first small payment quietly, unless "first time" already says so', () => {
    expect(spendRiskNote(history({ approvals: 2 }), 500)).toEqual({ key: 'approval_risk_first_spend', tone: 'quiet' })
    expect(approvalNotes(history(), 500).map(n => n.key)).toEqual(['approval_first_time'])
  })
  it('warns on a first payment over 10,000 sats', () => {
    expect(spendRiskNote(history(), FIRST_SPEND_WARN_SATS + 1)).toEqual({ key: 'approval_risk_first_spend_large', tone: 'warning' })
    expect(spendRiskNote(history(), FIRST_SPEND_WARN_SATS)?.tone).not.toBe('warning')
    expect(approvalNotes(history(), 50_000).map(n => n.key)).toEqual(['approval_first_time', 'approval_risk_first_spend_large'])
  })
  it('warns when a payment is more than 5 times the largest approved one', () => {
    const h = history({ approvals: 3, spendApprovals: 3, largestSpend: 1000 })
    expect(spendRiskNote(h, 5000)).toBeNull()
    expect(spendRiskNote(h, 5001)).toEqual({ key: 'approval_risk_much_larger', values: { amount: 1000 }, tone: 'warning' })
  })
  it('does not warn about tiny jumps', () => {
    expect(spendRiskNote(history({ approvals: 1, spendApprovals: 1, largestSpend: 10 }), 600)).toBeNull()
  })
  it('makes no "first payment" claim for a site from before counting began', () => {
    const h = history({ knownBefore: true })
    expect(spendRiskNote(h, 500)).toBeNull()
    expect(spendRiskNote(h, 20_000)).toEqual({ key: 'approval_risk_large', tone: 'warning' })
  })
  it('adds no risk note when it is not a payment', () => {
    expect(approvalNotes(history({ approvals: 2 }))).toHaveLength(1)
  })
})
