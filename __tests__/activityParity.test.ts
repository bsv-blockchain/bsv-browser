/**
 * Activity at parity with desktop: stuck payments (which get Send again and Cancel payment, and
 * Send again itself against stub storage), the network fee of a payment, the When filter, the
 * search over transaction IDs and amounts, remembered filters, and reading action times.
 * Ported from bsv-desktop test/stuckPayment.test.ts, actionFee.test.ts, activityDateFilter.test.ts
 * and activityModel.test.ts.
 */
import AsyncStorage from '@react-native-async-storage/async-storage'
import {
  CANCELLABLE_STATUSES,
  PROBLEM_STATUSES,
  RESEND_AFTER_MS,
  canCancelStatus,
  cancelOutcome,
  resendOutcomeKey,
  stuckPaymentActions
} from '@bsv/expo-wallet-toolbox/core/activity/stuckPayment'
import { rebroadcastAction, rebroadcastOutcomeOf } from '@bsv/expo-wallet-toolbox/core/activity/rebroadcast'
import { exactActionTime, feeOf, readActionFee } from '@bsv/expo-wallet-toolbox/core/activity/actionFee'
import { readActionTimes } from '@bsv/expo-wallet-toolbox/core/activity/readActionTimes'
import {
  amountDigits,
  dateFilterOn,
  dateOfDay,
  dateRangeBad,
  dayOfDate,
  localDay,
  matchesWhen,
  parseWhen,
  type WhenFilter
} from '@bsv/expo-wallet-toolbox/core/activity/activityDates'
import {
  activityFilterStorageKey,
  loadActivityFilter,
  NO_REMEMBERED_FILTER,
  parseRememberedFilter,
  saveActivityFilter
} from '@bsv/expo-wallet-toolbox/core/activity/activityFilterStore'
import { activityFilterOf, isActivityFilterActive, matchesActivity } from '@bsv/expo-wallet-toolbox/ui/activityFilter'
import { detailActionKeysFor } from '@bsv/expo-wallet-toolbox/ui/screens/detailActionKeys'

const txid = 'ab'.repeat(32)
const now = 1_800_000_000_000
const mine = (status: string, ageMs?: number) => ({ status, isOutgoing: true, txid, time: ageMs === undefined ? undefined : now - ageMs })

describe('stuck payments: which payments get which button', () => {
  it('offers Cancel exactly for what abortAction takes', () => {
    expect([...CANCELLABLE_STATUSES].sort()).toEqual(['nosend', 'unprocessed', 'unsigned'])
    for (const status of ['unsigned', 'nosend', 'unprocessed']) expect(stuckPaymentActions(mine(status, 0), now).cancel).toBe(true)
    for (const status of ['sending', 'unproven', 'completed', 'failed', 'nonfinal', 'unknown'])
      expect(stuckPaymentActions(mine(status, 0), now).cancel).toBe(false)
  })

  it('offers Send again for signed payments not yet in a block, once they have waited', () => {
    expect(stuckPaymentActions(mine('sending', 30_000), now).resend).toBe(false)
    expect(stuckPaymentActions(mine('sending', RESEND_AFTER_MS.sending), now).resend).toBe(true)
    expect(stuckPaymentActions(mine('unprocessed', 5 * 60_000), now)).toEqual({ resend: true, cancel: true })
    expect(stuckPaymentActions(mine('unproven', 10 * 60_000), now).resend).toBe(false)
    expect(stuckPaymentActions(mine('unproven', 45 * 60_000), now)).toEqual({ resend: true, cancel: false })
  })

  it('never offers Send again for unsigned, kept-back, failed or confirmed payments', () => {
    for (const status of ['unsigned', 'nosend', 'failed', 'completed'])
      expect(stuckPaymentActions(mine(status, 24 * 3_600_000), now).resend).toBe(false)
    expect(stuckPaymentActions(mine('completed', 24 * 3_600_000), now)).toEqual({ resend: false, cancel: false })
  })

  it('counts an unknown age as old enough', () => {
    expect(stuckPaymentActions(mine('sending'), now).resend).toBe(true)
    expect(stuckPaymentActions({ ...mine('sending'), time: Number.NaN }, now).resend).toBe(true)
  })

  it('offers nothing for money received, or without a transaction ID or status', () => {
    expect(stuckPaymentActions({ ...mine('unprocessed', 600_000), isOutgoing: false }, now)).toEqual({ resend: false, cancel: false })
    expect(stuckPaymentActions({ ...mine('unprocessed', 600_000), txid: '' }, now)).toEqual({ resend: false, cancel: false })
    expect(stuckPaymentActions({ isOutgoing: true, txid }, now)).toEqual({ resend: false, cancel: false })
  })

  it('agrees with the details menu and the row (no Cancel for failed or nonfinal any more)', () => {
    expect(PROBLEM_STATUSES).toEqual(['failed', 'unsigned', 'unprocessed', 'nosend'])
    expect(canCancelStatus('nosend')).toBe(true)
    expect(canCancelStatus('failed')).toBe(false)
    expect(canCancelStatus(undefined)).toBe(false)
    const keys = (status: string, offlineStatus?: string) =>
      detailActionKeysFor({ txid, reference: 'ref', status, offlineStatus, isOutgoing: true, labels: [] })
    expect(keys('unprocessed')).toContain('abort')
    expect(keys('failed')).not.toContain('abort')
    expect(keys('nonfinal')).not.toContain('abort')
    // A payment handed over nearby is never cancelled this way.
    expect(keys('nosend', 'sent')).not.toContain('abort')
  })
})

describe('stuck payments: what people are told', () => {
  it('names each Send again outcome, anything unknown as unavailable', () => {
    expect(resendOutcomeKey('sent')).toBe('stuck_resend_sent')
    expect(resendOutcomeKey('doubleSpend')).toBe('stuck_resend_double_spend')
    expect(resendOutcomeKey('refused')).toBe('stuck_resend_refused')
    expect(resendOutcomeKey('offline')).toBe('stuck_resend_offline')
    expect(resendOutcomeKey(undefined)).toBe('stuck_resend_unavailable')
  })

  it('reads abortAction answers, BRC-177 ones included', () => {
    expect(cancelOutcome({ aborted: true })).toBe('cancelled')
    expect(cancelOutcome({ __abortAction: 'brc177-cancelled' })).toBe('cancelled')
    expect(cancelOutcome({ __abortAction: 'brc177-reclaim-requested', transactionId: 1 })).toBe('pending')
    expect(cancelOutcome({ __abortAction: 'brc177-reclaim-in-progress' })).toBe('pending')
    expect(cancelOutcome({ __abortAction: 'brc177-target-protected' })).toBe('too-late')
    expect(cancelOutcome(undefined)).toBe('cancelled')
  })
})

describe('stuck payments: broadcast results', () => {
  const result = (...txidResults: object[]) => ({ name: 'x', status: 'error', txidResults }) as never
  it('takes a double spend over anything else, then any success', () => {
    expect(rebroadcastOutcomeOf([result({ txid, status: 'success' }), result({ txid, status: 'error', doubleSpend: true })], txid)).toBe('doubleSpend')
    expect(rebroadcastOutcomeOf([result({ txid, status: 'error', serviceError: true }), result({ txid, status: 'success', alreadyKnown: true })], txid)).toBe('sent')
  })
  it('is refused on a real error, offline when only services failed or nobody answered', () => {
    expect(rebroadcastOutcomeOf([result({ txid, status: 'error' })], txid)).toBe('refused')
    expect(rebroadcastOutcomeOf([result({ txid, status: 'error', serviceError: true })], txid)).toBe('offline')
    expect(rebroadcastOutcomeOf([result({ txid: 'cd'.repeat(32), status: 'success' })], txid)).toBe('offline')
    expect(rebroadcastOutcomeOf(undefined, txid)).toBe('offline')
  })
})

describe('stuck payments: Send again', () => {
  const req = { txid, rawTx: [1, 2, 3], inputBEEF: [4, 5, 6], status: 'unsent', notify: JSON.stringify({ transactionIds: [7] }), history: '{}' }
  function stub(status: string, opts: { isOutgoing?: boolean; req?: unknown; services?: boolean } = {}) {
    const postBeef = jest.fn().mockResolvedValue([{ name: 'arcade', status: 'success', txidResults: [{ txid, status: 'success' }] }])
    const storage = {
      findTransactions: jest.fn().mockResolvedValue([{ transactionId: 7, txid, status, isOutgoing: opts.isOutgoing ?? true }]),
      findProvenTxReqs: jest.fn().mockResolvedValue(opts.req === undefined ? [req] : opts.req === null ? [] : [opts.req]),
      getServices: jest.fn(() => {
        if (opts.services === false) throw new Error('Must setServices first.')
        return { postBeef }
      }),
      mergeReqToBeefToShareExternally: jest.fn().mockResolvedValue(undefined),
      attemptToPostReqsToNetwork: jest.fn().mockResolvedValue({ status: 'success', details: [{ txid, status: 'doubleSpend' }] })
    }
    return { storage, postBeef }
  }

  it('posts a payment still sending through the wallet’s own posting path', async () => {
    const { storage, postBeef } = stub('sending')
    await expect(rebroadcastAction(storage, txid)).resolves.toBe('doubleSpend')
    expect(storage.attemptToPostReqsToNetwork).toHaveBeenCalledTimes(1)
    expect(postBeef).not.toHaveBeenCalled()
  })

  it('posts an accepted payment as-is, without touching its status', async () => {
    const { storage, postBeef } = stub('unproven')
    await expect(rebroadcastAction(storage, txid.toUpperCase())).resolves.toBe('sent')
    expect(storage.mergeReqToBeefToShareExternally).toHaveBeenCalledTimes(1)
    expect(postBeef).toHaveBeenCalledWith(expect.anything(), [txid])
    expect(storage.attemptToPostReqsToNetwork).not.toHaveBeenCalled()
  })

  it('refuses received, failed, confirmed and unsigned payments, and ones without a signed copy', async () => {
    for (const status of ['failed', 'completed', 'unsigned', 'nosend']) {
      await expect(rebroadcastAction(stub(status).storage, txid)).resolves.toBe('unavailable')
    }
    await expect(rebroadcastAction(stub('sending', { isOutgoing: false }).storage, txid)).resolves.toBe('unavailable')
    await expect(rebroadcastAction(stub('sending', { req: null }).storage, txid)).resolves.toBe('unavailable')
    await expect(rebroadcastAction(stub('sending', { req: { ...req, rawTx: undefined } }).storage, txid)).resolves.toBe('unavailable')
  })

  it('needs services and a real transaction ID', async () => {
    await expect(rebroadcastAction(stub('sending', { services: false }).storage, txid)).resolves.toBe('unavailable')
    await expect(rebroadcastAction(stub('sending').storage, 'nope')).resolves.toBe('unavailable')
  })
})

// ── network fee (desktop's actionFee.test.ts) ────────────────────────────────
const feeTxid = 'a'.repeat(64)
const out = (outputIndex: number, satoshis: number) => ({ outputIndex, satoshis, spendable: false, tags: [], outputDescription: '', basket: '' })
const input = (sourceSatoshis: number) => ({ sourceOutpoint: `${'b'.repeat(64)}.0`, sourceSatoshis, inputDescription: '', sequenceNumber: 0 })
// Paid 1,000 to someone from a 5,000 coin, 3,988 back as change: 12 sats fee, the wallet is 1,012 down.
const paid = {
  txid: feeTxid,
  isOutgoing: true,
  satoshis: -1012,
  inputs: [input(5000)],
  outputs: [out(0, 1000), out(1, 3988)],
  labels: [] as string[],
  status: 'completed',
  description: 'Sent BSV',
  version: 1,
  lockTime: 0
} as never as Parameters<typeof feeOf>[0] & { txid: string; labels: string[] }

describe('network fee: worked out from the wallet’s own numbers', () => {
  it('is what was spent minus every output', () => {
    expect(feeOf(paid)).toBe(12)
  })
  it('is never shown for a payment received', () => {
    expect(feeOf({ ...paid, isOutgoing: false })).toBeNull()
    expect(feeOf({ ...paid, satoshis: 500 })).toBeNull()
  })
  it('needs this wallet’s inputs and every output', () => {
    expect(feeOf({ ...paid, inputs: [] })).toBeNull()
    expect(feeOf({ ...paid, inputs: undefined })).toBeNull()
    expect(feeOf({ ...paid, outputs: [out(1, 3988)] })).toBeNull()
    expect(feeOf({ ...paid, outputs: [out(0, 1000), out(0, 3988)] })).toBeNull()
  })
  it('isn’t a fee when the numbers can’t be one (someone else’s coins went in)', () => {
    expect(feeOf({ ...paid, inputs: [input(1000)] })).toBeNull()
    expect(feeOf({ ...paid, satoshis: -5 })).toBeNull()
  })
  it('reads the exact time label only', () => {
    expect(exactActionTime({ labels: ['outbound', 'action time 1700000000123'] })).toBe(1700000000123)
    expect(exactActionTime({ labels: ['ts:1700000000123'] })).toBeUndefined()
  })
})

describe('network fee: one call for the action', () => {
  it('asks for that moment with inputs and outputs, and picks the action by txid', async () => {
    const listActions = jest.fn(async () => ({
      totalActions: 2,
      actions: [{ ...paid, txid: 'f'.repeat(64), inputs: [input(9)], outputs: [out(0, 1)] }, paid]
    }))
    await expect(readActionFee({ listActions } as never, 'admin', paid, 1_700_000_000_500)).resolves.toBe(12)
    expect(listActions).toHaveBeenCalledTimes(1)
    const [args, originator] = listActions.mock.calls[0] as unknown as [Record<string, unknown>, string]
    expect(originator).toBe('admin')
    expect(args.includeInputs).toBe(true)
    expect(args.includeOutputs).toBe(true)
    expect(args.labels).toEqual(['action time from 1699999999500', 'action time to 1700000001501'])
  })
  it('without any time, first learns it from a light call narrowed by the action’s labels', async () => {
    const listActions = jest
      .fn()
      .mockResolvedValueOnce({ totalActions: 1, actions: [{ ...paid, labels: ['outbound', 'action time 5000'] }] })
      .mockResolvedValueOnce({ totalActions: 1, actions: [paid] })
    await expect(readActionFee({ listActions } as never, 'admin', { ...paid, labels: ['outbound', 'legacy'] })).resolves.toBe(12)
    expect(listActions.mock.calls[0][0]).toMatchObject({ labels: ['action time from 0', 'outbound', 'legacy'], labelQueryMode: 'all' })
  })
  it('makes no call for a payment received', async () => {
    const listActions = jest.fn()
    await expect(readActionFee({ listActions } as never, 'admin', { ...paid, isOutgoing: false, satoshis: 1000 }, 1)).resolves.toBeNull()
    expect(listActions).not.toHaveBeenCalled()
  })
})

// ── When (desktop's activityDateFilter.test.ts) ──────────────────────────────
/** A local moment (the machine's time zone, like the app). */
const at = (y: number, m: number, d: number, h = 12, min = 0) => new Date(y, m - 1, d, h, min).getTime()
const when = (filter: Partial<WhenFilter>): WhenFilter => ({ when: 'any', from: null, to: null, ...filter })

describe('activity: the When filter', () => {
  const today = at(2026, 3, 12, 9, 30)

  it('reads date fields as local days, and only real dates', () => {
    expect(dayOfDate('2026-03-12')).toBe(localDay(at(2026, 3, 12, 0, 0)))
    expect(dayOfDate('2026-03-12')).toBe(localDay(at(2026, 3, 12, 23, 59)))
    expect(dateOfDay(dayOfDate('2026-03-12')!)).toBe('2026-03-12')
    for (const bad of ['2026-02-30', '2026-13-01', '12/03/2026', '', null, undefined]) expect(dayOfDate(bad)).toBeNull()
  })

  it('keeps today from midnight to midnight, local time', () => {
    expect(matchesWhen(at(2026, 3, 12, 0, 0), when({ when: 'today' }), today)).toBe(true)
    expect(matchesWhen(at(2026, 3, 12, 23, 59), when({ when: 'today' }), today)).toBe(true)
    expect(matchesWhen(at(2026, 3, 11, 23, 59), when({ when: 'today' }), today)).toBe(false)
  })

  it('counts today in the last 7 and 30 days', () => {
    expect(matchesWhen(at(2026, 3, 6, 0, 1), when({ when: '7d' }), today)).toBe(true)
    expect(matchesWhen(at(2026, 3, 5, 23, 59), when({ when: '7d' }), today)).toBe(false)
    expect(matchesWhen(at(2026, 2, 11, 0, 1), when({ when: '30d' }), today)).toBe(true)
    expect(matchesWhen(at(2026, 2, 10, 23, 59), when({ when: '30d' }), today)).toBe(false)
  })

  it('takes a custom range with both ends included, or open at one end', () => {
    const range = when({ when: 'custom', from: '2026-03-01', to: '2026-03-05' })
    expect(matchesWhen(at(2026, 3, 1, 0, 0), range, today)).toBe(true)
    expect(matchesWhen(at(2026, 3, 5, 23, 59), range, today)).toBe(true)
    expect(matchesWhen(at(2026, 2, 28, 23, 59), range, today)).toBe(false)
    expect(matchesWhen(at(2026, 3, 6, 0, 0), range, today)).toBe(false)
    expect(matchesWhen(at(2030, 1, 1), when({ when: 'custom', from: '2026-03-01' }), today)).toBe(true)
    expect(matchesWhen(at(2020, 1, 1), when({ when: 'custom', to: '2026-03-01' }), today)).toBe(true)
    expect(dateRangeBad(when({ when: 'custom', from: '2026-03-05', to: '2026-03-01' }))).toBe(true)
    expect(dateRangeBad(range)).toBe(false)
  })

  it('is off for Any time and for a custom range with no dates', () => {
    expect(dateFilterOn(when({}))).toBe(false)
    expect(dateFilterOn(when({ when: 'custom' }))).toBe(false)
    expect(dateFilterOn(when({ when: '7d' }))).toBe(true)
  })

  it('narrows the list by when each row was made, leaving out rows with no time', () => {
    const row = (id: string, created_at?: number) =>
      ({ txid: id, satoshis: 100, status: 'completed', description: id, labels: [], isOutgoing: false, created_at }) as never
    const list = [row('new', at(2026, 3, 12, 8)), row('old', at(2025, 1, 1)), row('undated')]
    const keep = (w: WhenFilter) =>
      list.filter(a => matchesActivity(a, undefined, activityFilterOf('all', '', w, today), new Map())).map(a => (a as { txid: string }).txid)
    expect(keep(when({}))).toEqual(['new', 'old', 'undated'])
    expect(keep(when({ when: '7d' }))).toEqual(['new'])
    expect(keep(when({ when: 'custom', to: '2025-12-31' }))).toEqual(['old'])
    expect(isActivityFilterActive(activityFilterOf('all', '', when({ when: 'today' })))).toBe(true)
    expect(isActivityFilterActive(activityFilterOf('all', '', when({ when: 'custom' })))).toBe(false)
  })
})

// ── search (desktop's activityModel.test.ts) ─────────────────────────────────
describe('activity: search by transaction ID and amount', () => {
  const sent = { txid: '3f2a9c' + '0'.repeat(58), satoshis: -2500, status: 'completed', description: 'Tip', labels: [], isOutgoing: true } as never
  const received = { txid: 'b'.repeat(64), satoshis: 1500, status: 'completed', description: 'Lunch', labels: [], isOutgoing: false } as never
  const contacts = new Map([['02' + 'a'.repeat(64), { name: 'Alice Smith' }]])
  const find = (action: never, query: string) => matchesActivity(action, undefined, activityFilterOf('all', query), contacts)

  it('matches a transaction ID prefix, in any case', () => {
    expect(find(sent, '3F2A9C')).toBe(true)
    expect(find(sent, '3f2a9d')).toBe(false)
  })
  it('matches an amount with or without separators and sign', () => {
    expect(find(received, '1 500')).toBe(true)
    expect(find(received, "1'500")).toBe(true)
    expect(find(received, '1,500')).toBe(true)
    expect(find(sent, '-2500')).toBe(true)
    expect(find(sent, '9,999')).toBe(false)
  })
  it('matches a description and an amount together', () => {
    expect(find(sent, 'tip 2,500')).toBe(true)
    expect(find(sent, 'tip 9,999')).toBe(false)
  })
  it('reads a typed number without its separators and sign', () => {
    expect(amountDigits('1,500')).toBe('1500')
    expect(amountDigits('-2 500')).toBe('2500')
    expect(amountDigits('1.5k')).toBeNull()
    expect(amountDigits('')).toBeNull()
  })
  it('matches a token row by the figure it shows', () => {
    const token = { title: 'Received USDX', incoming: true, amount: { value: '25.00', unit: 'USDX' } }
    expect(matchesActivity(sent, token, activityFilterOf('all', '25.00'), contacts)).toBe(true)
    expect(matchesActivity(sent, token, activityFilterOf('all', '2500'), contacts)).toBe(true)
  })
})

// ── remembered filters (per profile and network) ─────────────────────────────
describe('activity: filters are remembered per wallet profile and network', () => {
  beforeEach(async () => {
    await AsyncStorage.clear()
  })

  it('round-trips the panel, the kind and the When choice (relative stays relative)', async () => {
    await saveActivityFilter('main', { open: true, kind: 'sent', when: when({ when: '30d' }) }, 0)
    expect(await loadActivityFilter('main', 0)).toEqual({ open: true, kind: 'sent', when: when({ when: '30d' }) })
    const custom = { open: true, kind: 'all' as const, when: when({ when: 'custom', from: '2026-03-01', to: '2026-03-05' }) }
    await saveActivityFilter('main', custom, 0)
    expect(await loadActivityFilter('main', 0)).toEqual(custom)
  })

  it('keeps each profile and network apart, and forgets a cleared filter', async () => {
    await saveActivityFilter('main', { open: true, kind: 'sent', when: when({}) }, 0)
    expect(await loadActivityFilter('test', 0)).toEqual(NO_REMEMBERED_FILTER)
    expect(await loadActivityFilter('main', 1)).toEqual(NO_REMEMBERED_FILTER)
    expect(activityFilterStorageKey('main', 1)).not.toBe(activityFilterStorageKey('main', 0))
    await saveActivityFilter('main', NO_REMEMBERED_FILTER, 0)
    expect(await AsyncStorage.getItem(activityFilterStorageKey('main', 0))).toBeNull()
  })

  it('drops what this version does not know', () => {
    expect(parseRememberedFilter('{"open":true,"kind":"stolen","when":{"when":"yesterday","from":"2026-02-30"}}')).toEqual({
      open: true,
      kind: 'all',
      when: when({})
    })
    expect(parseRememberedFilter('not json')).toEqual(NO_REMEMBERED_FILTER)
    expect(parseWhen({ when: 'custom', from: '2026-03-01', to: 'soon' })).toEqual(when({ when: 'custom', from: '2026-03-01' }))
  })
})

// ── action times (desktop's readActionTimes, newest-first here) ──────────────
describe('activity: reading times from the wallet', () => {
  /** This app's listActions: newest first, so offset 0 is the newest. */
  const fakeWallet = (total: number, labelFor: (i: number) => string[] = i => [`action time ${1_000_000 + i}`]) => {
    const calls: { limit: number; offset?: number; labels?: string[]; includeLabels?: boolean }[] = []
    return {
      calls,
      listActions: async (args: { limit: number; offset?: number }) => {
        calls.push(args)
        const from = args.offset ?? 0
        const to = Math.min(total, from + args.limit)
        const actions = Array.from({ length: Math.max(0, to - from) }, (_, k) => ({
          txid: `tx${total - 1 - (from + k)}`,
          labels: labelFor(total - 1 - (from + k))
        }))
        return { totalActions: total, actions }
      }
    }
  }
  it('asks with the BRC-114 label, for the newest `count` actions', async () => {
    const wallet = fakeWallet(50)
    const times = await readActionTimes(wallet as never, 'admin.test', 10)
    expect(wallet.calls[0]).toMatchObject({ labels: ['action time from 0'], includeLabels: true })
    expect([...times.keys()].sort()).toEqual(Array.from({ length: 10 }, (_, k) => `tx${40 + k}`).sort())
    expect(times.get('tx49')).toBe(1_000_049)
  })
  it('reads everything in one page when it fits, and nothing when the wallet has no times', async () => {
    const small = fakeWallet(5)
    expect((await readActionTimes(small as never, 'admin.test', 30)).size).toBe(5)
    expect(small.calls).toHaveLength(1)
    expect((await readActionTimes(fakeWallet(5, () => ['legacy']) as never, 'admin.test', 30)).size).toBe(0)
    expect((await readActionTimes(fakeWallet(0) as never, 'admin.test', 30)).size).toBe(0)
  })
  it('pages past 1000', async () => {
    const wallet = fakeWallet(2500)
    const times = await readActionTimes(wallet as never, 'admin.test', 2500)
    expect(times.size).toBe(2500)
    expect(wallet.calls.every(c => c.limit <= 1000)).toBe(true)
  })
})
