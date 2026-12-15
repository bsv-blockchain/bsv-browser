import React, { useMemo } from 'react'
import { router } from 'expo-router'
import { observer } from 'mobx-react-lite'
import { WalletHomeScreen } from '@bsv/expo-wallet-toolbox/ui'
import { BackToBrowserButton } from '@/components/wallet/BackToBrowserButton'
import { WALLET_TAB_PATHS } from '@/components/wallet/walletTabs'
import { TryOutCard, useTryOutChipLabel } from '@/components/tryout/TryOutCard'
import { CollectiblesEntry } from '@/components/wallet/CollectiblesEntry'

/**
 * The Wallet tab: balance, Pay / Get paid, anything that needs attention, and a short
 * "Recent activity" whose "See all" opens the Activity tab. A try-out wallet also gets its
 * chip beside the profile and the try-out card under the balance (components/tryout). Collectibles
 * is a row here (CollectiblesEntry), not a tab.
 */
function WalletTab() {
  const chip = useTryOutChipLabel()
  // one element for the screen's life, so the balance card's memo isn't redone on every render
  const slot = useMemo(() => <><TryOutCard /><CollectiblesEntry /></>, [])
  return (
    <WalletHomeScreen
      variant="home"
      topLeft={<BackToBrowserButton />}
      onSeeAllActivity={() => router.navigate(WALLET_TAB_PATHS.activity)}
      balanceChip={chip}
      homeSlot={slot}
    />
  )
}

export default observer(WalletTab)
