import { buildWidgetSnapshot, sameWidget, type WidgetSnapshotInput } from '@/utils/widgetSnapshot'

const labels = {
  balance: 'Available balance',
  pay: 'Pay',
  getPaid: 'Get paid',
  scan: 'Scan',
  locked: 'Wallet locked',
  lockedHint: 'Unlock to see your balance and pay',
  hidden: 'Balance hidden',
  empty: 'Open BSV Browser'
}

const base: WidgetSnapshotInput = {
  balance: 123456,
  currency: 'BSV',
  satoshisPerUSD: 2_000_000,
  hidden: false,
  locked: false,
  profileName: 'Main',
  profileColor: '#2f6fdb',
  labels,
  now: 1000
}

describe('widget snapshot', () => {
  it('shows the balance with the other unit', () => {
    const snap = buildWidgetSnapshot(base)
    expect(snap.state).toBe('balance')
    expect(snap.balanceSats).toBe(123456)
    expect(snap.balanceText).toMatch(/123,456/)
    expect(snap.secondaryText?.startsWith('≈ ')).toBe(true)
    expect(snap.fiatText).toMatch(/\$/)
    expect(snap.profileColor).toBe('#2F6FDB')
    expect(snap.updatedAt).toBe(1000)
    expect(snap.labels).toEqual(labels)
  })

  it('leads with money when the currency setting is a fiat', () => {
    const snap = buildWidgetSnapshot({ ...base, currency: 'USD' })
    expect(snap.balanceText).toMatch(/\$/)
    expect(snap.secondaryText).toMatch(/sats|BSV/)
  })

  it('falls back to sats with no rate, and has no money value', () => {
    const snap = buildWidgetSnapshot({ ...base, currency: 'USD', satoshisPerUSD: 0 })
    expect(snap.balanceText).toMatch(/123,456/)
    expect(snap.fiatText).toBeNull()
    expect(snap.secondaryText).toBeNull()
  })

  it('leaves every figure out when hidden', () => {
    const snap = buildWidgetSnapshot({ ...base, hidden: true })
    expect(snap.state).toBe('hidden')
    expect(snap.balanceSats).toBeNull()
    expect(snap.balanceText).toBeNull()
    expect(snap.secondaryText).toBeNull()
    expect(snap.fiatText).toBeNull()
    expect(JSON.stringify(snap)).not.toMatch(/123/)
  })

  it('locked wins over hidden and over the balance', () => {
    const snap = buildWidgetSnapshot({ ...base, hidden: true, locked: true })
    expect(snap.state).toBe('locked')
    expect(snap.balanceText).toBeNull()
    expect(JSON.stringify(snap)).not.toMatch(/123/)
  })

  it('is empty with no balance yet', () => {
    expect(buildWidgetSnapshot({ ...base, balance: null }).state).toBe('empty')
    expect(buildWidgetSnapshot({ ...base, balance: 1.5 }).state).toBe('empty')
  })

  it('cleans the profile name and colour', () => {
    const snap = buildWidgetSnapshot({ ...base, profileName: `  ${'x'.repeat(80)} `, profileColor: 'red' })
    expect(snap.profileName.length).toBe(48)
    expect(snap.profileColor).toBe('#808080')
  })

  it('compares snapshots without their time', () => {
    const a = buildWidgetSnapshot(base)
    expect(sameWidget(a, buildWidgetSnapshot({ ...base, now: 99 }))).toBe(true)
    expect(sameWidget(a, buildWidgetSnapshot({ ...base, hidden: true }))).toBe(false)
    expect(sameWidget(null, a)).toBe(false)
  })
})
