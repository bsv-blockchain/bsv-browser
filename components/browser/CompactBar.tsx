/**
 * What's left of the chrome while a page scrolls (Brave-style): just the
 * site's name, small, on the address bar's edge. Tap it to bring the full bar
 * and toolbar back; scrolling up does the same.
 */
import React from 'react'
import { StyleSheet, Text, TouchableOpacity } from 'react-native'
import Animated, { type SharedValue, useAnimatedStyle } from 'react-native-reanimated'
import { useTranslation } from 'react-i18next'
import { Ionicons } from '@expo/vector-icons'
import { useTheme } from '@bsv/expo-wallet-toolbox/core/theme/ThemeContext'
import { COMPACT_BAR_HEIGHT } from '@/shared/constants'

export function CompactBar({
  host,
  secure,
  isPrivate,
  atTop,
  topInset,
  safeBottom,
  onExpand,
  visible,
  progress
}: {
  host: string
  secure: boolean
  isPrivate: boolean
  atTop: boolean
  topInset: number
  safeBottom: number
  onExpand: () => void
  /** compact now: the label takes taps */
  visible: boolean
  /** 0 = full chrome, 1 = compact (shared with the toolbar and address bar) */
  progress: SharedValue<number>
}) {
  const { t } = useTranslation()
  const { colors } = useTheme()
  const fade = useAnimatedStyle(() => ({
    opacity: progress.get(),
    transform: [{ translateY: (1 - progress.get()) * 8 * (atTop ? -1 : 1) }, { scale: 0.94 + progress.get() * 0.06 }]
  }))
  return (
    <Animated.View
      pointerEvents={visible ? 'box-none' : 'none'}
      accessibilityElementsHidden={!visible}
      importantForAccessibility={visible ? 'auto' : 'no-hide-descendants'}
      style={[
        fade,
        styles.wrap,
        // solid, like the full bar it stands in for
        { backgroundColor: colors.chromeSolid },
        atTop
          ? { top: 0, paddingTop: topInset, height: topInset + COMPACT_BAR_HEIGHT }
          : { bottom: 0, paddingBottom: safeBottom, height: safeBottom + COMPACT_BAR_HEIGHT }
      ]}
    >
      <TouchableOpacity
        onPress={onExpand}
        style={styles.label}
        accessibilityRole="button"
        accessibilityLabel={`${host}, ${t('a11y_show_address_bar')}`}
      >
        {/* "ⓘ – host": the connection icon, a dash, the site (Brave's compact bar) */}
        <Ionicons
          name={isPrivate ? 'eye-off-outline' : secure ? 'lock-closed' : 'information-circle'}
          size={secure && !isPrivate ? 12 : 15}
          color={colors.textSecondary}
        />
        <Text style={[styles.dash, { color: colors.textTertiary }]}>–</Text>
        <Text numberOfLines={1} style={[styles.host, { color: colors.textPrimary }]}>
          {host}
        </Text>
      </TouchableOpacity>
    </Animated.View>
  )
}

const styles = StyleSheet.create({
  wrap: { position: 'absolute', left: 0, right: 0, zIndex: 22, overflow: 'hidden' },
  label: {
    height: COMPACT_BAR_HEIGHT,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
    paddingHorizontal: 40
  },
  dash: { fontSize: 15 },
  host: { fontSize: 15, fontWeight: '400' }
})
