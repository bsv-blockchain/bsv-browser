/**
 * The Collectibles tab (app/wallet/collectibles.tsx).
 *
 * A placeholder with an illustrated empty state, using desktop's copy. The collectibles
 * work (1Sat Ordinals, collections, detail sheet, Send and Burn) replaces the body of
 * this component; the route, the tab and the header stay as they are.
 */
import React from 'react'
import { ScrollView, StyleSheet, View } from 'react-native'
import { useSafeAreaInsets } from 'react-native-safe-area-context'
import { useTranslation } from 'react-i18next'
import { useTheme } from '@bsv/expo-wallet-toolbox/core/theme/ThemeContext'
import ScreenGradient from '@bsv/expo-wallet-toolbox/ui/components/ui/ScreenGradient'
import { EmptyState } from '@/components/art/EmptyState'
import { CollectiblesArt } from '@/components/art/CollectiblesArt'
import { WalletTabHeader } from '@/components/wallet/WalletTabHeader'

export function CollectiblesTab() {
  const { t } = useTranslation()
  const { colors } = useTheme()
  const insets = useSafeAreaInsets()
  return (
    <View style={[styles.container, { paddingTop: insets.top }]}>
      <ScreenGradient from={colors.canvasTop} to={colors.canvasBase} height={360} />
      <WalletTabHeader title={t('nav_collectibles')} />
      <ScrollView contentContainerStyle={styles.content}>
        <EmptyState art={<CollectiblesArt />} title={t('collect_empty_title')} body={t('collect_empty_body')} />
      </ScrollView>
    </View>
  )
}

export default CollectiblesTab

const styles = StyleSheet.create({
  container: { flex: 1 },
  content: { flexGrow: 1 }
})
