/**
 * Payment requests (desktop parity): reading what the message box returns, how long a request
 * has left, who may send requests, the shared list, and the "For: …" note payment links carry.
 */
import {
  anyoneFromBoxPermission,
  boxRecipientFee,
  cleanDeclineNote,
  DECLINE_NOTE_MAX,
  expiryParts,
  isRequestExpired,
  isRequestPayable,
  paidResponseBody,
  parseIncomingRequests,
  permissionFor,
  requestExpiry,
  requestStillMatches,
  senderMayRequest,
  sortPermissions,
  withPermission
} from '@bsv/expo-wallet-toolbox/core/peerpay/paymentRequests'
import {
  findRequest,
  forgetRequest,
  getRequestsState,
  loadRequests,
  resetRequestsStore
} from '@bsv/expo-wallet-toolbox/core/peerpay/requestsStore'
import { cleanPeerPayNote, validatePeerPayURI, PEERPAY_NOTE_MAX } from '@bsv/expo-wallet-toolbox/core/parsePeerPayURI'
import { peerPayLinkFor } from '@bsv/expo-wallet-toolbox/core/pay/rails/handle'
import { bitcoinLinkNote, classifyRecipientInput, classifyScan } from '@bsv/expo-wallet-toolbox/core/pay/rails'

const KEY = '0279be667ef9dcbbac55a06295ce870b07029bfcdb2dce28d959f2815b16f81798'
const OTHER = '02c6047f9441ed7d6d3045406e95c07cd85c778e4b8cef3ca7abac09b95c709ee5'
const ADDRESS = '1BgGZ9tcN4rm9KBzDn7KprQz87SZ26SAMH'
const NOW = 1_800_000_000_000
const HOUR = 3_600_000

const raw = (over: Record<string, unknown> = {}) => ({
  messageId: 'm1',
  sender: KEY,
  requestId: 'r1',
  amount: 500,
  description: 'Lunch',
  expiresAt: NOW + 3 * HOUR,
  ...over
})

describe('parseIncomingRequests', () => {
  it('keeps well-formed requests, soonest to expire first, once each', () => {
    const list = parseIncomingRequests([
      raw({ messageId: 'late', expiresAt: NOW + 10 * HOUR }),
      raw({ messageId: 'soon', expiresAt: NOW + HOUR }),
      raw({ messageId: 'soon', expiresAt: NOW + HOUR })
    ])
    expect(list.map(r => r.messageId)).toEqual(['soon', 'late'])
  })

  it('drops anything half-read', () => {
    expect(
      parseIncomingRequests([
        raw({ sender: 'not-a-key' }),
        raw({ amount: 0 }),
        raw({ amount: 1.5 }),
        raw({ amount: '500' }),
        raw({ expiresAt: undefined }),
        raw({ requestId: '' }),
        raw({ messageId: undefined }),
        null,
        'x'
      ])
    ).toEqual([])
    expect(parseIncomingRequests(undefined)).toEqual([])
  })

  it('lowercases the sender, accepts numeric message ids and makes the description one line', () => {
    const [r] = parseIncomingRequests([
      raw({ sender: KEY.toUpperCase().replace('0X', '0x'), messageId: 42, description: ' Rent\n‮June ' })
    ])
    expect(r.sender).toBe(KEY)
    expect(r.messageId).toBe('42')
    expect(r.description).toBe('Rent June')
  })

  it('keeps expired requests (shown as expired), and they cannot be paid', () => {
    const [r] = parseIncomingRequests([raw({ expiresAt: NOW - 1 })])
    expect(isRequestExpired(r, NOW)).toBe(true)
    expect(isRequestPayable(r, NOW)).toBe(false)
    expect(isRequestPayable(raw(), NOW)).toBe(true)
  })
})

describe('expiry', () => {
  it('rounds minutes up under an hour, hours under two days, then days', () => {
    expect(expiryParts(NOW + 30_000, NOW)).toEqual({ expired: false, value: 1, unit: 'minute' })
    expect(expiryParts(NOW + 58 * 60_000 + 1, NOW)).toEqual({ expired: false, value: 59, unit: 'minute' })
    expect(expiryParts(NOW + 59 * 60_000 + 1, NOW)).toEqual({ expired: false, value: 1, unit: 'hour' })
    expect(expiryParts(NOW + 3 * HOUR, NOW)).toEqual({ expired: false, value: 3, unit: 'hour' })
    expect(expiryParts(NOW + 47 * HOUR, NOW)).toEqual({ expired: false, value: 47, unit: 'hour' })
    expect(expiryParts(NOW + 72 * HOUR, NOW)).toEqual({ expired: false, value: 3, unit: 'day' })
    expect(expiryParts(NOW, NOW).expired).toBe(true)
    expect(expiryParts(NaN, NOW).expired).toBe(true)
  })

  it('says when, and calls attention under an hour', () => {
    expect(requestExpiry(NOW + 3 * HOUR, NOW, 'en')).toEqual({ expired: false, soon: false, when: 'in 3 hours' })
    expect(requestExpiry(NOW + 20 * 60_000, NOW, 'en')).toEqual({ expired: false, soon: true, when: 'in 20 minutes' })
    expect(requestExpiry(NOW - 1, NOW, 'en')).toEqual({ expired: true, soon: false, when: '' })
    // an unknown locale falls back rather than throwing
    expect(requestExpiry(NOW + 3 * HOUR, NOW, 'not a locale!').when).toMatch(/3/)
  })
})

describe('paying and declining', () => {
  const reviewed = parseIncomingRequests([raw()])[0]

  it('pays only the request that was reviewed, unexpired', () => {
    expect(requestStillMatches(reviewed, reviewed, NOW)).toBe(true)
    expect(requestStillMatches(undefined, reviewed, NOW)).toBe(false)
    expect(requestStillMatches({ ...reviewed, amount: 501 }, reviewed, NOW)).toBe(false)
    expect(requestStillMatches({ ...reviewed, requestId: 'other' }, reviewed, NOW)).toBe(false)
    expect(requestStillMatches({ ...reviewed, sender: OTHER }, reviewed, NOW)).toBe(false)
    expect(requestStillMatches(reviewed, reviewed, reviewed.expiresAt)).toBe(false)
  })

  it('answers a paid request as desktop does', () => {
    expect(JSON.parse(paidResponseBody(reviewed, 500))).toEqual({ requestId: 'r1', status: 'paid', amountPaid: 500 })
  })

  it("cleans a decline's note, and sends none when it's empty", () => {
    expect(cleanDeclineNote('  ')).toBeUndefined()
    expect(cleanDeclineNote(undefined)).toBeUndefined()
    expect(cleanDeclineNote(' Paid\nyou in cash ')).toBe('Paid you in cash')
    expect(Array.from(cleanDeclineNote('x'.repeat(400))!)).toHaveLength(DECLINE_NOTE_MAX)
  })
})

describe('who may send requests', () => {
  it('sets one person allowed or blocked, newest first, case-insensitively', () => {
    let rows = withPermission([], KEY, true)
    rows = withPermission(rows, OTHER, false)
    rows = withPermission(rows, KEY.toUpperCase().replace('0X', '0x'), false)
    expect(rows).toEqual([
      { identityKey: KEY, allowed: false },
      { identityKey: OTHER, allowed: false }
    ])
    expect(permissionFor(rows, OTHER)?.allowed).toBe(false)
    expect(permissionFor(rows, null)).toBeUndefined()
  })

  it('lists allowed people first, then by name', () => {
    const rows = [
      { identityKey: 'a', allowed: false },
      { identityKey: 'b', allowed: true },
      { identityKey: 'c', allowed: true }
    ]
    const names: Record<string, string> = { b: 'Zoe', c: 'Amy' }
    expect(sortPermissions(rows, key => names[key] ?? '').map(r => r.identityKey)).toEqual(['c', 'b', 'a'])
  })

  it('reads and writes the box-wide default (no record means only people allowed)', () => {
    expect(anyoneFromBoxPermission(null)).toBe(false)
    expect(anyoneFromBoxPermission({ recipientFee: 0 })).toBe(true)
    expect(anyoneFromBoxPermission({ recipientFee: -1 })).toBe(false)
    expect(anyoneFromBoxPermission({ recipientFee: 10 })).toBe(false)
    expect(boxRecipientFee(true)).toBe(0)
    expect(boxRecipientFee(false)).toBe(-1)
  })

  it('blocked never reaches you, allowed always does, anyone else per the default', () => {
    const rows = [
      { identityKey: KEY, allowed: false },
      { identityKey: OTHER, allowed: true }
    ]
    expect(senderMayRequest(rows, true, KEY)).toBe(false)
    expect(senderMayRequest(rows, false, OTHER)).toBe(true)
    expect(senderMayRequest(rows, true, '03aa')).toBe(true)
    expect(senderMayRequest(rows, false, '03aa')).toBe(false)
  })
})

describe('the shared list', () => {
  beforeEach(() => resetRequestsStore())

  it('reads, shares a read in flight, and forgets a request once answered', async () => {
    const fetch = jest.fn(async () => [raw(), raw({ messageId: 'm2' })])
    const [a, b] = await Promise.all([loadRequests('w|main', fetch, 'down'), loadRequests('w|main', fetch, 'down')])
    expect(fetch).toHaveBeenCalledTimes(1)
    expect(a).toBe(b)
    expect(getRequestsState()).toMatchObject({ scope: 'w|main', loaded: true, available: true, error: '' })
    expect(findRequest('m2')?.amount).toBe(500)
    forgetRequest('m2')
    expect(findRequest('m2')).toBeUndefined()
    expect(getRequestsState().requests).toHaveLength(1)
  })

  it('keeps what it showed when a read fails, and says so', async () => {
    await loadRequests('w|main', async () => [raw()], 'down')
    const result = await loadRequests('w|main', async () => Promise.reject(new Error('')), 'down')
    expect(result).toBeNull()
    expect(getRequestsState()).toMatchObject({ error: 'down', loaded: true })
    expect(getRequestsState().requests).toHaveLength(1)
  })

  it('shows "not connected" without a message box, and never mixes wallets', async () => {
    await loadRequests('w|main', async () => [raw()], 'down')
    await loadRequests('other|main', async () => null, 'down')
    expect(getRequestsState()).toMatchObject({ scope: 'other|main', available: false, requests: [] })
  })
})

describe('payment link notes ("For: …")', () => {
  it('appends note last, and leaves links without one unchanged', () => {
    expect(peerPayLinkFor(KEY, 500)).toBe(`peerpay:${KEY}?sats=500`)
    expect(peerPayLinkFor(KEY, 500, 'https://mb.example', undefined, '  ')).toBe(
      `peerpay:${KEY}?sats=500&url=${encodeURIComponent('https://mb.example')}`
    )
    const link = peerPayLinkFor(KEY, 500, 'https://mb.example', undefined, 'Pizza & drinks')
    expect(link.endsWith('&note=Pizza%20%26%20drinks')).toBe(true)
  })

  it('reads the note back, and old links have none', () => {
    const link = peerPayLinkFor(KEY, 500, undefined, undefined, 'Pizza & drinks')
    expect(validatePeerPayURI(link)).toMatchObject({ identityKey: KEY, sats: 500, note: 'Pizza & drinks' })
    expect(validatePeerPayURI(`peerpay:${KEY}?sats=500`).note).toBeUndefined()
    expect(classifyRecipientInput(link)).toMatchObject({ kind: 'handle', note: 'Pizza & drinks' })
    expect(classifyScan(link)).toMatchObject({ kind: 'handle', note: 'Pizza & drinks' })
  })

  it('cleans a note: one line, no control or bidi-override characters, capped', () => {
    expect(cleanPeerPayNote('a‮bc\n d')).toBe('a bc d')
    expect(cleanPeerPayNote('   ')).toBeUndefined()
    expect(Array.from(cleanPeerPayNote('é'.repeat(500))!)).toHaveLength(PEERPAY_NOTE_MAX)
  })

  it("reads a bitcoin: link's message, else its label", () => {
    expect(bitcoinLinkNote(`bitcoin:${ADDRESS}?amount=0.1&message=Lunch%20money&label=Bob`)).toEqual({
      note: 'Lunch money'
    })
    expect(bitcoinLinkNote(`bitcoin:${ADDRESS}?label=Bob`)).toEqual({ note: 'Bob' })
    expect(bitcoinLinkNote(`bitcoin:${ADDRESS}`)).toEqual({})
    expect(bitcoinLinkNote(ADDRESS)).toEqual({})
    expect(classifyRecipientInput(`bitcoin:${ADDRESS}?message=Rent`)).toMatchObject({
      kind: 'address',
      address: ADDRESS,
      note: 'Rent'
    })
    expect(classifyScan(`bitcoin:${ADDRESS}?label=Rent`)).toMatchObject({ kind: 'address', note: 'Rent' })
    expect(classifyRecipientInput(ADDRESS)).not.toHaveProperty('note')
  })
})
