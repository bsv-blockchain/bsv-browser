import React from 'react'
import { router } from 'expo-router'
import { WalletHomeScreen } from '@bsv/expo-wallet-toolbox/ui'
import { BackToBrowserButton } from '@/components/wallet/BackToBrowserButton'
import { WALLET_TAB_PATHS } from '@/components/wallet/walletTabs'

/**
 * The Wallet tab: balance, Pay / Get paid, anything that needs attention, and a short
 * "Recent activity" whose "See all" opens the Activity tab.
 */
export default function WalletTab() {
  return (
    <WalletHomeScreen
      variant="home"
      topLeft={<BackToBrowserButton />}
      onSeeAllActivity={() => router.navigate(WALLET_TAB_PATHS.activity)}
    />
  )
}
