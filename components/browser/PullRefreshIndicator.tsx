/**
 * Android pull to refresh: a round chip that follows the finger down from the
 * top of the page, turns its arrow as it goes, fills in once a release will
 * reload, and spins while the page loads (Chrome's pattern). iOS uses the
 * WebView's native control instead.
 */
import React, { useEffect } from 'react'
import { StyleSheet } from 'react-native'
import Animated, {
  Easing,
  cancelAnimation,
  interpolate,
  useAnimatedStyle,
  useSharedValue,
  withRepeat,
  withTiming,
  type SharedValue
} from 'react-native-reanimated'
import { Ionicons } from '@expo/vector-icons'
import { useTheme } from '@bsv/expo-wallet-toolbox/core/theme/ThemeContext'
import { PULL_REFRESH_THRESHOLD } from '@/utils/webview/gestureScripts'

const SIZE = 40

export function PullRefreshIndicator({
  top,
  pull,
  refreshing
}: {
  top: number
  /** finger travel in px; 0 when idle */
  pull: SharedValue<number>
  refreshing: boolean
}) {
  const { colors } = useTheme()
  const spin = useSharedValue(0)

  useEffect(() => {
    if (refreshing) {
      spin.set(0)
      spin.set(withRepeat(withTiming(1, { duration: 800, easing: Easing.linear }), -1))
    } else {
      cancelAnimation(spin)
    }
  }, [refreshing, spin])

  const chip = useAnimatedStyle(() => {
    const d = pull.get()
    const p = Math.min(1, d / PULL_REFRESH_THRESHOLD)
    return {
      opacity: interpolate(p, [0, 0.25, 1], [0, 1, 1]),
      transform: [
        { translateY: interpolate(d, [0, PULL_REFRESH_THRESHOLD * 1.6], [-SIZE, PULL_REFRESH_THRESHOLD * 0.9]) },
        { scale: interpolate(p, [0, 1], [0.6, 1]) }
      ]
    }
  })

  const icon = useAnimatedStyle(() => {
    const d = pull.get()
    const turn = refreshing ? spin.get() * 360 : (d / PULL_REFRESH_THRESHOLD) * 270
    return { transform: [{ rotate: `${turn}deg` }] }
  })

  const ready = useAnimatedStyle(() => ({
    opacity: pull.get() >= PULL_REFRESH_THRESHOLD || refreshing ? 1 : 0
  }))

  return (
    <Animated.View
      pointerEvents="none"
      accessibilityElementsHidden
      importantForAccessibility="no-hide-descendants"
      style={[
        styles.chip,
        { top, backgroundColor: colors.backgroundElevated, borderColor: colors.separator },
        chip
      ]}
    >
      <Animated.View style={icon}>
        <Ionicons name="refresh" size={20} color={colors.textPrimary} />
      </Animated.View>
      {/* filled once letting go will reload */}
      <Animated.View style={[StyleSheet.absoluteFill, styles.fill, { backgroundColor: colors.accent }, ready]}>
        <Animated.View style={icon}>
          <Ionicons name="refresh" size={20} color={colors.textOnAccent} />
        </Animated.View>
      </Animated.View>
    </Animated.View>
  )
}

const styles = StyleSheet.create({
  chip: {
    position: 'absolute',
    alignSelf: 'center',
    width: SIZE,
    height: SIZE,
    borderRadius: SIZE / 2,
    borderWidth: StyleSheet.hairlineWidth,
    alignItems: 'center',
    justifyContent: 'center',
    zIndex: 15,
    elevation: 4,
    shadowColor: '#000',
    shadowOpacity: 0.15,
    shadowRadius: 6,
    shadowOffset: { width: 0, height: 2 }
  },
  fill: { borderRadius: SIZE / 2, alignItems: 'center', justifyContent: 'center' }
})
