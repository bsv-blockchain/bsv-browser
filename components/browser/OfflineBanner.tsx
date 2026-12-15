/**
 * "You're offline", just under the status bar, while the device has no
 * connection (Revolut / Brave pattern), so a page that won't load or a payment
 * that can't go through isn't a surprise. Announced to screen readers.
 */
import React from 'react'
import { StyleSheet, Text } from 'react-native'
import { useTranslation } from 'react-i18next'
import { useSafeAreaInsets } from 'react-native-safe-area-context'
import { Ionicons } from '@expo/vector-icons'
import Animated, { FadeInUp, FadeOutUp, useReducedMotion } from 'react-native-reanimated'
import { useNetInfo } from '@react-native-community/netinfo'
import { useTheme } from '@bsv/expo-wallet-toolbox/core/theme/ThemeContext'
import { spacing, typography } from '@bsv/expo-wallet-toolbox/core/theme/tokens'

export function OfflineBanner() {
  const { t } = useTranslation()
  const { colors } = useTheme()
  const insets = useSafeAreaInsets()
  const reduced = useReducedMotion()
  const net = useNetInfo()
  // null while unknown: only show once the system says there's no connection
  if (net.isConnected !== false) return null
  return (
    <Animated.View
      entering={reduced ? undefined : FadeInUp.duration(220)}
      exiting={reduced ? undefined : FadeOutUp.duration(180)}
      style={[styles.banner, { top: insets.top + spacing.xs, backgroundColor: colors.textPrimary }]}
      accessibilityLiveRegion="polite"
      accessibilityRole="alert"
      pointerEvents="none"
    >
      <Ionicons name="cloud-offline-outline" size={15} color={colors.background} />
      <Text style={[styles.text, { color: colors.background }]}>{t('offline_banner')}</Text>
    </Animated.View>
  )
}

const styles = StyleSheet.create({
  banner: {
    position: 'absolute',
    alignSelf: 'center',
    zIndex: 60,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    paddingHorizontal: spacing.md,
    height: 30,
    borderRadius: 15
  },
  text: { ...typography.footnote, fontWeight: '600' }
})
