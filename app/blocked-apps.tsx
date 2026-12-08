/** Blocked apps, as a screen: reached from the wallet's Settings tab and its app permissions page. */
import React from 'react'
import { StyleSheet, View } from 'react-native'
import { useTranslation } from 'react-i18next'
import { useSafeAreaInsets } from 'react-native-safe-area-context'
import { useTheme } from '@bsv/expo-wallet-toolbox/core/theme/ThemeContext'
import { spacing } from '@bsv/expo-wallet-toolbox/core/theme/tokens'
import { BlockedAppsList } from '@/components/permissions/BlockedAppsList'
import { useHeaderScroll } from '@bsv/expo-wallet-toolbox/ui/components/ui/ScreenHeader'
import { WalletScreenHeader } from '@/components/wallet/WalletScreenHeader'

export default function BlockedAppsScreen() {
  const { t } = useTranslation()
  const { scrolled, onScroll } = useHeaderScroll()
  const { colors } = useTheme()
  const insets = useSafeAreaInsets()
  return (
    <View style={[styles.container, { backgroundColor: colors.backgroundSecondary, paddingTop: insets.top }]}>
      <WalletScreenHeader title={t('prompts_blocked_apps_title')} scrolled={scrolled} />
      <View style={[styles.body, { paddingBottom: insets.bottom }]}>
        <BlockedAppsList onScroll={onScroll} />
      </View>
    </View>
  )
}

const styles = StyleSheet.create({
  container: { flex: 1 },
  body: { flex: 1, paddingTop: spacing.lg }
})
