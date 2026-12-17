import React, { useMemo, useState } from 'react'
import { useLocalSearchParams } from 'expo-router'
import { observer } from 'mobx-react-lite'
import { useTranslation } from 'react-i18next'
import { WalletHomeScreen } from '@bsv/expo-wallet-toolbox/ui'
import ProfileButton from '@bsv/expo-wallet-toolbox/ui/components/wallet/ProfileButton'
import { TryOutCard, useTryOutChipLabel } from '@/components/tryout/TryOutCard'
import { CollectiblesEntry } from '@/components/wallet/CollectiblesEntry'
import { HeaderIconButton } from '@bsv/expo-wallet-toolbox/ui/components/ui/ScreenHeader'
import { ScanCode } from '@/components/browser/ScanCode'
import { leaveWallet } from '@/components/wallet/BackToBrowserButton'
import tabStore from '@/stores/TabStore'

/**
 * The Activity tab: balance, Pay / Get paid, anything that needs attention, the Collectibles
 * row, then every payment with search, filters and CSV export. The scan button reads any code. A try-out wallet also gets its
 * chip beside the profile and the try-out card under the balance (components/tryout).
 * `?open=<txid>` (the browser's search) opens that payment's detail once it is listed.
 */
function ActivityTab() {
  const { t } = useTranslation()
  const chip = useTryOutChipLabel()
  const { open } = useLocalSearchParams<{ open?: string }>()
  // one element for the screen's life, so the balance card's memo isn't redone on every render
  const slot = useMemo(() => <><TryOutCard /><CollectiblesEntry /></>, [])
  // one tap to scan: a desktop sign-in code, a payment code, or a website (back in the browser)
  const [scanning, setScanning] = useState(false)
  return (
    <>
    <WalletHomeScreen
      variant="home"
      fullActivity
      topLeft={<ProfileButton />}
      // The area's name, as the Browser's Wallet button and menu call it; Activity is its tab
      headerTitle={t('wallet')}
      balanceChip={chip}
      homeSlot={slot}
      openTxid={typeof open === 'string' && open ? open : undefined}
      headerTrailing={<HeaderIconButton icon="scan-outline" onPress={() => setScanning(true)} accessibilityLabel={t('scan_qr')} testID="wallet-scan" />}
    />
    <ScanCode
      visible={scanning}
      onClose={() => setScanning(false)}
      onOpenUrl={url => {
        tabStore.newTab(url)
        leaveWallet()
      }}
    />
    </>
  )
}

export default observer(ActivityTab)
