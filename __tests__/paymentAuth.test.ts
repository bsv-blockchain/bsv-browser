import {
  DEFAULT_PAYMENT_AUTH_THRESHOLD,
  PAYMENT_AUTH_THRESHOLDS,
  isPaymentAuthThreshold,
  requiresPaymentAuth
} from '@/utils/paymentAuth'
import { confirmPaymentAuth, setPaymentAuthGate } from '@bsv/expo-wallet-toolbox/ui/components/ui/paymentAuthGate'

describe('requiresPaymentAuth', () => {
  it('never asks when the setting is off', () => {
    expect(requiresPaymentAuth({ enabled: false, thresholdSats: 0, satoshis: 1_000_000 })).toBe(false)
  })

  it('asks at and over the threshold, not under it', () => {
    expect(requiresPaymentAuth({ enabled: true, thresholdSats: 10_000, satoshis: 9_999 })).toBe(false)
    expect(requiresPaymentAuth({ enabled: true, thresholdSats: 10_000, satoshis: 10_000 })).toBe(true)
    expect(requiresPaymentAuth({ enabled: true, thresholdSats: 10_000, satoshis: 10_001 })).toBe(true)
  })

  it('threshold 0 means every payment', () => {
    expect(requiresPaymentAuth({ enabled: true, thresholdSats: 0, satoshis: 1 })).toBe(true)
    expect(requiresPaymentAuth({ enabled: true, thresholdSats: 0, satoshis: 0 })).toBe(true)
  })

  it('treats an amount it cannot read as large', () => {
    expect(requiresPaymentAuth({ enabled: true, thresholdSats: 100_000, satoshis: NaN })).toBe(true)
  })
})

describe('thresholds', () => {
  it('offers the presets, with 10,000 sats by default', () => {
    expect(PAYMENT_AUTH_THRESHOLDS).toEqual([0, 1_000, 10_000, 100_000])
    expect(DEFAULT_PAYMENT_AUTH_THRESHOLD).toBe(10_000)
  })

  it('accepts only a preset when reading the saved value', () => {
    expect(isPaymentAuthThreshold(1_000)).toBe(true)
    expect(isPaymentAuthThreshold(0)).toBe(true)
    expect(isPaymentAuthThreshold(5_000)).toBe(false)
    expect(isPaymentAuthThreshold('1000')).toBe(false)
  })
})

describe('confirmPaymentAuth', () => {
  afterEach(() => setPaymentAuthGate(null))

  it('lets the payment through when no gate is registered', async () => {
    await expect(confirmPaymentAuth({ satoshis: 5, kind: 'send' })).resolves.toBe(true)
  })

  it('passes the gate its answer and arguments', async () => {
    const gate = jest.fn(async () => false)
    setPaymentAuthGate(gate)
    await expect(confirmPaymentAuth({ satoshis: 50_000, originator: 'shop.example', kind: 'site-payment' })).resolves.toBe(
      false
    )
    expect(gate).toHaveBeenCalledWith({ satoshis: 50_000, originator: 'shop.example', kind: 'site-payment' })
  })

  it('treats a gate that throws as a refusal', async () => {
    setPaymentAuthGate(async () => {
      throw new Error('boom')
    })
    await expect(confirmPaymentAuth({ satoshis: 1, kind: 'send' })).resolves.toBe(false)
  })
})
