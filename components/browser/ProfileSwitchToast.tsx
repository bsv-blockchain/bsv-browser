import { useEffect, useRef } from 'react'
import { usePathname } from 'expo-router'
import { useTranslation } from 'react-i18next'
import { useWallet } from '@bsv/expo-wallet-toolbox/core/context/WalletContext'
import { profileLabel } from '@bsv/expo-wallet-toolbox/core/profiles/profileLabel'
import { showToast } from '@bsv/expo-wallet-toolbox/ui/components/ui/Toast'

/**
 * "Now using <profile>" once the Browser is on screen again after a profile switch: connected
 * sites, payments and sign-ins all follow the profile, so the page you go back to is now using a
 * different one. Its own component, so the Browser screen doesn't re-render with the wallet.
 */
export function ProfileSwitchToast() {
  const { t } = useTranslation()
  const pathname = usePathname()
  const { activeProfile, profiles, walletBuilt } = useWallet()
  // The profile the Browser last showed; null until the wallet is first built (no toast at launch).
  const shown = useRef<number | null>(null)
  useEffect(() => {
    if (!walletBuilt) return
    if (shown.current === null) {
      shown.current = activeProfile
      return
    }
    if (pathname !== '/' || shown.current === activeProfile) return
    shown.current = activeProfile
    const name = profileLabel(profiles.find(p => p.index === activeProfile) ?? { index: activeProfile }, t)
    showToast(t('now_using_profile', { name }))
  }, [walletBuilt, activeProfile, pathname, profiles, t])
  return null
}
