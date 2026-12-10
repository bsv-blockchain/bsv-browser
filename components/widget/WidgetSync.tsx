/**
 * Keeps the home-screen widget in step with the app: after each fresh balance read Home keeps
 * (toolbox core/walletOverviewCache.ts → subscribeOverviewWritten), and whenever Hide balance,
 * the lock, the profile, the currency or the language changes, it writes a small snapshot
 * (utils/widgetSnapshot.ts) through modules/widget-bridge, which redraws the widget.
 *
 * Locked: with app lock on, the widget says "Wallet locked" whenever the app is not open and
 * unlocked in front of you (the widget is only ever seen from the home screen), so the balance
 * never sits on the home screen of a phone whose wallet is meant to be locked.
 *
 * Renders nothing.
 */
import { useContext, useEffect, useRef, useState } from 'react'
import { AppState } from 'react-native'
import { observer } from 'mobx-react-lite'
import { useTranslation } from 'react-i18next'
import { useWallet } from '@bsv/expo-wallet-toolbox/core/context/WalletContext'
import { ExchangeRateContext } from '@bsv/expo-wallet-toolbox/core/context/ExchangeRateContext'
import { useHideBalance } from '@bsv/expo-wallet-toolbox/core/hideBalance'
import { profileColorOf, useProfiles } from '@bsv/expo-wallet-toolbox/core/profiles/profileStore'
import { PROFILE_COLORS } from '@bsv/expo-wallet-toolbox/core/profiles/profileColors'
import { profileLabel } from '@bsv/expo-wallet-toolbox/core/profiles/profileLabel'
import { subscribeOverviewWritten, type OverviewWritten } from '@bsv/expo-wallet-toolbox/core/walletOverviewCache'
import securityStore from '@/stores/securityStore'
import { buildWidgetSnapshot, sameWidget, type WidgetSnapshot } from '@/utils/widgetSnapshot'
import { isWidgetBridgeAvailable, setWidgetSnapshot } from '@/modules/widget-bridge'

const NETWORK_LABEL_KEYS: Record<string, string> = { test: 'testnet', teratest: 'teratest', scaletest: 'scaletest' }
const WRITE_DELAY_MS = 300

export const WidgetSync = observer(function WidgetSync() {
  const { t, i18n } = useTranslation()
  const { settings, selectedNetwork } = useWallet()
  const { satoshisPerUSD, usdToFiat } = useContext(ExchangeRateContext)
  const profiles = useProfiles()
  const [hidden] = useHideBalance()
  const [overview, setOverview] = useState<OverviewWritten | null>(null)
  const [away, setAway] = useState(AppState.currentState === 'background')
  const written = useRef<WidgetSnapshot | null>(null)
  const writtenProfile = useRef<number | null>(null)

  useEffect(() => subscribeOverviewWritten(setOverview), [])
  useEffect(() => {
    // 'inactive' (Control Centre, the app switcher) still counts as here; leaving is 'background'.
    const sub = AppState.addEventListener('change', next => setAway(next === 'background'))
    return () => sub.remove()
  }, [])

  const active = profiles.active
  const record = profiles.profiles[active]
  const currency = settings?.currency || 'BSV'
  const loaded = securityStore.loaded
  const locked = securityStore.appLockEnabled && (securityStore.locked || away)
  const balance =
    overview && (overview.profileIndex ?? 0) === active && overview.chain === selectedNetwork ? overview.balance : null

  useEffect(() => {
    if (!loaded || !isWidgetBridgeAvailable()) return
    // Nothing new to say yet on a cold start: keep what the widget already shows until the
    // balance is read, the app locks, the wallet is gone, or another profile is opened.
    const profileChanged = writtenProfile.current !== null && writtenProfile.current !== active
    if (balance === null && !locked && record?.identityKey && !profileChanged) return
    const timer = setTimeout(() => {
      const next = buildWidgetSnapshot({
        balance: record?.identityKey ? balance : null,
        currency,
        satoshisPerUSD,
        usdToFiat,
        hidden,
        locked,
        profileName: profileLabel(record ?? { index: active }, t),
        profileColor: PROFILE_COLORS[profileColorOf(record)],
        networkLabel: selectedNetwork !== 'main' && NETWORK_LABEL_KEYS[selectedNetwork] ? t(NETWORK_LABEL_KEYS[selectedNetwork]) : null,
        labels: {
          balance: t('home_available_balance'),
          pay: t('pay_direction_pay'),
          getPaid: t('pay_direction_receive'),
          scan: t('home_tile_scan'),
          locked: t('widget_locked'),
          lockedHint: t('widget_locked_hint'),
          hidden: t('widget_balance_hidden'),
          empty: t('widget_open')
        }
      })
      if (sameWidget(written.current, next)) return
      written.current = next
      writtenProfile.current = active
      void setWidgetSnapshot(JSON.stringify(next))
    }, locked ? 0 : WRITE_DELAY_MS) // leaving the app: write before iOS suspends JS
    return () => clearTimeout(timer)
  }, [
    loaded,
    balance,
    locked,
    hidden,
    active,
    record,
    currency,
    satoshisPerUSD,
    usdToFiat,
    selectedNetwork,
    t,
    i18n.language
  ])

  return null
})
