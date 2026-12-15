/** Amounts written the way the rest of the app writes them: in the person's display unit (BSV, sats or a fiat currency). */
import { useCallback, useContext } from 'react'
import { ExchangeRateContext } from '@bsv/expo-wallet-toolbox/core/context/ExchangeRateContext'
import { useWallet } from '@bsv/expo-wallet-toolbox/core/context/WalletContext'
import { fiatFractionDigits, formatAmount } from '@bsv/expo-wallet-toolbox/core/amountFormatHelpers'
import { getNumberLocale } from '@bsv/expo-wallet-toolbox/core/numberFormat'

/** A satoshi amount in the person's display unit. */
export function useAmountText(): (sats: number) => string {
  const { settings } = useWallet()
  const { satoshisPerUSD, usdToFiat } = useContext(ExchangeRateContext)
  const currency = settings?.currency || 'BSV'
  return useCallback((sats: number) => formatAmount(sats, currency, satoshisPerUSD, { abbreviate: true, usdToFiat }), [currency, satoshisPerUSD, usdToFiat])
}

/** The short symbols the app prints (as its amount formatting does), whatever the locale would. */
const SYMBOL: Record<string, string> = { USD: '$', AUD: '$', CAD: '$', NZD: '$', BRL: 'R$', EUR: '€', GBP: '£', JPY: '¥', CNY: '¥', INR: '₹', RUB: '₽', PLN: 'zł', IDR: 'Rp' }

/**
 * A fiat amount someone typed ("$2.18", "€5"), formatted as the app formats fiat: its short symbol, the
 * number locale's separators and the currency's decimals. Undefined for a currency it can't format.
 */
export function fiatText(fiat: { currency: string; value: number }): string | undefined {
  if (!Number.isFinite(fiat.value) || fiat.value < 0 || !/^[A-Z]{3}$/.test(fiat.currency)) return undefined
  try {
    const digits = fiat.value % 1 ? fiatFractionDigits(fiat.currency) : 0
    const parts = new Intl.NumberFormat(getNumberLocale(), { style: 'currency', currency: fiat.currency, currencyDisplay: 'narrowSymbol', minimumFractionDigits: digits, maximumFractionDigits: Math.max(digits, 2) }).formatToParts(fiat.value)
    return parts.map(p => (p.type === 'currency' && SYMBOL[fiat.currency] ? SYMBOL[fiat.currency] : p.value)).join('')
  } catch {
    return undefined
  }
}

/**
 * An amount that may have been typed in fiat: the fiat as typed with the satoshis it was worth in the
 * person's display unit beside it ("$2.18 (1,234 sats)"), or just the display unit. When the display
 * unit is that same currency, the typed figure alone.
 */
export function useTypedAmountText(): (sats: number, fiat?: { currency: string; value: number }) => string {
  const amountText = useAmountText()
  const { settings } = useWallet()
  const unit = settings?.currency || 'BSV'
  return useCallback(
    (sats: number, fiat?: { currency: string; value: number }) => {
      const typed = fiat ? fiatText(fiat) : undefined
      if (!typed) return amountText(sats)
      return fiat!.currency === unit ? typed : `${typed} (${amountText(sats)})`
    },
    [amountText, unit]
  )
}
