import { AFTER_LEEWAY_MS, MAX_FEE_SATS, paidBy, pays, pickPaymentTxid, PLACEHOLDER_SENDER, recentActions, walletReceived, type ActionLike, type ListWallet, type PaymentRecords } from '@/components/wallet/messages/incomingPayment'
import { MAX_LOCAL_RESPONSES, pushResponse, withTimeout } from '@/components/wallet/messages/commandModel'
import { errorKey } from '@/components/wallet/messages/errors'
import { canEditMessage, MAX_DEFAULT_CHANNELS, toggleDefault } from '@/components/wallet/messages/spaceModel'
import { channelsResources } from '@/context/i18n/channelsTranslations'

const ALICE = '02' + 'a'.repeat(64)
const MALLORY = '03' + 'c'.repeat(64)
const txidOf = (n: number) => n.toString(16).padStart(64, '0')

/** A wallet whose listActions pages through `actions` (stored oldest first) in the order its storage lists them. */
function walletOf(actions: ActionLike[], order: 'newest' | 'oldest', withTimes = true) {
  const listed = (order === 'newest' ? [...actions].reverse() : actions).map(a => (withTimes ? a : { ...a, created_at: undefined }))
  const calls: Array<{ limit: number; offset: number }> = []
  const wallet: ListWallet = {
    listActions: async ({ limit, offset }) => {
      calls.push({ limit, offset })
      return { actions: listed.slice(offset, offset + limit), totalActions: listed.length }
    }
  }
  return { wallet, calls }
}

/** `count` actions, oldest first, one a minute; `incoming` marks which are incoming payments. */
const history = (count: number, incoming: (i: number) => boolean = () => false): ActionLike[] =>
  Array.from({ length: count }, (_, i) => ({ txid: txidOf(i + 1), satoshis: incoming(i) ? 1000 : -500, status: 'completed', isOutgoing: !incoming(i), created_at: new Date(Date.UTC(2026, 0, 1) + i * 60_000).toISOString() }))

const recordsOf = (byTxid: Record<string, Array<{ senderIdentityKey?: string | null; satoshis?: number | null }>>): PaymentRecords => ({
  outputsOf: async txid => byTxid[txid] ?? []
})

describe('payment cards are checked against who the wallet recorded as paying', () => {
  const actions = history(10, i => i === 7)
  const txid = actions[7].txid!
  it('confirms a payment the card sender made to this wallet', async () => {
    const { wallet } = walletOf(actions, 'newest')
    const records = recordsOf({ [txid]: [{ senderIdentityKey: ALICE, satoshis: 1000 }] })
    await expect(walletReceived(wallet, undefined, { txid, sats: 1000, from: ALICE }, { records })).resolves.toBe(true)
    await expect(walletReceived(wallet, undefined, { txid: txid.toUpperCase(), sats: 900, from: ALICE.toUpperCase() }, { records })).resolves.toBe(true)
  })
  it("refuses someone else's payment, your own change, the address placeholder and unknown payers", async () => {
    const { wallet } = walletOf(actions, 'newest')
    // Alice paid; Mallory's card names Alice's transaction
    const alicePaid = recordsOf({ [txid]: [{ senderIdentityKey: ALICE, satoshis: 1000 }] })
    await expect(walletReceived(wallet, undefined, { txid, sats: 1000, from: MALLORY }, { records: alicePaid })).resolves.toBe(false)
    // outputs with no payer recorded (change, a basket insertion)
    await expect(walletReceived(wallet, undefined, { txid, sats: 1000, from: MALLORY }, { records: recordsOf({ [txid]: [{ satoshis: 1000 }, { senderIdentityKey: null, satoshis: 5000 }] }) })).resolves.toBe(false)
    // a legacy address payment's placeholder "sender"
    await expect(walletReceived(wallet, undefined, { txid, sats: 1000, from: PLACEHOLDER_SENDER }, { records: recordsOf({ [txid]: [{ senderIdentityKey: PLACEHOLDER_SENDER, satoshis: 1000 }] }) })).resolves.toBe(false)
    // no payer given, or no records to read
    await expect(walletReceived(wallet, undefined, { txid, sats: 1000 }, { records: alicePaid })).resolves.toBe(false)
    await expect(walletReceived(wallet, undefined, { txid, sats: 1000, from: ALICE })).resolves.toBe(false)
  })
  it('refuses less than the card says, an outgoing transaction and one not in the wallet', async () => {
    const { wallet } = walletOf(actions, 'newest')
    const records = recordsOf({ [txid]: [{ senderIdentityKey: ALICE, satoshis: 400 }, { senderIdentityKey: MALLORY, satoshis: 600 }] })
    await expect(walletReceived(wallet, undefined, { txid, sats: 1000, from: ALICE }, { records })).resolves.toBe(false)
    const own = actions[3].txid!
    await expect(walletReceived(wallet, undefined, { txid: own, sats: 1, from: ALICE }, { records: recordsOf({ [own]: [{ senderIdentityKey: ALICE, satoshis: 500 }] }) })).resolves.toBe(false)
    await expect(walletReceived(wallet, undefined, { txid: txidOf(999), sats: 1, from: ALICE }, { records })).resolves.toBe(false)
  })
  it('says no when the wallet takes too long', async () => {
    const slow: ListWallet = { listActions: () => new Promise(() => {}) }
    await expect(walletReceived(slow, undefined, { txid, sats: 1, from: ALICE }, { records: recordsOf({}), timeoutMs: 20 })).resolves.toBe(false)
  })
  it('adds up only what the payer paid', () => {
    expect(paidBy([{ senderIdentityKey: ALICE, satoshis: 300 }, { senderIdentityKey: ALICE.toUpperCase(), satoshis: 700 }, { senderIdentityKey: MALLORY, satoshis: 5000 }, { satoshis: 9000 }], ALICE)).toBe(1000)
    expect(paidBy([{ senderIdentityKey: PLACEHOLDER_SENDER, satoshis: 1000 }], PLACEHOLDER_SENDER)).toBe(0)
    expect(pays({ isOutgoing: false, satoshis: 1000, status: 'unproven' }, 1000)).toBe(true)
    expect(pays({ isOutgoing: false, satoshis: 1000, status: 'failed' }, 1000)).toBe(false)
  })
})

describe('recent actions are read newest first, whichever order the wallet lists in', () => {
  const actions = history(1200, i => i === 1150)
  const newestTen = actions.slice(-10).map(a => a.txid).reverse()
  it('reads the newest window of a wallet that lists newest first', async () => {
    const { wallet, calls } = walletOf(actions, 'newest')
    const got = await recentActions(wallet, undefined, [], { recent: 300 })
    expect(got).toHaveLength(300)
    expect(got.slice(0, 10).map(a => a.txid)).toEqual(newestTen)
    expect(calls.every(c => c.offset < 300 || c.offset === 1199)).toBe(true)
  })
  it('reads the newest window of a wallet that lists oldest first', async () => {
    const { wallet } = walletOf(actions, 'oldest')
    const got = await recentActions(wallet, undefined, [], { recent: 300 })
    expect(got).toHaveLength(300)
    expect(got.slice(0, 10).map(a => a.txid)).toEqual(newestTen)
  })
  it('reads both ends when the wallet gives no times, and stops once it finds what it looks for', async () => {
    const target = actions[1150].txid
    for (const order of ['newest', 'oldest'] as const) {
      const { wallet } = walletOf(actions, order, false)
      const got = await recentActions(wallet, undefined, [], { recent: 300, stopWhen: a => a.txid === target })
      expect(got.some(a => a.txid === target)).toBe(true)
    }
  })
  it('finds a recent payment in a long history either way', async () => {
    const txid = actions[1150].txid!
    const records = recordsOf({ [txid]: [{ senderIdentityKey: ALICE, satoshis: 1000 }] })
    for (const order of ['newest', 'oldest'] as const) {
      const { wallet } = walletOf(actions, order)
      await expect(walletReceived(wallet, undefined, { txid, sats: 1000, from: ALICE }, { records })).resolves.toBe(true)
    }
  })
})

describe('commands and messages', () => {
  it('keeps the newest three local responses', () => {
    let list: number[] = []
    for (let i = 1; i <= 5; i++) list = pushResponse(list, i)
    expect(MAX_LOCAL_RESPONSES).toBe(3)
    expect(list).toEqual([3, 4, 5])
  })
  it('gives up on a slow lookup', async () => {
    await expect(withTimeout(new Promise(() => {}), 10)).rejects.toThrow('timeout')
    await expect(withTimeout(Promise.resolve(1), 10)).resolves.toBe(1)
  })
  it('does not edit a message still sending, or one that failed', () => {
    expect(canEditMessage({ own: true, kind: 'text', sending: true })).toBe(false)
    expect(canEditMessage({ own: true, kind: 'text', failed: true })).toBe(false)
    expect(canEditMessage({ own: true, kind: 'text' })).toBe(true)
  })
  it('keeps at most 20 default channels, never dropping one silently', () => {
    const full = Array.from({ length: MAX_DEFAULT_CHANNELS }, (_, i) => `c${i}`)
    expect(toggleDefault(full, 'extra', true)).toEqual(full)
    expect(toggleDefault(full, 'c3', false)).toHaveLength(MAX_DEFAULT_CHANNELS - 1)
    expect(toggleDefault(['a'], 'b', true)).toEqual(['a', 'b'])
    expect(toggleDefault(['a', 'b'], 'a', true)).toEqual(['b', 'a'])
  })
  it("puts the core's errors in the app's words, in every language", () => {
    expect(errorKey('#general already exists')).toEqual({ key: 'msg_err_channel_taken', values: { name: 'general' } })
    expect(errorKey('This workspace is still being set up')?.key).toBe('msg_err_setting_up')
    expect(errorKey("You can't ask yourself to pay")?.key).toBe('msg_cmd_err_self')
    expect(errorKey('socket hang up')).toBeUndefined()
    const keys = ['msg_err_generic', 'msg_err_channel_taken', 'msg_err_pins_full', 'msg_err_name_missing', 'msg_err_keep_admin', 'msg_err_leave_instead', 'msg_err_not_in_ws', 'msg_cmd_err_not_request', 'msg_err_admins_only', 'msg_err_remove_message', 'msg_err_stop_link', 'msg_err_convert', 'msg_err_edit_own', 'msg_err_pick_someone', 'msg_err_remove_owner', 'msg_err_channel_closed', 'msg_err_setting_up', 'msg_err_request_paid', 'msg_cmd_err_not_here', 'msg_unlink_title', 'msg_unlink_confirm', 'msg_default_channels_max', 'msg_pin_go']
    for (const lang of Object.keys(channelsResources)) {
      for (const key of keys) {
        expect(channelsResources[lang][key]).toBeTruthy()
        expect(channelsResources[lang][key]).not.toMatch(/\u2014/)
      }
    }
  })
})

describe('a card that settles a request counts only payments taken in after it', () => {
  const REQUESTED = '2026-03-01T12:00:00.000Z'
  const at = (iso: string) => ({ senderIdentityKey: ALICE, satoshis: 1000, created_at: iso })
  const txid = txidOf(3)
  const wallet = () => walletOf([{ txid, satoshis: 1000, status: 'completed', isOutgoing: false, created_at: REQUESTED }], 'newest').wallet
  const check = (out: object, after?: string) => walletReceived(wallet(), undefined, { txid, sats: 1000, from: ALICE, ...(after ? { after } : {}) }, { records: recordsOf({ [txid]: [out as never] }) })
  it('ignores an older payment from the same person', async () => {
    await expect(check(at('2026-02-01T12:00:00.000Z'), REQUESTED)).resolves.toBe(false)
  })
  it('accepts one taken in after the request, or within the clock leeway before it', async () => {
    await expect(check(at('2026-03-01T12:05:00.000Z'), REQUESTED)).resolves.toBe(true)
    await expect(check(at(new Date(Date.parse(REQUESTED) - AFTER_LEEWAY_MS + 1000).toISOString()), REQUESTED)).resolves.toBe(true)
    await expect(check(at(new Date(Date.parse(REQUESTED) - AFTER_LEEWAY_MS - 1000).toISOString()), REQUESTED)).resolves.toBe(false)
  })
  it('does not count an output with no time recorded, and refuses a bad time', async () => {
    await expect(check({ senderIdentityKey: ALICE, satoshis: 1000 }, REQUESTED)).resolves.toBe(false)
    await expect(check(at(REQUESTED), 'not a date')).resolves.toBe(false)
  })
  it('does not ask for a time when the card settles no request', async () => {
    await expect(check({ senderIdentityKey: ALICE, satoshis: 1000 })).resolves.toBe(true)
    expect(paidBy([at(REQUESTED)], ALICE, Date.parse(REQUESTED) + 1)).toBe(0)
  })
})

describe('finding the transaction of a payment just made from a chat', () => {
  const T0 = Date.parse('2026-03-01T12:00:00.000Z')
  const p = (n: number, paid: number, at?: number) => ({ txid: txidOf(n), paid, ...(at === undefined ? {} : { at }) })
  it('takes the newest new payment for the amount plus a fee', () => {
    const list = [p(1, 1003, T0 + 5000), p(2, 1002, T0 + 9000), p(3, 1001, T0 - 3_600_000)]
    expect(pickPaymentTxid(list, new Set(), 1000, T0)).toBe(txidOf(2))
  })
  it('skips payments that were there before, were recorded long before, or pay another amount', () => {
    const list = [p(1, 1000, T0 + 1), p(2, 5000, T0 + 2), p(3, 999, T0 + 3), p(4, 1000 + MAX_FEE_SATS + 1, T0 + 4), p(5, 1000, T0 - 3_600_000)]
    expect(pickPaymentTxid(list, new Set([txidOf(1)]), 1000, T0)).toBeUndefined()
  })
  it('falls back to the wallet\'s own order when times are missing', () => {
    expect(pickPaymentTxid([p(7, 1001), p(6, 1001)], new Set(), 1000, T0)).toBe(txidOf(7))
  })
})
