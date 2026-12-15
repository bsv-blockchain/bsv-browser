/**
 * Collectibles on the Wallet tab: one row (how many, once known) that opens the collections
 * (/wallet/collectibles, no longer a tab of its own, so the bar keeps five tabs).
 */
import React from 'react'
import { Pressable, StyleSheet, Text, View } from 'react-native'
import { router } from 'expo-router'
import { Ionicons } from '@expo/vector-icons'
import { useTranslation } from 'react-i18next'
import { useTheme } from '@bsv/expo-wallet-toolbox/core/theme/ThemeContext'
import { radii, spacing, typography } from '@bsv/expo-wallet-toolbox/core/theme/tokens'
import { useCollectibles } from '@/components/wallet/collectibles/useCollectibles'
import { WALLET_TAB_PATHS } from '@/components/wallet/walletTabs'

export function CollectiblesEntry() {
  const { t } = useTranslation()
  const { colors } = useTheme()
  const { items, loaded } = useCollectibles()
  const count = loaded ? items.length : null
  const detail = count === null ? '' : count === 1 ? t('collect_items_count_one') : t('collect_items_count', { n: count })
  return (
    <Pressable
      onPress={() => router.push(WALLET_TAB_PATHS.collectibles)}
      accessibilityRole="button"
      accessibilityLabel={detail ? `${t('collect_title')}, ${detail}` : t('collect_title')}
      style={({ pressed }) => [styles.row, { backgroundColor: pressed ? colors.surfaceRaisedPressed : colors.surfaceRaised }]}
    >
      <View style={[styles.icon, { backgroundColor: colors.fillSecondary }]}>
        <Ionicons name="diamond-outline" size={20} color={colors.textPrimary} />
      </View>
      <Text style={[typography.headline, { color: colors.textPrimary, flex: 1 }]}>{t('collect_title')}</Text>
      {!!detail && <Text style={[typography.subhead, { color: colors.textSecondary }]}>{detail}</Text>}
      <Ionicons name="chevron-forward" size={18} color={colors.textTertiary} />
    </Pressable>
  )
}

const styles = StyleSheet.create({
  row: { flexDirection: 'row', alignItems: 'center', gap: spacing.md, paddingHorizontal: spacing.lg, paddingVertical: spacing.md, borderRadius: radii.xl, marginTop: spacing.md },
  icon: { width: 36, height: 36, borderRadius: 18, alignItems: 'center', justifyContent: 'center' }
})
