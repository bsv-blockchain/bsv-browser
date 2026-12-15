/**
 * The profile switch, drawn: the profile you're leaving on the left, the one you're opening on the
 * right, each as its own marble (the same picture the profile button and the switcher show).
 * Light runs along a dotted arc from one to the other in the new profile's colour; the old
 * marble steps back while the new one comes forward and sends out a soft ring, then the beat
 * starts again, for as long as the switch takes.
 *
 * A removal has no destination yet: the one marble gently dissolves into its ring instead.
 *
 * Everything runs on the UI thread (Reanimated CSS keyframes for the views, animated props for
 * the SVG). Under Reduce Motion it's a still picture: both marbles, the arc and one light on it.
 */
import React, { useEffect } from 'react'
import { StyleSheet, View } from 'react-native'
import Svg, { Circle, Defs, Path, RadialGradient, Stop } from 'react-native-svg'
import Animated, {
  Easing,
  cancelAnimation,
  css,
  useAnimatedProps,
  useReducedMotion,
  useSharedValue,
  withRepeat,
  withTiming
} from 'react-native-reanimated'
import { MarbleAvatar } from '@bsv/expo-wallet-toolbox/ui/components/wallet/ProfileAvatar'
import { PROFILE_COLORS, type ProfileColorId } from '@bsv/expo-wallet-toolbox/core/profiles/profileColors'
import { useTheme } from '@bsv/expo-wallet-toolbox/core/theme/ThemeContext'
import { EASE_IN_OUT, EASE_OUT } from '@/components/art/motion'

const AnimatedPath = Animated.createAnimatedComponent(Path)
const AnimatedCircle = Animated.createAnimatedComponent(Circle)

export interface ArtProfile {
  name: string
  color: ProfileColorId
}

/** One beat: the light crosses, the new profile comes forward. */
const BEAT_MS = 2400

const W = 300
const H = 170
const AVATAR = 76
const LEFT_X = 72
const RIGHT_X = W - 72
const CY = 104
// the arc bows up between the two marbles, leaving and arriving at their tops
const P0 = { x: LEFT_X + 18, y: CY - 30 }
const P1 = { x: LEFT_X + 60, y: CY - 92 }
const P2 = { x: RIGHT_X - 60, y: CY - 92 }
const P3 = { x: RIGHT_X - 18, y: CY - 30 }
const ARC = `M${P0.x} ${P0.y} C${P1.x} ${P1.y}, ${P2.x} ${P2.y}, ${P3.x} ${P3.y}`

/** A point on the arc (cubic Bézier) at t in 0…1. */
function arcPoint(t: number) {
  'worklet'
  const u = 1 - t
  const a = u * u * u
  const b = 3 * u * u * t
  const c = 3 * u * t * t
  const d = t * t * t
  return {
    x: a * P0.x + b * P1.x + c * P2.x + d * P3.x,
    y: a * P0.y + b * P1.y + c * P2.y + d * P3.y
  }
}

// the profile being left: steps back and dims while the light leaves it
const leaving = css.keyframes({
  '0%': { opacity: 1, transform: [{ scale: 1 }, { translateY: 0 }] },
  '45%': { opacity: 0.55, transform: [{ scale: 0.88 }, { translateY: 3 }] },
  '80%': { opacity: 0.55, transform: [{ scale: 0.88 }, { translateY: 3 }] },
  '100%': { opacity: 1, transform: [{ scale: 1 }, { translateY: 0 }] }
})

// the profile being opened: waits, then comes forward as the light lands
const arriving = css.keyframes({
  '0%': { opacity: 0.7, transform: [{ scale: 0.9 }, { translateY: 2 }] },
  '50%': { opacity: 0.7, transform: [{ scale: 0.9 }, { translateY: 2 }] },
  '66%': { opacity: 1, transform: [{ scale: 1.07 }, { translateY: -2 }] },
  '80%': { opacity: 1, transform: [{ scale: 1 }, { translateY: 0 }] },
  '100%': { opacity: 0.7, transform: [{ scale: 0.9 }, { translateY: 2 }] }
})

// the ring the new profile sends out when the light reaches it
const ripple = css.keyframes({
  '0%': { opacity: 0, transform: [{ scale: 1 }] },
  '56%': { opacity: 0, transform: [{ scale: 1 }] },
  '60%': { opacity: 0.6, transform: [{ scale: 1 }] },
  '100%': { opacity: 0, transform: [{ scale: 1.55 }] }
})

// a removal: the one marble softly fades into its ring and back
const dissolve = css.keyframes({
  '0%': { opacity: 1, transform: [{ scale: 1 }] },
  '50%': { opacity: 0.35, transform: [{ scale: 0.86 }] },
  '100%': { opacity: 1, transform: [{ scale: 1 }] }
})

// the coloured light behind each marble, breathing slowly
const breathe = css.keyframes({
  '0%': { opacity: 0.75, transform: [{ scale: 0.94 }] },
  '50%': { opacity: 1, transform: [{ scale: 1.06 }] },
  '100%': { opacity: 0.75, transform: [{ scale: 0.94 }] }
})

function loopStyle(name: ReturnType<typeof css.keyframes>, reduced: boolean, delay = 0, easing = EASE_IN_OUT) {
  if (reduced) return null
  return {
    animationName: name,
    animationDuration: BEAT_MS,
    animationIterationCount: 'infinite' as const,
    animationTimingFunction: easing,
    animationDelay: delay
  }
}

function Glow({ color, x, dark, reduced }: { color: string; x: number; dark: boolean; reduced: boolean }) {
  const size = 170
  return (
    <Animated.View
      pointerEvents="none"
      style={[
        styles.glow,
        { left: x - size / 2, top: CY - size / 2, width: size, height: size },
        reduced ? null : { ...loopStyle(breathe, false), animationDuration: BEAT_MS * 2 }
      ]}
    >
      <Svg width={size} height={size}>
        <Defs>
          <RadialGradient id={`g${color.slice(1)}`} cx="50%" cy="50%" r="50%">
            <Stop offset="0" stopColor={color} stopOpacity={dark ? 0.42 : 0.26} />
            <Stop offset="0.55" stopColor={color} stopOpacity={dark ? 0.14 : 0.08} />
            <Stop offset="1" stopColor={color} stopOpacity={0} />
          </RadialGradient>
        </Defs>
        <Circle cx={size / 2} cy={size / 2} r={size / 2} fill={`url(#g${color.slice(1)})`} />
      </Svg>
    </Animated.View>
  )
}

function Marble({
  profile,
  x,
  animation,
  reduced,
  ring
}: {
  profile: ArtProfile
  x: number
  animation: ReturnType<typeof css.keyframes>
  reduced: boolean
  ring?: string
}) {
  const { colors } = useTheme()
  return (
    <View style={[styles.marbleSlot, { left: x - AVATAR / 2, top: CY - AVATAR / 2 }]} pointerEvents="none">
      {ring ? (
        <Animated.View
          style={[
            styles.ring,
            { borderColor: ring },
            reduced ? { opacity: 0 } : loopStyle(ripple, false, 0, EASE_OUT)
          ]}
        />
      ) : null}
      <Animated.View style={[styles.marbleWrap, { borderColor: colors.background }, loopStyle(animation, reduced)]}>
        <MarbleAvatar name={profile.name} color={profile.color} size={AVATAR} />
      </Animated.View>
    </View>
  )
}

export function ProfileSwitchArt({ from, to }: { from: ArtProfile; to: ArtProfile | null }) {
  const { colors, isDark } = useTheme()
  const reduced = useReducedMotion()
  const toHex = PROFILE_COLORS[to?.color ?? from.color]
  const fromHex = PROFILE_COLORS[from.color]

  // 0…1 along the arc, once per beat; the dashes drift the same way
  const progress = useSharedValue(reduced ? 0.5 : 0)
  useEffect(() => {
    if (reduced || !to) return
    progress.value = 0
    progress.value = withRepeat(withTiming(1, { duration: BEAT_MS, easing: Easing.linear }), -1, false)
    return () => cancelAnimation(progress)
  }, [reduced, to, progress])

  // the light crosses in the first ~60% of the beat, easing in and out, then rests at the new profile
  const lightProps = useAnimatedProps(() => {
    const p = progress.value
    const travel = Math.min(1, p / 0.6)
    const eased = travel < 0.5 ? 4 * travel * travel * travel : 1 - Math.pow(-2 * travel + 2, 3) / 2
    const pt = arcPoint(reduced ? 0.5 : eased)
    const fade = reduced ? 1 : p < 0.06 ? p / 0.06 : p > 0.6 ? Math.max(0, 1 - (p - 0.6) / 0.08) : 1
    return { cx: pt.x, cy: pt.y, opacity: fade }
  })
  // a fainter light trailing the first
  const trailProps = useAnimatedProps(() => {
    const p = Math.max(0, progress.value - 0.07)
    const travel = Math.min(1, p / 0.6)
    const eased = travel < 0.5 ? 4 * travel * travel * travel : 1 - Math.pow(-2 * travel + 2, 3) / 2
    const pt = arcPoint(eased)
    const fade = p <= 0 ? 0 : p < 0.06 ? p / 0.06 : p > 0.6 ? Math.max(0, 1 - (p - 0.6) / 0.08) : 1
    return { cx: pt.x, cy: pt.y, opacity: reduced ? 0 : fade * 0.45 }
  })
  const dashProps = useAnimatedProps(() => ({ strokeDashoffset: reduced ? 0 : -progress.value * 36 }))

  if (!to) {
    return (
      <View style={styles.canvas} accessible={false} importantForAccessibility="no-hide-descendants">
        <Glow color={fromHex} x={W / 2} dark={isDark} reduced={reduced} />
        <Marble profile={from} x={W / 2} animation={dissolve} reduced={reduced} />
      </View>
    )
  }

  return (
    <View style={styles.canvas} accessible={false} importantForAccessibility="no-hide-descendants">
      <Glow color={fromHex} x={LEFT_X} dark={isDark} reduced={reduced} />
      <Glow color={toHex} x={RIGHT_X} dark={isDark} reduced={reduced} />
      <Svg width={W} height={H} style={StyleSheet.absoluteFill}>
        <AnimatedPath
          d={ARC}
          stroke={colors.textSecondary}
          strokeOpacity={0.45}
          strokeWidth={2}
          strokeLinecap="round"
          strokeDasharray="1 8"
          fill="none"
          animatedProps={dashProps}
        />
        <AnimatedCircle r={4} fill={toHex} animatedProps={trailProps} />
        <AnimatedCircle r={6} fill={toHex} animatedProps={lightProps} />
      </Svg>
      <Marble profile={from} x={LEFT_X} animation={leaving} reduced={reduced} />
      <Marble profile={to} x={RIGHT_X} animation={arriving} reduced={reduced} ring={toHex} />
    </View>
  )
}

const styles = StyleSheet.create({
  canvas: { width: W, height: H },
  glow: { position: 'absolute' },
  marbleSlot: {
    position: 'absolute',
    width: AVATAR,
    height: AVATAR,
    alignItems: 'center',
    justifyContent: 'center'
  },
  marbleWrap: {
    borderRadius: AVATAR / 2 + 3,
    borderWidth: 3,
    margin: -3
  },
  ring: {
    position: 'absolute',
    width: AVATAR + 6,
    height: AVATAR + 6,
    borderRadius: (AVATAR + 6) / 2,
    borderWidth: 2
  }
})
