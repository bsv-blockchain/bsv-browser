/**
 * Drawing pieces for the empty-state illustrations, in the browser's own look:
 * frosted glass cards like the address bar's pills, in the app's monochrome
 * ink. Plain views (no images) so they follow light and dark mode and stay
 * sharp at every size, as BSV Wallet's src/art pieces do.
 */
import React from 'react'
import { StyleSheet, Text, View, type StyleProp, type TextStyle, type ViewStyle } from 'react-native'
import Animated from 'react-native-reanimated'
import Svg, { Defs, LinearGradient, RadialGradient, Rect, Stop } from 'react-native-svg'
import { useTheme } from '@bsv/expo-wallet-toolbox/core/theme/ThemeContext'
import { Ionicons } from '@expo/vector-icons'
import { MoneyArrow, type MoneyDirection } from '@bsv/expo-wallet-toolbox/ui/components/ui/MoneyArrow'
import { EASE_IN_OUT, glint as glintKeyframes, SLOW_MS, useLoop } from './motion'

/** The ink every illustration draws with, at the opacities it uses. */
export function useArtInk() {
  const { colors, isDark } = useTheme()
  const ink = colors.textPrimary
  return {
    isDark,
    ink,
    /** a solid mark (icons, a knob) */
    strong: ink,
    /** skeleton text lines */
    line: isDark ? 'rgba(245,245,245,0.22)' : 'rgba(17,17,17,0.14)',
    /** a fainter line, the second line of a row */
    lineSoft: isDark ? 'rgba(245,245,245,0.12)' : 'rgba(17,17,17,0.08)',
    /** glass: fill, rim and the sheen along its top */
    glassFill: isDark ? 'rgba(255,255,255,0.07)' : 'rgba(255,255,255,0.78)',
    glassRim: isDark ? 'rgba(255,255,255,0.16)' : 'rgba(21,24,30,0.09)',
    sheen: isDark ? 'rgba(255,255,255,0.10)' : 'rgba(255,255,255,0.9)',
    shadow: isDark ? 'rgba(0,0,0,0.55)' : 'rgba(21,24,30,0.16)',
    /** the soft pool of light the picture sits in */
    glow: isDark ? '#F5F5F5' : '#111111',
    /** ink for marks drawn on a solid ink fill */
    onInk: colors.textOnAccent,
    /** an opaque match for the glass, for cut-outs drawn over it */
    glassOpaque: isDark ? '#252525' : '#FDFDFD'
  }
}

let uid = 0
const nextId = (prefix: string) => `${prefix}-${++uid}`

/**
 * A frosted glass card: translucent fill, hairline rim, a sheen fading down
 * from the top edge and a soft drop shadow. Children draw on the glass.
 */
export function GlassCard({
  width,
  height,
  radius = 14,
  style,
  glint = false,
  glintDelay = 0,
  children
}: {
  width: number
  height: number
  radius?: number
  style?: StyleProp<ViewStyle>
  /** a band of light crosses the glass now and then */
  glint?: boolean
  glintDelay?: number
  children?: React.ReactNode
}) {
  const c = useArtInk()
  const loop = useLoop()
  const id = React.useMemo(() => nextId('sheen'), [])
  const glintId = React.useMemo(() => nextId('glint'), [])
  return (
    <Animated.View
      style={[
        {
          width,
          height,
          borderRadius: radius,
          backgroundColor: c.glassFill,
          borderWidth: StyleSheet.hairlineWidth,
          borderColor: c.glassRim,
          boxShadow: `0 10px 24px -6px ${c.shadow}, 0 2px 6px -2px ${c.shadow}`
        },
        style
      ]}
    >
      <View style={[StyleSheet.absoluteFill, { borderRadius: radius, overflow: 'hidden' }]} pointerEvents="none">
        <Svg width={width} height={height * 0.6}>
          <Defs>
            <LinearGradient id={id} x1="0" y1="0" x2="0" y2="1">
              <Stop offset="0" stopColor={c.sheen} stopOpacity={1} />
              <Stop offset="1" stopColor={c.sheen} stopOpacity={0} />
            </LinearGradient>
          </Defs>
          <Rect width={width} height={height * 0.6} fill={`url(#${id})`} />
        </Svg>
        {glint ? (
          <Animated.View
            style={[
              { position: 'absolute', top: -height * 0.5, width: 26, height: height * 2 },
              loop(glintKeyframes, { duration: SLOW_MS, delay: glintDelay, easing: EASE_IN_OUT })
            ]}
          >
            <Svg width={26} height={height * 2}>
              <Defs>
                <LinearGradient id={glintId} x1="0" y1="0" x2="1" y2="0">
                  <Stop offset="0" stopColor={c.sheen} stopOpacity={0} />
                  <Stop offset="0.5" stopColor={c.sheen} stopOpacity={c.isDark ? 0.5 : 0.9} />
                  <Stop offset="1" stopColor={c.sheen} stopOpacity={0} />
                </LinearGradient>
              </Defs>
              <Rect width={26} height={height * 2} fill={`url(#${glintId})`} />
            </Svg>
          </Animated.View>
        ) : null}
      </View>
      {children}
    </Animated.View>
  )
}

/** A rounded skeleton bar standing in for a line of text. */
export function Bar({
  width,
  height = 6,
  soft,
  style
}: {
  width: number | `${number}%`
  height?: number
  soft?: boolean
  style?: StyleProp<ViewStyle>
}) {
  const c = useArtInk()
  return (
    <Animated.View
      style={[{ width, height, borderRadius: height / 2, backgroundColor: soft ? c.lineSoft : c.line }, style]}
    />
  )
}

/** The pool of soft light a picture sits in: a blurred ellipse in the ink colour. */
export function SoftGlow({
  frame,
  opacity = 0.07,
  blur = 36
}: {
  frame: { left: number; top: number; width: number; height: number }
  opacity?: number
  blur?: number
}) {
  const c = useArtInk()
  const id = React.useMemo(() => nextId('glow'), [])
  const W = frame.width + blur * 2
  const H = frame.height + blur * 2
  return (
    <View
      pointerEvents="none"
      style={{ position: 'absolute', left: frame.left - blur, top: frame.top - blur, width: W, height: H }}
    >
      <Svg width={W} height={H}>
        <Defs>
          <RadialGradient id={id} cx="50%" cy="50%" rx="50%" ry="50%">
            <Stop offset="0" stopColor={c.glow} stopOpacity={opacity} />
            <Stop offset="0.55" stopColor={c.glow} stopOpacity={opacity * 0.5} />
            <Stop offset="1" stopColor={c.glow} stopOpacity={0} />
          </RadialGradient>
        </Defs>
        <Rect width={W} height={H} fill={`url(#${id})`} />
      </Svg>
    </View>
  )
}

/**
 * The stage an illustration is drawn on: a fixed box, invisible to screen
 * readers (the words under it carry the meaning). `scale` draws the picture
 * smaller (e.g. 0.75 in a compact spot) and shrinks the layout box with it,
 * as desktop's ArtStage does.
 */
export function ArtStage({
  width = 240,
  height = 168,
  scale = 1,
  children
}: {
  width?: number
  height?: number
  scale?: number
  children: React.ReactNode
}) {
  return (
    <View
      style={{ width: width * scale, height: height * scale }}
      accessibilityElementsHidden
      importantForAccessibility="no-hide-descendants"
      pointerEvents="none"
    >
      <View
        style={
          scale === 1 ? { width, height } : { width, height, transformOrigin: 'top left', transform: [{ scale }] }
        }
      >
        {children}
      </View>
    </View>
  )
}

/** Every illustration takes these: `scale` for compact spots. */
export interface ArtProps {
  scale?: number
}

type IconName = React.ComponentProps<typeof Ionicons>['name']

/**
 * A round mark: an icon in a disc, solid ink or soft. `arrow` draws a money
 * direction instead (desktop's diagonal arrows: up-right pay, down-left get paid).
 */
export function ArtDot({
  icon,
  arrow,
  size = 22,
  solid = false
}: {
  icon?: IconName
  arrow?: MoneyDirection
  size?: number
  solid?: boolean
}) {
  const c = useArtInk()
  const fg = solid ? c.onInk : c.ink
  return (
    <View
      style={[
        pieceStyles.dot,
        { width: size, height: size, borderRadius: size / 2, backgroundColor: solid ? c.ink : c.lineSoft }
      ]}
    >
      <View style={{ opacity: solid ? 1 : 0.6 }}>
        {arrow ? (
          <MoneyArrow direction={arrow} size={size * 0.55} color={fg} />
        ) : icon ? (
          <Ionicons name={icon} size={size * 0.55} color={fg} />
        ) : null}
      </View>
    </View>
  )
}

/** A card's resting tilt: a little perspective so the glass reads as an object. */
export const tilt = (deg: { rx?: number; ry?: number; rz?: number } = {}) => ({
  transform: [
    { perspective: 600 },
    { rotateX: `${deg.rx ?? 0}deg` },
    { rotateY: `${deg.ry ?? 0}deg` },
    { rotateZ: `${deg.rz ?? 0}deg` }
  ]
})

/**
 * A short word drawn on the art. Decoration (the stage hides it from screen
 * readers), so it keeps its size rather than following Dynamic Type, and
 * shrinks to fit rather than wrapping when a language runs long.
 */
export function ArtWord({
  children,
  size = 10,
  weight = '600',
  soft = false,
  maxWidth,
  style
}: {
  children: string
  size?: number
  weight?: '500' | '600' | '700'
  soft?: boolean
  maxWidth?: number
  style?: StyleProp<TextStyle>
}) {
  const c = useArtInk()
  return (
    <Text
      allowFontScaling={false}
      numberOfLines={1}
      adjustsFontSizeToFit
      minimumFontScale={0.7}
      style={[
        { fontSize: size, lineHeight: size * 1.3, fontWeight: weight, color: c.ink, opacity: soft ? 0.6 : 1, maxWidth },
        style
      ]}
    >
      {children}
    </Text>
  )
}

/** The browser's signature: a tiny glass address-bar pill with a lock and a site word. */
export function AddressPill({ word, width = 76 }: { word: string; width?: number }) {
  const c = useArtInk()
  return (
    <View style={[pieceStyles.address, { width, backgroundColor: c.lineSoft }]}>
      <Ionicons name="lock-closed" size={7} color={c.ink} style={{ opacity: 0.6 }} />
      <ArtWord size={8} soft maxWidth={width - 20}>
        {word}
      </ArtWord>
    </View>
  )
}

/** A glass chip with an optional icon and a word: tags, confirmations, results. */
export function ArtChip({
  word,
  icon,
  arrow,
  height = 24,
  solid = false,
  tone,
  style
}: {
  word: string
  icon?: IconName
  /** a money direction instead of an icon */
  arrow?: MoneyDirection
  height?: number
  /** inverted (ink fill), for the moment something is confirmed */
  solid?: boolean
  /** money coming in: filled in the money-in green. Money out stays ink (solid). */
  tone?: 'in'
  style?: StyleProp<ViewStyle>
}) {
  const c = useArtInk()
  const { colors } = useTheme()
  const toneFill = tone === 'in' ? colors.successAmount : undefined
  const filled = solid || !!toneFill
  const fg = toneFill ? colors.textOnAccent : solid ? c.onInk : c.ink
  return (
    <View
      style={[
        pieceStyles.chip,
        {
          height,
          borderRadius: height / 2,
          backgroundColor: toneFill ?? (solid ? c.ink : c.glassFill),
          borderColor: filled ? 'transparent' : c.glassRim,
          boxShadow: `0 6px 14px -4px ${c.shadow}`
        },
        style
      ]}
    >
      {arrow ? (
        <MoneyArrow direction={arrow} size={height * 0.5} color={fg} />
      ) : icon ? (
        <Ionicons name={icon} size={height * 0.5} color={fg} />
      ) : null}
      <ArtWord size={height * 0.42} style={{ color: fg }}>
        {word}
      </ArtWord>
    </View>
  )
}

/** The shadow a tilted card casts on the ground beneath it. */
export function GroundShadow({ left, top, width }: { left: number; top: number; width: number }) {
  const c = useArtInk()
  const id = React.useMemo(() => nextId('ground'), [])
  const h = 22
  return (
    <View pointerEvents="none" style={{ position: 'absolute', left, top, width, height: h }}>
      <Svg width={width} height={h}>
        <Defs>
          <RadialGradient id={id} cx="50%" cy="50%" rx="50%" ry="50%">
            <Stop offset="0" stopColor="#000000" stopOpacity={c.isDark ? 0.55 : 0.18} />
            <Stop offset="1" stopColor="#000000" stopOpacity={0} />
          </RadialGradient>
        </Defs>
        <Rect width={width} height={h} fill={`url(#${id})`} />
      </Svg>
    </View>
  )
}

const pieceStyles = StyleSheet.create({
  dot: { alignItems: 'center', justifyContent: 'center', flexShrink: 0 },
  address: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    height: 16,
    borderRadius: 8,
    paddingHorizontal: 7
  },
  chip: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    paddingHorizontal: 9,
    borderWidth: StyleSheet.hairlineWidth
  }
})
