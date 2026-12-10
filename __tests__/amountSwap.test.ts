import {
  canSwapAmount,
  defaultAmountUnit,
  satsToFiatText,
  swapAmountText,
  swapFiatCurrency
} from '@bsv/expo-wallet-toolbox/core/amountSwap'
import { parseDisplayToSatoshis } from '@bsv/expo-wallet-toolbox/core/amountFormatHelpers'

// 1 USD = 2,000 sats; 1 USD = 0.5 EUR, so 1 EUR = 4,000 sats.
const PER_USD = 2000
const FX = { EUR: 0.5, JPY: 150 }

describe('the sats/money swap beside the amount', () => {
  it('swaps a sats wallet to dollars, and a money wallet to its own money', () => {
    expect(swapFiatCurrency('BSV')).toBe('USD')
    expect(swapFiatCurrency('EUR')).toBe('EUR')
    expect(defaultAmountUnit('BSV')).toBe('sats')
    expect(defaultAmountUnit('EUR')).toBe('fiat')
  })

  it('converts the typed amount when swapping to money', () => {
    expect(swapAmountText('5000', 'fiat', 'USD', PER_USD, FX, 2)).toBe('2.5')
    expect(swapAmountText('4000', 'fiat', 'EUR', PER_USD, FX, 2)).toBe('1')
    expect(swapAmountText('3333', 'fiat', 'USD', PER_USD, FX, 2)).toBe('1.67')
    // A currency with no fraction digits rounds to a whole figure.
    expect(swapAmountText('2000', 'fiat', 'JPY', PER_USD, FX, 0)).toBe('150')
  })

  it('shows the whole sats when swapping back', () => {
    expect(swapAmountText('2500', 'sats', 'USD', PER_USD, FX)).toBe('2500')
  })

  it('round-trips: money typed, swapped to sats, swapped back', () => {
    const sats = parseDisplayToSatoshis('12.5', 'USD', PER_USD, FX)
    expect(sats).toBe(25000)
    expect(swapAmountText(String(sats), 'sats', 'USD', PER_USD, FX)).toBe('25000')
    expect(swapAmountText(String(sats), 'fiat', 'USD', PER_USD, FX, 2)).toBe('12.5')
  })

  it('shows nothing for nothing, and needs a rate to swap', () => {
    expect(swapAmountText('', 'fiat', 'USD', PER_USD, FX, 2)).toBe('')
    expect(swapAmountText('0', 'sats', 'USD', PER_USD, FX)).toBe('')
    expect(satsToFiatText(1000, 'USD', 0, FX, 2)).toBe('')
    expect(canSwapAmount('USD', 0)).toBe(false)
    expect(canSwapAmount('EUR', PER_USD, {})).toBe(false)
    expect(canSwapAmount('EUR', PER_USD, FX)).toBe(true)
  })
})
