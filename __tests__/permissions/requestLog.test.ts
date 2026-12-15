/**
 * Request log (desktop src/lib/components/permissions/requestLog.ts, ported to the toolbox core/permissions): what apps asked for and how it was
 * answered, kept per wallet and network in localStorage, capped by count and age.
 */
import {
  appendRequestLog, clearRequestLog, countByFilter, draftFromRequest, filterRequestLog, grantOutcome, kindLabelKey,
  listRequestLog, MAX_AGE_MS, MAX_ENTRIES, outcomeGroup, outcomeLabelKey, relativeTime, requestLogKey,
  type LogStorage, type RequestDraft,
} from '@bsv/expo-wallet-toolbox/core/permissions/requestLog'

const memory = (seed: Record<string, string> = {}): LogStorage & { data: Record<string, string> } => {
  const data = { ...seed }
  return {
    data,
    getItem: k => (k in data ? data[k] : null),
    setItem: (k, v) => { data[k] = v },
    removeItem: k => { delete data[k] },
  }
}
const ALICE = { identityKey: '02' + 'aa'.repeat(32), chain: 'main' }
const ALICE_TEST = { ...ALICE, chain: 'test' }
const BOB = { identityKey: '03' + 'bb'.repeat(32), chain: 'main' }
const spend = (origin = 'https://Shop.example/pay', sats = 500): RequestDraft => ({ kind: 'spend', origin, sats, description: 'Buy a hat' })
const HOUR = 3_600_000

describe('request log storage', () => {
  it('keeps one log per wallet and network, under request-log-v1:<identityKey>:<chain>', () => {
    const store = memory()
    appendRequestLog(store, ALICE, spend(), 'approved', { now: 1000 })
    expect(Object.keys(store.data)).toEqual([requestLogKey(ALICE)])
    expect(requestLogKey(ALICE)).toBe(`request-log-v1:${ALICE.identityKey}:main`)
    expect(listRequestLog(store, ALICE, { now: 1000 })).toHaveLength(1)
    expect(listRequestLog(store, ALICE_TEST, { now: 1000 })).toEqual([])
    expect(listRequestLog(store, BOB, { now: 1000 })).toEqual([])
  })

  it('records nothing without a wallet, a network or a site', () => {
    const store = memory()
    expect(appendRequestLog(store, null, spend(), 'approved')).toBeNull()
    expect(appendRequestLog(store, { identityKey: ALICE.identityKey, chain: '' }, spend(), 'approved')).toBeNull()
    expect(appendRequestLog(store, ALICE, spend(''), 'approved')).toBeNull()
    expect(store.data).toEqual({})
  })

  it('keeps what was asked and how it was answered, newest first', () => {
    const store = memory()
    appendRequestLog(store, ALICE, spend(), 'approved', { now: 1000 })
    appendRequestLog(store, ALICE, { kind: 'protocol', origin: 'app.example', detail: 'todo list' }, 'remembered', { duration: 'days30', now: 2000 })
    const [newest, oldest] = listRequestLog(store, ALICE, { now: 3000 })
    expect(newest).toMatchObject({ kind: 'protocol', origin: 'app.example', detail: 'todo list', outcome: 'remembered', duration: 'days30', at: 2000 })
    expect(oldest).toMatchObject({ kind: 'spend', origin: 'shop.example', sats: 500, description: 'Buy a hat', outcome: 'approved', at: 1000 })
    expect(oldest.duration).toBeUndefined()
    expect(newest.id).not.toBe(oldest.id)
  })

  it('drops entries past MAX_ENTRIES and older than MAX_AGE_MS', () => {
    const store = memory()
    for (let i = 0; i < MAX_ENTRIES + 5; i++) appendRequestLog(store, ALICE, spend(), 'approved', { now: 10_000 + i })
    const all = listRequestLog(store, ALICE, { now: 20_000 })
    expect(all).toHaveLength(MAX_ENTRIES)
    expect(all[0].at).toBe(10_000 + MAX_ENTRIES + 4)

    const aged = memory()
    appendRequestLog(aged, ALICE, spend(), 'denied', { now: 0 })
    appendRequestLog(aged, ALICE, spend(), 'approved', { now: MAX_AGE_MS })
    expect(listRequestLog(aged, ALICE, { now: MAX_AGE_MS + 1 }).map(e => e.outcome)).toEqual(['approved'])
    // An old entry also goes when the next one is written.
    appendRequestLog(aged, ALICE, spend(), 'approved', { now: MAX_AGE_MS + 2 })
    expect(JSON.parse(aged.data[requestLogKey(ALICE)]).entries).toHaveLength(2)
  })

  it('lists one app by host (any scheme or port), as blocks and grants match', () => {
    const store = memory()
    appendRequestLog(store, ALICE, spend('https://shop.example:8443'), 'approved', { now: 1 })
    appendRequestLog(store, ALICE, spend('other.example'), 'approved', { now: 2 })
    expect(listRequestLog(store, ALICE, { origin: 'http://SHOP.example', now: 3 })).toHaveLength(1)
    expect(listRequestLog(store, ALICE, { origin: 'nope.example', now: 3 })).toEqual([])
  })

  it('clears everything, or one app only', () => {
    const store = memory()
    appendRequestLog(store, ALICE, spend('a.example'), 'approved', { now: 1 })
    appendRequestLog(store, ALICE, spend('b.example'), 'denied', { now: 2 })
    appendRequestLog(store, BOB, spend('a.example'), 'denied', { now: 2 })
    clearRequestLog(store, ALICE, { origin: 'https://a.example' })
    expect(listRequestLog(store, ALICE, { now: 3 }).map(e => e.origin)).toEqual(['b.example'])
    clearRequestLog(store, ALICE)
    expect(listRequestLog(store, ALICE, { now: 3 })).toEqual([])
    expect(listRequestLog(store, BOB, { now: 3 })).toHaveLength(1)
  })

  it('survives unreadable or tampered storage, and trims long text', () => {
    const corrupt = memory({ [requestLogKey(ALICE)]: '{not json' })
    expect(listRequestLog(corrupt, ALICE)).toEqual([])
    const tampered = memory({
      [requestLogKey(ALICE)]: JSON.stringify({ v: 1, entries: [
        { id: 'x', at: 5, kind: 'spend', origin: 'a.example', outcome: 'approved' },
        { id: 'y', at: 5, kind: 'hack', origin: 'a.example', outcome: 'approved' },
        { id: 'z', at: 5, kind: 'spend', origin: '', outcome: 'approved' },
        { id: 'w', at: 'soon', kind: 'spend', origin: 'a.example', outcome: 'approved' },
      ] }),
    })
    expect(listRequestLog(tampered, ALICE, { now: 6 }).map(e => e.id)).toEqual(['x'])

    const store = memory()
    const entry = appendRequestLog(store, ALICE, { ...spend(), description: 'x'.repeat(500) }, 'approved')
    expect(entry!.description!.length).toBeLessThanOrEqual(200)
    const failing: LogStorage = { getItem: () => null, setItem: () => { throw new Error('full') } }
    expect(() => appendRequestLog(failing, ALICE, spend(), 'approved')).not.toThrow()
  })
})

describe('filters and words', () => {
  it('groups outcomes into approved and denied (cancelled is neither)', () => {
    expect(['approved', 'remembered', 'session', 'auto'].map(o => outcomeGroup(o as any))).toEqual(['approved', 'approved', 'approved', 'approved'])
    expect(outcomeGroup('denied')).toBe('denied')
    expect(outcomeGroup('blocked')).toBe('denied')
    expect(outcomeGroup('cancelled')).toBe('other')
  })

  it('filters and counts', () => {
    const store = memory()
    appendRequestLog(store, ALICE, spend(), 'approved', { now: 1 })
    appendRequestLog(store, ALICE, spend(), 'blocked', { now: 2 })
    appendRequestLog(store, ALICE, spend(), 'cancelled', { now: 3 })
    const entries = listRequestLog(store, ALICE, { now: 4 })
    expect(countByFilter(entries)).toEqual({ all: 3, approved: 1, denied: 1 })
    expect(filterRequestLog(entries, 'denied').map(e => e.outcome)).toEqual(['blocked'])
    expect(filterRequestLog(entries, 'all')).toHaveLength(3)
  })

  it('names each kind and outcome by a reqlog_ key', () => {
    expect(kindLabelKey({ kind: 'spend', sats: 500 })).toBe('reqlog_kind_spend_amount')
    expect(kindLabelKey({ kind: 'spend' })).toBe('reqlog_kind_spend')
    expect(kindLabelKey({ kind: 'basket' })).toBe('reqlog_kind_basket')
    expect(outcomeLabelKey({ outcome: 'remembered', duration: 'days30' })).toBe('reqlog_outcome_remembered_30_days')
    expect(outcomeLabelKey({ outcome: 'remembered' })).toBe('reqlog_outcome_remembered_always')
    expect(outcomeLabelKey({ outcome: 'blocked' })).toBe('reqlog_outcome_blocked')
  })

  it('says when, relative and in the given language', () => {
    const now = 100 * 24 * HOUR
    expect(relativeTime(now - 10_000, now, 'en')).toBe('now')
    expect(relativeTime(now - 2 * HOUR, now, 'en')).toBe('2 hr. ago')
    expect(relativeTime(now - 24 * HOUR, now, 'en')).toBe('yesterday')
    expect(relativeTime(now - 2 * HOUR, now, 'es')).not.toBe('2 hr. ago')
    expect(relativeTime(now - 2 * HOUR, now, 'not a locale!')).toBe('2 hr. ago')
  })
})

describe('from the permissions manager', () => {
  it('keeps the parts of each request kind that say what it was', () => {
    expect(draftFromRequest('spending', { requestID: '1', originator: 'https://Shop.example', reason: 'Buy  a hat', spending: { satoshis: 500 } }))
      .toEqual({ kind: 'spend', origin: 'shop.example', sats: 500, description: 'Buy a hat' })
    expect(draftFromRequest('protocol', { originator: 'a.example', protocolID: [2, 'todo list'], renewal: true }))
      .toEqual({ kind: 'protocol', origin: 'a.example', detail: 'todo list', renewal: true })
    expect(draftFromRequest('basket', { originator: 'a.example', basket: 'todos' })).toMatchObject({ kind: 'basket', detail: 'todos' })
    expect(draftFromRequest('certificate', { originator: 'a.example', certificate: { certType: 'z'.repeat(44) } })!.detail).toMatch(/^z{8}…z{4}$/)
    expect(draftFromRequest('counterparty', { requestID: 'group-peer:a.example:03abc', originator: 'a.example' })).toMatchObject({ kind: 'counterparty', detail: '03abc' })
    expect(draftFromRequest('group', { originator: 'a.example', permissions: { spendingAuthorization: { amount: 1000 } } })).toMatchObject({ kind: 'group', sats: 1000 })
    expect(draftFromRequest('basket', { originator: '' })).toBeNull()
  })

  it('reads each answer: once, until lock, remembered (and for how long), or no', () => {
    expect(grantOutcome('grant', { requestID: '1', ephemeral: true })).toEqual({ outcome: 'approved' })
    expect(grantOutcome('grant', { requestID: '1', ephemeral: true }, { session: true })).toEqual({ outcome: 'session' })
    expect(grantOutcome('grant', { requestID: '1' })).toEqual({ outcome: 'remembered', duration: 'always' })
    expect(grantOutcome('grant', { requestID: '1', expiry: 1_900_000_000 })).toEqual({ outcome: 'remembered', duration: 'days30' })
    expect(grantOutcome('grant', { requestID: '1', ephemeral: false, amount: 1000 })).toEqual({ outcome: 'remembered', duration: 'always' })
    expect(grantOutcome('deny', '1')).toEqual({ outcome: 'denied' })
    expect(grantOutcome('dismissGrouped', '1')).toEqual({ outcome: 'denied' })
    // Grouped and counterparty prompts say no by granting nothing.
    expect(grantOutcome('grantGrouped', { granted: { protocolPermissions: [], basketAccess: [], certificateAccess: [] } })).toEqual({ outcome: 'denied' })
    expect(grantOutcome('grantGrouped', { granted: { protocolPermissions: [{}] }, expiry: 0 })).toEqual({ outcome: 'remembered', duration: 'always' })
    expect(grantOutcome('grantGrouped', { granted: { spendingAuthorization: { amount: 5 } } })).toMatchObject({ outcome: 'remembered' })
    expect(grantOutcome('grantCounterparty', { granted: { protocols: [] }, expiry: 0 })).toEqual({ outcome: 'denied' })
    expect(grantOutcome('grantCounterparty', { granted: { protocols: [{}] }, expiry: 99 })).toEqual({ outcome: 'remembered', duration: 'days30' })
  })
})
