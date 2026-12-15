import { useCallback, useContext, useEffect, useState } from 'react'
import AsyncStorage from '@react-native-async-storage/async-storage'
import { useTranslation } from 'react-i18next'
import { AUTO_APPROVE_STORAGE_KEY, DEFAULT_AUTO_APPROVE_THRESHOLD } from '@bsv/expo-wallet-toolbox/core/constants'
import { profileScopedKey } from '@bsv/expo-wallet-toolbox/core/profiles/profileStore'
import { useWallet } from '@bsv/expo-wallet-toolbox/core/context/WalletContext'
import { ExchangeRateContext } from '@bsv/expo-wallet-toolbox/core/context/ExchangeRateContext'
import { formatAmount } from '@bsv/expo-wallet-toolbox/core/amountFormatHelpers'
import { showActionMenu } from '@/components/browser/ActionMenu'

/**
 * Automatic payments: how much a connected site may pay without asking, per profile. The same
 * stored value the wallet reads on every payment request (WalletContext) and the Advanced screen
 * edits, so a change here takes effect at once. Chosen from a short list in place (Settings and the
 * security check-up), not three steps into Advanced.
 */
export const AUTO_PAY_CHOICES = [0, 100, 1_000, 10_000, 100_000, 1_000_000]

const listeners = new Set<() => void>()

/** Told whenever the amount changes here, so every place showing it reads it again */
export function onAutoPayChange(listener: () => void): () => void {
  listeners.add(listener)
  return () => listeners.delete(listener)
}

export async function readAutoPay(): Promise<number> {
  const stored = await AsyncStorage.getItem(profileScopedKey(AUTO_APPROVE_STORAGE_KEY))
  return stored !== null ? Number(stored) || 0 : DEFAULT_AUTO_APPROVE_THRESHOLD
}

async function writeAutoPay(sats: number) {
  await AsyncStorage.setItem(profileScopedKey(AUTO_APPROVE_STORAGE_KEY), String(sats))
  listeners.forEach(listener => listener())
}

/** The amount for the open profile (null until read), its description, and the chooser */
export function useAutoPay() {
  const { t, i18n } = useTranslation()
  const { activeProfile, settings } = useWallet()
  const { satoshisPerUSD, usdToFiat = {} } = useContext(ExchangeRateContext)
  const currency = settings?.currency || 'BSV'
  const [sats, setSats] = useState<number | null>(null)

  useEffect(() => {
    let cancelled = false
    const read = () =>
      void readAutoPay().then(value => {
        if (!cancelled) setSats(value)
      })
    read()
    const off = onAutoPayChange(read)
    return () => {
      cancelled = true
      off()
    }
  }, [activeProfile])

  const satsText = (value: number) => value.toLocaleString(i18n.language)
  /** "1,000 sats", with the display currency beside it when that's money */
  const optionLabel = useCallback(
    (value: number) => {
      const inSats = t('checkup_auto_pay_amount', { amount: satsText(value) })
      if (currency === 'BSV' || currency === 'SATS' || !satoshisPerUSD) return inSats
      return `${inSats} · ${formatAmount(value, currency, satoshisPerUSD, { usdToFiat })}`
    },
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [t, currency, satoshisPerUSD, usdToFiat, i18n.language]
  )

  const description =
    sats === null ? undefined : sats > 0 ? t('checkup_auto_pay_on', { amount: satsText(sats) }) : t('checkup_auto_pay_off')

  const choose = useCallback(() => {
    const current = sats ?? DEFAULT_AUTO_APPROVE_THRESHOLD
    // an amount set by hand on the Advanced screen stays on the list
    const values = AUTO_PAY_CHOICES.includes(current) ? AUTO_PAY_CHOICES : [...AUTO_PAY_CHOICES, current].sort((a, b) => a - b)
    showActionMenu({
      title: t('checkup_auto_pay'),
      subtitle: t('wset_auto_pay_hint'),
      actions: values.map(value => ({
        key: String(value),
        label: value === 0 ? t('checkup_auto_pay_off') : optionLabel(value),
        icon: value === current ? 'checkmark' : value === 0 ? 'hand-left-outline' : 'flash-outline',
        onPress: () => {
          setSats(value)
          void writeAutoPay(value)
        }
      }))
    })
  }, [sats, t, optionLabel])

  return { sats, description, choose }
}
