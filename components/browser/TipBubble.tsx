/**
 * The one-time tip (stores/tipsStore.ts), floating just clear of the address
 * bar on whichever edge it sits. Sonner-style: a compact one-line card that
 * swipes away sideways (or towards its edge), closes with its ×, and goes by
 * itself after a while. Any of those counts as seen. Announced to screen
 * readers when it appears; they get more time before it auto-hides.
 */
import React, { useEffect, useState } from 'react'
import { AccessibilityInfo, StyleSheet, Text, TouchableOpacity } from 'react-native'
import { observer } from 'mobx-react-lite'
import { useTranslation } from 'react-i18next'
import { Ionicons } from '@expo/vector-icons'
import Animated, {
  FadeInDown,
  FadeInUp,
  FadeOut,
  interpolate,
  runOnJS,
  useAnimatedStyle,
  useReducedMotion,
  useSharedValue,
  withTiming
} from 'react-native-reanimated'
import { Gesture, GestureDetector } from 'react-native-gesture-handler'
import { useTheme } from '@bsv/expo-wallet-toolbox/core/theme/ThemeContext'
import { radii, spacing, typography } from '@bsv/expo-wallet-toolbox/core/theme/tokens'
import tipsStore from '@/stores/tipsStore'
import uiStore from '@/stores/uiStore'

const AUTO_HIDE_MS = 8000
const AUTO_HIDE_SCREEN_READER_MS = 20000
const SWIPE_DISTANCE = 72
const SWIPE_VELOCITY = 600

function TipBubbleBase({ topOffset, bottomOffset }: { topOffset: number; bottomOffset: number }) {
  const { t } = useTranslation()
  const { colors } = useTheme()
  const reduced = useReducedMotion()
  const tip = tipsStore.current
  const atTop = uiStore.addressBarAtTop
  const hidden = !tip || uiStore.addressFocused
  const [screenReader, setScreenReader] = useState(false)
  const dx = useSharedValue(0)
  const dy = useSharedValue(0)

  useEffect(() => {
    AccessibilityInfo.isScreenReaderEnabled()
      .then(setScreenReader)
      .catch(() => {})
  }, [])

  useEffect(() => {
    if (tip) AccessibilityInfo.announceForAccessibility(t(tip))
  }, [tip, t])

  // goes by itself; the timer only runs while the tip is actually on screen
  useEffect(() => {
    if (hidden) return
    const id = setTimeout(() => tipsStore.dismiss(), screenReader ? AUTO_HIDE_SCREEN_READER_MS : AUTO_HIDE_MS)
    return () => clearTimeout(id)
  }, [hidden, screenReader])

  useEffect(() => {
    dx.set(0)
    dy.set(0)
  }, [tip, dx, dy])

  // a plain function: the swipe worklet can't carry the store itself to the UI thread
  const dismissTip = () => tipsStore.dismiss()

  // towards the bar's edge: down when the bar is at the bottom, up when at the top
  const edge = atTop ? -1 : 1
  const swipe = Gesture.Pan()
    .activeOffsetX([-10, 10])
    .activeOffsetY(atTop ? [-10, 999] : [-999, 10])
    .onUpdate(e => {
      dx.set(e.translationX)
      dy.set(Math.max(0, e.translationY * edge) * edge)
    })
    .onEnd(e => {
      const sideways = Math.abs(e.translationX) > SWIPE_DISTANCE || Math.abs(e.velocityX) > SWIPE_VELOCITY
      const away = e.translationY * edge > SWIPE_DISTANCE / 2 || e.velocityY * edge > SWIPE_VELOCITY
      if (sideways) {
        dx.set(withTiming(Math.sign(e.translationX || e.velocityX) * 480, { duration: 180 }))
        runOnJS(dismissTip)()
      } else if (away) {
        dy.set(withTiming(edge * 160, { duration: 180 }))
        runOnJS(dismissTip)()
      } else {
        dx.set(withTiming(0))
        dy.set(withTiming(0))
      }
    })

  const dragStyle = useAnimatedStyle(() => ({
    transform: [{ translateX: dx.get() }, { translateY: dy.get() }],
    opacity: interpolate(Math.max(Math.abs(dx.get()), Math.abs(dy.get()) * 2), [0, 240], [1, 0], 'clamp')
  }))

  if (hidden) return null

  return (
    <Animated.View
      entering={reduced ? undefined : (atTop ? FadeInUp : FadeInDown).duration(260)}
      exiting={FadeOut.duration(160)}
      style={[styles.wrap, atTop ? { top: topOffset } : { bottom: bottomOffset }]}
      pointerEvents="box-none"
    >
      <GestureDetector gesture={swipe}>
        <Animated.View
          style={[
            styles.card,
            {
              backgroundColor: colors.backgroundElevated,
              borderColor: colors.separator,
              boxShadow: '0 8px 24px -6px rgba(0,0,0,0.25)'
            },
            dragStyle
          ]}
          accessibilityRole="alert"
        >
          <Ionicons name="bulb-outline" size={16} color={colors.info} />
          <Text
            numberOfLines={1}
            adjustsFontSizeToFit
            minimumFontScale={0.85}
            style={[styles.text, { color: colors.textPrimary }]}
          >
            {t(tip)}
          </Text>
          <TouchableOpacity
            onPress={() => tipsStore.dismiss()}
            style={styles.close}
            hitSlop={10}
            accessibilityRole="button"
            accessibilityLabel={t('tip_got_it')}
          >
            <Ionicons name="close" size={16} color={colors.textSecondary} />
          </TouchableOpacity>
        </Animated.View>
      </GestureDetector>
    </Animated.View>
  )
}

export const TipBubble = observer(TipBubbleBase)

const styles = StyleSheet.create({
  wrap: { position: 'absolute', left: spacing.md, right: spacing.md, zIndex: 25, alignItems: 'center' },
  card: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.sm,
    maxWidth: 480,
    minHeight: 44,
    paddingLeft: spacing.md,
    paddingRight: spacing.xs,
    borderRadius: radii.pill,
    borderWidth: StyleSheet.hairlineWidth
  },
  text: { ...typography.subhead, flexShrink: 1 },
  close: { width: 32, height: 32, alignItems: 'center', justifyContent: 'center' }
})
