import React, { useEffect, useState } from 'react'
import { StyleSheet, useColorScheme, View } from 'react-native'
import Animated, {
  Easing,
  cancelAnimation,
  runOnJS,
  useAnimatedStyle,
  useReducedMotion,
  useSharedValue,
  withDelay,
  withRepeat,
  withTiming
} from 'react-native-reanimated'
import * as SplashScreen from 'expo-splash-screen'
import { observer } from 'mobx-react-lite'
import tabStore from '@/stores/TabStore'
import securityStore from '@/stores/securityStore'
import launchStore from '@/stores/launchStore'

// Kept up until this cover has drawn the same picture, so the hand-over can't be seen
SplashScreen.preventAutoHideAsync().catch(() => {})
SplashScreen.setOptions({ duration: 0, fade: false })

/** The native splash's colours and logo (app.json, expo-splash-screen): light or dark with the system */
const LIGHT = { background: '#FFFFFF', logo: require('@/assets/images/splash-logo-dark.png') }
const DARK = { background: '#101010', logo: require('@/assets/images/splash-logo.png') }
/** The native splash's imageWidth */
const LOGO_SIZE = 200
/** Long enough that the logo reads as a moment, not a flicker; short enough never to be in the way */
const MIN_MS = 600
/** Ready or not (the lock aside), the browser shows after this */
const MAX_MS = 4000

/**
 * The launch: the native splash's logo, taken over here and turning slowly while the browser gets
 * ready (its tabs restored) and, with App lock on, until it is unlocked, so nothing private shows
 * first. Then the logo fades and shrinks a little, the background fades, and the interface comes in
 * staggered (components/LaunchReveal). With Reduce motion the logo holds still.
 */
export const LaunchCover = observer(function LaunchCover() {
  const dark = useColorScheme() === 'dark'
  const look = dark ? DARK : LIGHT
  const reduced = useReducedMotion()
  const [gone, setGone] = useState(false)
  const [minPassed, setMinPassed] = useState(false)
  const [maxPassed, setMaxPassed] = useState(false)

  const spin = useSharedValue(0)
  const logo = useSharedValue(1)
  const backdrop = useSharedValue(1)

  useEffect(() => {
    const min = setTimeout(() => setMinPassed(true), MIN_MS)
    const max = setTimeout(() => setMaxPassed(true), MAX_MS)
    if (!reduced) spin.value = withRepeat(withTiming(360, { duration: 9000, easing: Easing.linear }), -1, false)
    return () => {
      clearTimeout(min)
      clearTimeout(max)
      cancelAnimation(spin)
    }
  }, [reduced, spin])

  // With App lock on, the logo stays behind the fingerprint prompt. If the prompt is dismissed (or
  // never comes), the lock screen underneath takes over, with its own Unlock button: it guards what
  // shows, so the logo mustn't sit on top of it.
  const [sawPrompt, setSawPrompt] = useState(false)
  if (securityStore.authInFlight && !sawPrompt) setSawPrompt(true)
  const lockSettled = !securityStore.locked || (!securityStore.authInFlight && (sawPrompt || maxPassed))
  const ready = securityStore.loaded && lockSettled && minPassed && (tabStore.isInitialized || maxPassed)
  useEffect(() => {
    if (!ready) return
    logo.value = withTiming(0, { duration: 220, easing: Easing.in(Easing.quad) })
    // the interface starts coming in as the background goes
    backdrop.value = withDelay(
      160,
      withTiming(0, { duration: 280, easing: Easing.out(Easing.quad) }, finished => {
        if (finished) runOnJS(setGone)(true)
      })
    )
    const timer = setTimeout(() => launchStore.reveal(), 160)
    return () => clearTimeout(timer)
  }, [ready, logo, backdrop])

  const logoStyle = useAnimatedStyle(() => ({
    opacity: logo.value,
    transform: [{ rotate: `${spin.value}deg` }, { scale: 0.92 + logo.value * 0.08 }]
  }))
  const backdropStyle = useAnimatedStyle(() => ({ opacity: backdrop.value }))

  if (gone) return null
  return (
    <Animated.View
      pointerEvents={ready ? 'none' : 'auto'}
      style={[StyleSheet.absoluteFill, styles.cover, { backgroundColor: look.background }, backdropStyle]}
      // the native splash goes once this has drawn the same logo in the same place
      onLayout={() => SplashScreen.hideAsync().catch(() => {})}
      accessible={false}
      importantForAccessibility="no-hide-descendants"
    >
      <View style={styles.centre}>
        <Animated.Image source={look.logo} style={[styles.logo, logoStyle]} resizeMode="contain" />
      </View>
    </Animated.View>
  )
})

const styles = StyleSheet.create({
  // above everything, the lock screen included: it is the first thing seen
  cover: { zIndex: 1000, elevation: 1000 },
  centre: { flex: 1, alignItems: 'center', justifyContent: 'center' },
  logo: { width: LOGO_SIZE, height: LOGO_SIZE }
})
