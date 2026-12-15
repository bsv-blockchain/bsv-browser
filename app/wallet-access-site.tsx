/** One site's standing wallet grants, each revocable (pushed from /wallet-access with ?host=). */
import React from 'react'
import { StyleSheet, View } from 'react-native'
import { router, useLocalSearchParams } from 'expo-router'
import { useTranslation } from 'react-i18next'
import { useSafeAreaInsets } from 'react-native-safe-area-context'
import { useTheme } from '@bsv/expo-wallet-toolbox/core/theme/ThemeContext'
import { spacing } from '@bsv/expo-wallet-toolbox/core/theme/tokens'
import { WalletAccessSite } from '@/components/browser/WalletAccess'
import { useHeaderScroll } from '@bsv/expo-wallet-toolbox/ui/components/ui/ScreenHeader'
import { WalletScreenHeader } from '@/components/wallet/WalletScreenHeader'

export default function WalletAccessSiteScreen() {
  const { t } = useTranslation()
  const { scrolled, onScroll } = useHeaderScroll()
  const { colors } = useTheme()
  const insets = useSafeAreaInsets()
  const { host } = useLocalSearchParams<{ host?: string }>()
  return (
    <View style={[styles.container, { backgroundColor: colors.backgroundSecondary, paddingTop: insets.top }]}>
      <WalletScreenHeader title={t('checkup_wallet_access')} scrolled={scrolled} />
      <View style={[styles.body, { paddingBottom: insets.bottom }]}>
        <WalletAccessSite host={String(host ?? '')} onEmptied={() => router.back()} onScroll={onScroll} />
      </View>
    </View>
  )
}

const styles = StyleSheet.create({
  container: { flex: 1 },
  body: { flex: 1, paddingTop: spacing.lg }
})
