/**
 * Sites with wallet access, as a screen: reached from the wallet's Settings tab and its
 * security check-up. The Browser's settings show the same list in a sheet.
 */
import React from 'react'
import { StyleSheet, View } from 'react-native'
import { router } from 'expo-router'
import { useTranslation } from 'react-i18next'
import { useSafeAreaInsets } from 'react-native-safe-area-context'
import { useTheme } from '@bsv/expo-wallet-toolbox/core/theme/ThemeContext'
import { spacing } from '@bsv/expo-wallet-toolbox/core/theme/tokens'
import { WalletAccessList } from '@/components/browser/WalletAccess'
import { useHeaderScroll } from '@bsv/expo-wallet-toolbox/ui/components/ui/ScreenHeader'
import { WalletScreenHeader } from '@/components/wallet/WalletScreenHeader'

export default function WalletAccessScreen() {
  const { t } = useTranslation()
  const { scrolled, onScroll } = useHeaderScroll()
  const { colors } = useTheme()
  const insets = useSafeAreaInsets()
  return (
    <View style={[styles.container, { backgroundColor: colors.backgroundSecondary, paddingTop: insets.top }]}>
      <WalletScreenHeader title={t('checkup_wallet_access')} scrolled={scrolled} />
      <View style={[styles.body, { paddingBottom: insets.bottom }]}>
        <WalletAccessList
          onOpenSite={host => router.push({ pathname: '/wallet-access-site', params: { host } })}
          onOpenBlockedApps={() => router.push('/blocked-apps' as never)}
          onScroll={onScroll}
        />
      </View>
    </View>
  )
}

const styles = StyleSheet.create({
  container: { flex: 1 },
  body: { flex: 1, paddingTop: spacing.lg }
})
