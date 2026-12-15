/**
 * The security settings' controls (app lock, lock after, Face ID for payments and its
 * threshold, hide in app switcher), shared by the wallet's Settings tab, where they live,
 * and the Browser settings' search, which still finds and toggles them in place.
 * Read from and written to stores/securityStore.
 */
import { useTranslation } from 'react-i18next'
import { useLanguage } from '@bsv/expo-wallet-toolbox/core/i18n/translations'
import { showToast } from '@bsv/expo-wallet-toolbox/ui/components/ui/Toast'
import type { ChoiceOption } from '@bsv/expo-wallet-toolbox/ui/components/ui/ChoiceRow'
import securityStore from '@/stores/securityStore'
import { APP_LOCK_TIMEOUTS, type AppLockTimeout } from '@/utils/appLockTiming'
import { PAYMENT_AUTH_THRESHOLDS, isPaymentAuthThreshold } from '@/utils/paymentAuth'

export const APP_LOCK_TIMEOUT_LABELS: Record<AppLockTimeout, string> = {
  immediately: 'app_lock_immediately',
  '1m': 'app_lock_1m',
  '5m': 'app_lock_5m',
  '15m': 'app_lock_15m'
}

export interface Choice {
  value: string
  options: ChoiceOption<string>[]
  onChange: (key: string) => void
}

/** Call inside an observer component: the values read securityStore. */
export function useSecurityControls() {
  const { t } = useTranslation()
  const { currentLanguage } = useLanguage()

  const lockAfterChoice: Choice = {
    value: securityStore.appLockTimeout as string,
    options: APP_LOCK_TIMEOUTS.map(key => ({ key: key as string, label: t(APP_LOCK_TIMEOUT_LABELS[key]) })),
    onChange: (key: string) => securityStore.setAppLockTimeout(key as AppLockTimeout)
  }

  const setAppLock = async (on: boolean) => {
    if (!on) {
      // Turning it off needs the same check as turning it on, so someone holding the unlocked
      // phone can't switch it off. If the phone can no longer check (fingerprints removed), it
      // turns off without one, so it can never get stuck on.
      if ((await securityStore.checkAvailability()) === 'ok' && !(await securityStore.authenticate(t('app_lock_disable_prompt'))))
        return
      securityStore.disableAppLock()
      return
    }
    const result = await securityStore.enableAppLock(t('app_lock_enable_prompt'))
    if (result === 'unavailable') showToast(t('private_lock_unavailable'), { type: 'error' })
  }

  // Face ID for payments: on, off and asking less often all need an authentication first.
  const payAuthChoice: Choice = {
    value: String(securityStore.paymentAuthThresholdSats),
    options: PAYMENT_AUTH_THRESHOLDS.map(sats => ({
      key: String(sats),
      label:
        sats === 0 ? t('payment_auth_every') : t('payment_auth_amount', { amount: sats.toLocaleString(currentLanguage) })
    })),
    onChange: (key: string) => {
      const sats = Number(key)
      if (isPaymentAuthThreshold(sats)) void securityStore.setPaymentAuthThreshold(sats, t('payment_auth_change_prompt'))
    }
  }

  const setPaymentAuth = async (on: boolean) => {
    if (!on) {
      await securityStore.disablePaymentAuth(t('payment_auth_disable_prompt'))
      return
    }
    const result = await securityStore.enablePaymentAuth(t('payment_auth_enable_prompt'))
    if (result === 'unavailable') showToast(t('private_lock_unavailable'), { type: 'error' })
  }

  const setHideInAppSwitcher = (on: boolean) => securityStore.setHideInAppSwitcher(on)

  return { lockAfterChoice, payAuthChoice, setAppLock, setPaymentAuth, setHideInAppSwitcher }
}
