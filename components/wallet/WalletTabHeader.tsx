import React from 'react'
import { StyleSheet, Text, View } from 'react-native'
import { useTheme } from '@bsv/expo-wallet-toolbox/core/theme/ThemeContext'
import { spacing, typography } from '@bsv/expo-wallet-toolbox/core/theme/tokens'
import { BackToBrowserButton } from '@/components/wallet/BackToBrowserButton'

/**
 * The header the app's own wallet tabs share (Collectibles, Settings): the way back to the
 * Browser on the left and the tab's title centred, the same layout as the toolbox's
 * Wallet and Activity headers. `trailing` sits on the right.
 */
export function WalletTabHeader({ title, trailing }: { title: string; trailing?: React.ReactNode }) {
  const { colors } = useTheme()
  return (
    <View style={styles.header}>
      <View style={styles.side}>
        <BackToBrowserButton />
      </View>
      <Text style={[styles.title, { color: colors.textPrimary }]} numberOfLines={1} accessibilityRole="header">
        {title}
      </Text>
      <View style={[styles.side, styles.sideEnd]}>{trailing}</View>
    </View>
  )
}

const styles = StyleSheet.create({
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: spacing.lg,
    paddingTop: spacing.sm,
    paddingBottom: spacing.xs
  },
  side: { width: 40, alignItems: 'flex-start', justifyContent: 'center' },
  sideEnd: { alignItems: 'flex-end' },
  title: { ...typography.headline, flex: 1, textAlign: 'center' }
})
