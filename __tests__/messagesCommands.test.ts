import i18next from 'i18next'
import { channelsResources } from '@/context/i18n/channelsTranslations'
import {
  amountLine,
  commandHint,
  commandPreview,
  DEFAULT_TIP_SATS,
  helpSections,
  helpTopic,
  lookAlikeKey,
  nameCollisions,
  nextArgument,
  payParams,
  paymentConfirmed,
  paymentHead,
  recipientLabel,
  requestStatus,
  resolveRecipient,
  satsPerUnit,
  splitSuggestions,
  workingLinks
} from '@/components/wallet/messages/commandModel'
import { loadSatsPerUnit, MAX_BSV_AGE_MS, type RateDeps } from '@/components/wallet/messages/rateLoader'
import { parseCommand, readInput, satsOf, suggestVerbs } from '@/components/wallet/messages/core/commands'

const A = '02' + 'a'.repeat(64)
const B = '03' + 'b'.repeat(64)
const ctx = { people: [{ person: A, name: 'Alice' }, { person: B, name: 'Bob Marley' }], contacts: [{ identityKey: B.toUpperCase().replace(/^03/, '03'), name: 'Carol' }] }

describe('recipients are matched exactly, never guessed', () => {
  it('reads a picked mention, an identifier, @Name of someone here, and a contact', () => {
    expect(resolveRecipient(`<@${A}>`, ctx)).toBe(A)
    expect(resolveRecipient(B, ctx)).toBe(B)
    expect(resolveRecipient('@alice', ctx)).toBe(A)
    expect(resolveRecipient('Carol', ctx)).toBe(B)
    expect(resolveRecipient('Alice', ctx)).toBe(A)
  })
  it('refuses near matches and ambiguity', () => {
    expect(resolveRecipient('@Ali', ctx)).toBeUndefined()
    expect(resolveRecipient('@Bob', ctx)).toBeUndefined()
    expect(resolveRecipient('@', ctx)).toBeUndefined()
    const twins = { people: [{ person: A, name: 'Sam' }, { person: B, name: 'Sam' }], contacts: [] }
    expect(resolveRecipient('@Sam', twins)).toBeUndefined()
    expect(resolveRecipient('Sam', twins)).toBeUndefined()
    // two chat people share a name: a contact with it doesn't break the tie
    const withContact = { people: twins.people, contacts: [{ identityKey: B, name: 'Sam' }] }
    expect(resolveRecipient('@Sam', withContact)).toBeUndefined()
    // a member and a different contact with one name is ambiguous too
    expect(resolveRecipient('@Alice', { people: [{ person: A, name: 'Alice' }], contacts: [{ identityKey: B, name: 'Alice' }] })).toBeUndefined()
  })
  it('writes the recipient as @Name', () => {
    expect(recipientLabel('Bob  Marley')).toBe('@Bob Marley')
  })
})

describe('rates and the command line', () => {
  const rate = { satoshisPerUSD: 2000, usdToFiat: { AUD: 1.5, EUR: 0.9 } }
  it('converts fiat at the app rate and refuses a currency it has no rate for', () => {
    expect(satsPerUnit('USD', rate)).toBe(2000)
    expect(satsPerUnit('AUD', rate)).toBeCloseTo(2000 / 1.5)
    expect(satsPerUnit('XYZ', rate)).toBeUndefined()
    expect(satsPerUnit('USD', { satoshisPerUSD: 0, usdToFiat: {} })).toBeUndefined()
    const parsed = parseCommand({ verb: 'pay', rest: `<@${A}> $2.18 lunch` }, t => resolveRecipient(t, ctx))
    if ('error' in parsed || parsed.verb !== 'pay') throw new Error('expected a pay command')
    expect(satsOf(parsed.amount, c => satsPerUnit(c, rate))).toBe(4360)
    expect(satsOf({ fiat: { currency: 'XYZ', value: 1 } }, c => satsPerUnit(c, rate))).toBeUndefined()
  })
  it('shows both figures for fiat', () => {
    expect(amountLine({ sats: 1000 }, 1000)).toBe('1,000 sats')
    expect(amountLine({ fiat: { currency: 'USD', value: 2.18 } }, 4360)).toBe('$2.18 (4,360 sats)')
  })
  it('offers 100 sats for a tip', () => expect(DEFAULT_TIP_SATS).toBe(100))
})

describe('the rate a fiat command converts at', () => {
  const NOW = Date.parse('2026-06-01T12:00:00.000Z')
  const deps = (over: Partial<RateDeps> = {}): RateDeps => ({
    liveUsdPerBsv: async () => 50,
    cachedUsdPerBsv: async () => undefined,
    usdCross: async () => ({ rates: { AUD: 1.5 }, at: NOW - 1000 }),
    now: () => NOW,
    ...over
  })
  it('converts at the live price', async () => {
    expect(await loadSatsPerUnit('USD', deps())).toBeCloseTo(2_000_000)
    expect(await loadSatsPerUnit('AUD', deps())).toBeCloseTo(2_000_000 / 1.5)
  })
  it('uses the last price only while it is recent, never a stale one', async () => {
    const offline = { liveUsdPerBsv: async () => undefined }
    expect(await loadSatsPerUnit('USD', deps({ ...offline, cachedUsdPerBsv: async () => ({ usdPerBsv: 40, at: NOW - 1000 }) }))).toBeCloseTo(2_500_000)
    expect(await loadSatsPerUnit('USD', deps({ ...offline, cachedUsdPerBsv: async () => ({ usdPerBsv: 40, at: NOW - MAX_BSV_AGE_MS - 1 }) }))).toBeUndefined()
  })
  it('refuses with only the built-in fallback (no live price, nothing cached)', async () => {
    expect(await loadSatsPerUnit('USD', deps({ liveUsdPerBsv: async () => undefined }))).toBeUndefined()
    expect(await loadSatsPerUnit('USD', deps({ liveUsdPerBsv: async () => { throw new Error('offline') } }))).toBeUndefined()
  })
  it('refuses another currency without a fresh cross rate', async () => {
    expect(await loadSatsPerUnit('AUD', deps({ usdCross: async () => undefined }))).toBeUndefined()
    expect(await loadSatsPerUnit('AUD', deps({ usdCross: async () => ({ rates: { AUD: 1.5 }, at: NOW - 25 * 3600 * 1000 }) }))).toBeUndefined()
    expect(await loadSatsPerUnit('XYZ', deps())).toBeUndefined()
    // dollars don't need it
    expect(await loadSatsPerUnit('USD', deps({ usdCross: async () => undefined }))).toBeCloseTo(2_000_000)
  })
  it('refuses (rather than throws) when the saved cross rates have no table', async () => {
    expect(await loadSatsPerUnit('AUD', deps({ usdCross: async () => ({ rates: undefined as never, at: NOW }) }))).toBeUndefined()
    expect(await loadSatsPerUnit('AUD', deps({ usdCross: async () => ({ rates: null as never, at: NOW }) }))).toBeUndefined()
    expect(await loadSatsPerUnit('constructor', deps())).toBeUndefined()
  })
})

describe('the Pay screen is filled in', () => {
  it('passes the person and the amount', () => {
    expect(payParams(A, 1000)).toEqual({ identityKey: A, sats: '1000' })
    expect(payParams(A, 1000, '   ')).toEqual({ identityKey: A, sats: '1000' })
  })
  it('carries a memo as the payment link\'s note, for the review to show', () => {
    const p = payParams(A, 1000, 'lunch  today')
    expect(p.cell).toBe('pay-handle')
    expect(p.peerpay).toBe(`peerpay:${A}?sats=1000&note=lunch%20today`)
    expect(decodeURIComponent(payParams(A, 5, 'x'.repeat(300)).peerpay.split('note=')[1])).toHaveLength(120)
  })
})

describe('the composer hints', () => {
  it('lists verbs while typing the verb, what works here first', () => {
    expect(commandHint('/')).toEqual({ kind: 'verbs', prefix: '' })
    expect(commandHint('/pa')).toEqual({ kind: 'verbs', prefix: 'pa' })
    const { works, rest } = splitSuggestions(suggestVerbs(''))
    expect(works.map(v => v.verb)).toEqual(['pay', 'request', 'tip', 'cancel', 'whois', 'standing', 'help'])
    expect(rest.length).toBeGreaterThan(10)
    expect(rest.every(v => v.status !== 'run')).toBe(true)
  })
  it('hints the next argument after the verb', () => {
    expect(commandHint('/pay ')).toMatchObject({ kind: 'args', verb: 'pay', next: 0 })
    expect(commandHint('/pay @Alice ')).toMatchObject({ next: 1 })
    expect(commandHint('/pay @Alice 1000 sats ')).toMatchObject({ next: 2 })
    expect(commandHint('/pay @Alice $2.18 ')).toMatchObject({ next: 2 })
    expect(nextArgument('pay', '@Alice 10')).toBe(1)
  })
  it('hints nothing for chat, "//", or verbs BSV Browser does not run', () => {
    expect(commandHint('hello')).toBeUndefined()
    expect(commandHint('//pay')).toBeUndefined()
    expect(commandHint('/split ')).toBeUndefined()
    expect(commandHint('/standing ')).toBeUndefined()
  })
  it('sends "//" as a literal "/"', () => {
    expect(readInput('//pay me')).toEqual({ kind: 'chat', text: '/pay me' })
    expect(readInput('/usr/bin')).toEqual({ kind: 'chat', text: '/usr/bin' })
  })
})

describe('requests, previews and help', () => {
  it('has three statuses', () => {
    expect(requestStatus({})).toBe('waiting')
    expect(requestStatus({ paid: { message: 'x' } })).toBe('paid')
    expect(requestStatus({ cancelled: 'x' })).toBe('cancelled')
  })
  it('previews the command line, and "Asked for"', () => {
    const asked = (n: number) => `Asked for ${n}`
    expect(commandPreview({ kind: 'payment', body: '/pay @Alice 1,000 sats', payment: { verb: 'pay' } }, asked)).toBe('/pay @Alice 1,000 sats')
    expect(commandPreview({ kind: 'request', body: '', request: { sats: 1000 } }, asked)).toBe('Asked for 1000')
    expect(commandPreview({ kind: 'payment', body: 'Paid 5 sats', payment: {} }, asked)).toBeUndefined()
    expect(commandPreview({ kind: 'text', body: 'hi' }, asked)).toBeUndefined()
  })
  it('lists your working links only', () => {
    const now = '2026-06-01T00:00:00.000Z'
    const link = (over: Record<string, unknown>) => ({ h: 'h', by: A, ...over }) as never
    expect(workingLinks([link({}), link({ revoked: true }), link({ until: '2026-01-01T00:00:00.000Z' }), link({ by: B })], A, now)).toHaveLength(1)
  })
  it('puts what works first, then declined, then reserved, and finds a topic', () => {
    expect(helpSections().map(s => s.id)).toEqual(['run', 'declined', 'reserved'])
    expect(helpTopic('/pay')?.verb).toBe('pay')
    expect(helpTopic('PAY')?.verb).toBe('pay')
    expect(helpTopic('nope')).toBeUndefined()
  })
})

describe('payment cards others sent', () => {
  it('trusts your own, and others only once the wallet confirmed them', () => {
    expect(paymentConfirmed({ own: true })).toBe(true)
    expect(paymentConfirmed({ own: false, payment: { verified: true } })).toBe(true)
    expect(paymentConfirmed({ own: false, payment: {} })).toBe(false)
    expect(paymentConfirmed({ own: false })).toBe(false)
  })
  it('says "says they paid" until it is confirmed', () => {
    const me = A
    const to = (verified?: boolean) => ({ own: false, payment: { to: me, verified } })
    expect(paymentHead(to(true), me).key).toBe('msg_payment_paid_you')
    expect(paymentHead(to(false), me).key).toBe('msg_payment_says_paid_you')
    expect(paymentHead({ own: false, payment: { to: B, verified: true } }, me).key).toBe('msg_payment_paid_other')
    expect(paymentHead({ own: false, payment: { to: B } }, me).key).toBe('msg_payment_says_paid_third')
    expect(paymentHead({ own: true, payment: { to: B } }, me).key).toBe('msg_payment_you_paid')
  })
  it('has the "says they paid" and "Not confirmed" strings in every language', () => {
    for (const lang of Object.keys(channelsResources)) {
      for (const key of ['msg_payment_says_paid_you', 'msg_payment_says_paid_third', 'msg_payment_unconfirmed']) expect(channelsResources[lang][key]).toBeTruthy()
    }
    expect(channelsResources.en.msg_payment_says_paid_you).toBe('{{name}} says they paid you {{amount}}')
    expect(channelsResources.en.msg_payment_unconfirmed).toBe('Not confirmed by your wallet yet')
  })
})

describe('look-alike names', () => {
  it('treats case, spaces and look-alike letters as the same name', () => {
    expect(lookAlikeKey('Alice')).toBe(lookAlikeKey('ALICE'))
    expect(lookAlikeKey('Alice')).toBe(lookAlikeKey('Аlісе')) // Cyrillic А, і, е
    expect(lookAlikeKey('Alice')).toBe(lookAlikeKey('A l i c e'))
    expect(lookAlikeKey('Alice')).toBe(lookAlikeKey('Alicé'))
    expect(lookAlikeKey('Bob')).not.toBe(lookAlikeKey('Rob'))
    expect(lookAlikeKey('Bo0')).toBe(lookAlikeKey('Boo'))
  })
  it('marks only a self-chosen name that looks like a different person\'s', () => {
    const entries = [
      { person: A, name: 'Alice', chosen: false },
      { person: B, name: 'Аlice', chosen: true },
      { person: '02' + 'c'.repeat(64), name: 'Dave', chosen: true }
    ]
    expect([...nameCollisions(entries)]).toEqual([B])
  })
  it('does not mark the same person twice, or two honest names', () => {
    expect(nameCollisions([{ person: A, name: 'Alice', chosen: true }, { person: A, name: 'alice', chosen: false }]).size).toBe(0)
    expect(nameCollisions([{ person: A, name: 'Alice', chosen: true }, { person: B, name: 'Bob', chosen: true }]).size).toBe(0)
  })
})

describe('counts in every language form', () => {
  const make = async (lng: string) => {
    const i = i18next.createInstance()
    await i.init({ lng, fallbackLng: 'en', resources: Object.fromEntries(Object.entries(channelsResources).map(([l, r]) => [l, { translation: r }])), interpolation: { escapeValue: false } })
    return i
  }
  it('says "1 person" and "1 device"', async () => {
    const i = await make('en')
    expect(i.t('msg_people_count', { count: 1 })).toBe('1 person')
    expect(i.t('msg_people_count', { count: 3 })).toBe('3 people')
    expect(i.t('msg_devices_count', { count: 1 })).toBe('1 device')
    expect(i.t('msg_devices_count', { count: 2 })).toBe('2 devices')
  })
  it('uses other languages\' forms', async () => {
    expect((await make('ru')).t('msg_devices_count', { count: 2 })).toBe('2 устройства')
    expect((await make('ru')).t('msg_people_count', { count: 7 })).toBe('7 человек')
    expect((await make('pl')).t('msg_devices_count', { count: 1 })).toBe('1 urządzenie')
    expect((await make('ar')).t('msg_people_count', { count: 2 })).toBe('شخصان')
    expect((await make('fr')).t('msg_devices_count', { count: 1 })).toBe('1 appareil')
    expect((await make('zh')).t('msg_people_count', { count: 1 })).toBe('1 人')
  })
})
