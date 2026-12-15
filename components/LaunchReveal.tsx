import React, { useEffect, useState } from 'react'
import type { StyleProp, ViewStyle } from 'react-native'
import Animated, {
  Easing,
  useAnimatedStyle,
  useReducedMotion,
  useSharedValue,
  withDelay,
  withTiming
} from 'react-native-reanimated'
import { reaction } from 'mobx'
import launchStore from '@/stores/launchStore'

/** Gap between one part of the interface coming in and the next, at launch */
const STEP_MS = 45

/**
 * One part of the interface at launch: hidden under the logo, then in with a short rise and fade,
 * `order` steps after the first (the address bar 0, the start page's sections in turn, the toolbar
 * last). Mounted after the launch (or with Reduce motion: a fade, no rise), it is simply there.
 */
export function LaunchReveal({
  order,
  style,
  children,
  pointerEvents
}: {
  order: number
  style?: StyleProp<ViewStyle>
  children: React.ReactNode
  pointerEvents?: 'box-none' | 'none' | 'box-only' | 'auto'
}) {
  const reduced = useReducedMotion()
  // decided once, at mount: only what is on screen at launch takes part
  const [atLaunch] = useState(() => launchStore.phase !== 'done')
  const shown = useSharedValue(atLaunch && launchStore.phase === 'cover' ? 0 : 1)

  useEffect(() => {
    if (!atLaunch) return
    const run = () => {
      shown.value = withDelay(order * STEP_MS, withTiming(1, { duration: 320, easing: Easing.out(Easing.cubic) }))
    }
    if (launchStore.phase !== 'cover') {
      run()
      return
    }
    return reaction(
      () => launchStore.phase,
      phase => {
        if (phase !== 'cover') run()
      }
    )
  }, [atLaunch, order, shown])

  const animated = useAnimatedStyle(() => ({
    opacity: shown.value,
    transform: [{ translateY: reduced ? 0 : (1 - shown.value) * 10 }]
  }))
  if (!atLaunch)
    return (
      <Animated.View style={style} pointerEvents={pointerEvents}>
        {children}
      </Animated.View>
    )
  return (
    <Animated.View style={[style, animated]} pointerEvents={pointerEvents}>
      {children}
    </Animated.View>
  )
}
