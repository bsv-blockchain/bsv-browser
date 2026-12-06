/**
 * The one-time tip (stores/tipsStore.ts), floating just clear of the address
 * bar on whichever edge it sits. Glass card, one line, "Got it". Announced to
 * screen readers when it appears.
 */
import React, { useEffect } from 'react'
import { AccessibilityInfo, StyleSheet, Text, TouchableOpacity, View } from 'react-native'
import { observer } from 'mobx-react-lite'
import { useTranslation } from 'react-i18next'
import { Ionicons } from '@expo/vector-icons'
import Animated, { FadeInDown, FadeOut, useReducedMotion } from 'react-native-reanimated'
import { useTheme } from '@bsv/expo-wallet-toolbox/core/theme/ThemeContext'
import { radii, spacing, typography } from '@bsv/expo-wallet-toolbox/core/theme/tokens'
import tipsStore from '@/stores/tipsStore'
import uiStore from '@/stores/uiStore'

function TipBubbleBase({ topOffset, bottomOffset }: { topOffset: number; bottomOffset: number }) {
  const { t } = useTranslation()
  const { colors } = useTheme()
  const reduced = useReducedMotion()
  const tip = tipsStore.current

  useEffect(() => {
    if (tip) AccessibilityInfo.announceForAccessibility(t(tip))
  }, [tip, t])

  if (!tip || uiStore.addressFocused) return null
  const atTop = uiStore.addressBarAtTop

  return (
    <Animated.View
      entering={reduced ? undefined : FadeInDown.duration(260)}
      exiting={FadeOut.duration(160)}
      style={[styles.wrap, atTop ? { top: topOffset } : { bottom: bottomOffset }]}
      pointerEvents="box-none"
    >
      <View
        style={[
          styles.card,
          {
            backgroundColor: colors.backgroundElevated,
            borderColor: colors.separator,
            boxShadow: '0 8px 24px -6px rgba(0,0,0,0.25)'
          }
        ]}
        accessibilityRole="alert"
      >
        <Ionicons name="bulb-outline" size={18} color={colors.info} />
        <Text numberOfLines={2} style={[styles.text, { color: colors.textPrimary }]}>
          {t(tip)}
        </Text>
        <TouchableOpacity
          onPress={() => tipsStore.dismiss()}
          style={styles.button}
          hitSlop={8}
          accessibilityRole="button"
        >
          <Text style={[styles.buttonText, { color: colors.info }]}>{t('tip_got_it')}</Text>
        </TouchableOpacity>
      </View>
    </Animated.View>
  )
}

export const TipBubble = observer(TipBubbleBase)

const styles = StyleSheet.create({
  wrap: { position: 'absolute', left: spacing.md, right: spacing.md, zIndex: 25 },
  card: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.sm,
    padding: spacing.md,
    borderRadius: radii.lg,
    borderWidth: StyleSheet.hairlineWidth
  },
  text: { ...typography.subhead, flex: 1 },
  button: { minHeight: 32, justifyContent: 'center', paddingHorizontal: spacing.xs },
  buttonText: { ...typography.subhead, fontWeight: '600' }
})
