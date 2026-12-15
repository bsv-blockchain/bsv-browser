/**
 * A tab's wallet status as a small monochrome glyph: the wallet (as in Wallet access) when the
 * site can use the wallet, an hourglass when a request is waiting, a no-entry sign when the site
 * is blocked. Nothing for other sites. Labelled for screen readers.
 */
import React from 'react'
import { StyleSheet, View, type StyleProp, type ViewStyle } from 'react-native'
import { Ionicons } from '@expo/vector-icons'
import { useTranslation } from 'react-i18next'
import { useTheme } from '@bsv/expo-wallet-toolbox/core/theme/ThemeContext'
import type { TabWalletStatus } from '@/utils/tabs/tabModel'

const ICONS: Record<Exclude<TabWalletStatus, 'none'>, React.ComponentProps<typeof Ionicons>['name']> = {
  connected: 'wallet-outline',
  waiting: 'hourglass-outline',
  blocked: 'ban-outline'
}

const LABELS: Record<Exclude<TabWalletStatus, 'none'>, string> = {
  connected: 'tabsv2_wallet_connected',
  waiting: 'tabsv2_wallet_waiting',
  blocked: 'tabsv2_wallet_blocked'
}

export function walletBadgeLabel(status: TabWalletStatus, t: (key: string) => string): string {
  return status === 'none' ? '' : t(LABELS[status])
}

export function WalletBadge({
  status,
  size = 12,
  boxed = false,
  style
}: {
  status: TabWalletStatus
  size?: number
  /** on a thumbnail: a small chip so the glyph reads over any picture */
  boxed?: boolean
  style?: StyleProp<ViewStyle>
}) {
  const { colors } = useTheme()
  const { t } = useTranslation()
  if (status === 'none') return null
  // waiting is the one that wants attention: drawn solid in the text colour
  const solid = status === 'waiting'
  return (
    <View
      style={[
        boxed && styles.box,
        boxed && { backgroundColor: solid ? colors.textPrimary : colors.chromeBackground },
        !boxed && solid && [styles.box, { backgroundColor: colors.textPrimary }],
        style
      ]}
      accessible
      accessibilityLabel={t(LABELS[status])}
    >
      <Ionicons name={ICONS[status]} size={size} color={solid ? colors.background : colors.textPrimary} />
    </View>
  )
}

const styles = StyleSheet.create({
  box: {
    minWidth: 20,
    height: 20,
    borderRadius: 10,
    paddingHorizontal: 4,
    alignItems: 'center',
    justifyContent: 'center'
  }
})
