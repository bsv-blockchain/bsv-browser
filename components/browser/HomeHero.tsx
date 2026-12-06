/**
 * The top of the home page (Brave's new-tab page pattern): a slow ambient
 * backdrop, the "Your browser / wallet / identity" line carried over from the
 * old web landing page, and a glass card of real numbers from this device.
 */
import React, { useMemo } from 'react'
import { StyleSheet, Text, View, useWindowDimensions } from 'react-native'
import { useTranslation } from 'react-i18next'
import { Ionicons } from '@expo/vector-icons'
import Animated, { css } from 'react-native-reanimated'
import Svg, { Defs, RadialGradient, Rect, Stop } from 'react-native-svg'
import { useTheme } from '@bsv/expo-wallet-toolbox/core/theme/ThemeContext'
import { radii, spacing, typography } from '@bsv/expo-wallet-toolbox/core/theme/tokens'
import { EASE_IN_OUT, EASE_OUT, useLoop } from '@/components/art/motion'

const WORD_MS = 2600

const wordCycle = css.keyframes({
  '0%': { opacity: 0, transform: [{ translateY: 18 }] },
  '6%': { opacity: 1, transform: [{ translateY: 0 }] },
  '30%': { opacity: 1, transform: [{ translateY: 0 }] },
  '36%': { opacity: 0, transform: [{ translateY: -18 }] },
  '100%': { opacity: 0, transform: [{ translateY: -18 }] }
})

const driftA = css.keyframes({
  '0%': { transform: [{ translateX: 0 }, { translateY: 0 }, { scale: 1 }] },
  '50%': { transform: [{ translateX: 40 }, { translateY: 30 }, { scale: 1.15 }] },
  '100%': { transform: [{ translateX: 0 }, { translateY: 0 }, { scale: 1 }] }
})

const driftB = css.keyframes({
  '0%': { transform: [{ translateX: 0 }, { translateY: 0 }, { scale: 1.1 }] },
  '50%': { transform: [{ translateX: -50 }, { translateY: -20 }, { scale: 0.95 }] },
  '100%': { transform: [{ translateX: 0 }, { translateY: 0 }, { scale: 1.1 }] }
})

function Blob({ size, color, opacity, id }: { size: number; color: string; opacity: number; id: string }) {
  return (
    <Svg width={size} height={size}>
      <Defs>
        <RadialGradient id={id} cx="50%" cy="50%" rx="50%" ry="50%">
          <Stop offset="0" stopColor={color} stopOpacity={opacity} />
          <Stop offset="0.6" stopColor={color} stopOpacity={opacity * 0.35} />
          <Stop offset="1" stopColor={color} stopOpacity={0} />
        </RadialGradient>
      </Defs>
      <Rect width={size} height={size} fill={`url(#${id})`} />
    </Svg>
  )
}

/** Two soft pools of light drifting behind the page: the accent and the ink. */
export function HomeBackdrop() {
  const { colors, isDark } = useTheme()
  const { width } = useWindowDimensions()
  const loop = useLoop()
  const size = width * 1.3
  return (
    <View
      style={StyleSheet.absoluteFill}
      pointerEvents="none"
      accessibilityElementsHidden
      importantForAccessibility="no-hide-descendants"
    >
      <Animated.View
        style={[
          { position: 'absolute', top: -size * 0.45, left: -size * 0.35 },
          loop(driftA, { duration: 22000, easing: EASE_IN_OUT })
        ]}
      >
        <Blob size={size} color={colors.accent} opacity={isDark ? 0.28 : 0.16} id="home-blob-a" />
      </Animated.View>
      <Animated.View
        style={[
          { position: 'absolute', top: size * 0.05, right: -size * 0.55 },
          loop(driftB, { duration: 28000, easing: EASE_IN_OUT })
        ]}
      >
        <Blob size={size} color={isDark ? '#9AA3B5' : '#5B6478'} opacity={isDark ? 0.16 : 0.1} id="home-blob-b" />
      </Animated.View>
    </View>
  )
}

/** "Your browser" → "Your wallet" → "Your identity", on a loop. */
export function HomeHeadline() {
  const { t } = useTranslation()
  const { colors } = useTheme()
  const loop = useLoop()
  const words = [t('home_hero_browser'), t('home_hero_wallet'), t('home_hero_identity')]
  const animated = loop(wordCycle, { duration: WORD_MS * words.length }) !== null
  return (
    <View style={styles.headline} accessible accessibilityRole="header" accessibilityLabel={t('home_hero_a11y')}>
      {animated ? (
        words.map((word, i) => (
          <Animated.Text
            key={word}
            numberOfLines={1}
            adjustsFontSizeToFit
            style={[
              styles.headlineText,
              { color: colors.textPrimary, position: i === 0 ? 'relative' : 'absolute' },
              loop(wordCycle, { duration: WORD_MS * words.length, delay: i * WORD_MS, easing: EASE_OUT })
            ]}
          >
            {word}
          </Animated.Text>
        ))
      ) : (
        <Text numberOfLines={1} adjustsFontSizeToFit style={[styles.headlineText, { color: colors.textPrimary }]}>
          {words[0]}
        </Text>
      )}
    </View>
  )
}

/** Brave shows trackers blocked; this shows what the browser actually knows locally. */
export function HomeStats({
  sitesThisWeek,
  bookmarks,
  tabs
}: {
  sitesThisWeek: number
  bookmarks: number
  tabs: number
}) {
  const { t } = useTranslation()
  const { colors, isDark } = useTheme()
  const stats = useMemo(
    () => [
      { value: sitesThisWeek, label: t('home_stat_sites') },
      { value: bookmarks, label: t('home_stat_bookmarks') },
      { value: tabs, label: t('home_stat_tabs') }
    ],
    [sitesThisWeek, bookmarks, tabs, t]
  )
  return (
    <View
      style={[
        styles.stats,
        {
          backgroundColor: isDark ? 'rgba(255,255,255,0.06)' : 'rgba(255,255,255,0.72)',
          borderColor: isDark ? 'rgba(255,255,255,0.12)' : 'rgba(21,24,30,0.08)',
          boxShadow: isDark ? '0 12px 28px -10px rgba(0,0,0,0.6)' : '0 12px 28px -12px rgba(21,24,30,0.18)'
        }
      ]}
    >
      {stats.map((s, i) => (
        <View
          key={s.label}
          style={[
            styles.stat,
            i > 0 && { borderLeftWidth: StyleSheet.hairlineWidth, borderLeftColor: colors.separator }
          ]}
          accessible
          accessibilityLabel={`${s.value} ${s.label}`}
        >
          <Text style={[styles.statValue, { color: colors.textPrimary }]}>{s.value}</Text>
          <Text numberOfLines={2} style={[styles.statLabel, { color: colors.textSecondary }]}>
            {s.label}
          </Text>
        </View>
      ))}
    </View>
  )
}

const styles = StyleSheet.create({
  headline: { marginHorizontal: spacing.xl, marginBottom: spacing.lg, minHeight: 44, justifyContent: 'center' },
  headlineText: {
    fontSize: 34,
    lineHeight: 42,
    fontWeight: '800',
    letterSpacing: -0.8,
    textAlign: 'center',
    top: 0,
    left: 0,
    right: 0
  },
  stats: {
    flexDirection: 'row',
    marginHorizontal: spacing.md,
    paddingVertical: spacing.md,
    borderRadius: radii.lg,
    borderWidth: StyleSheet.hairlineWidth
  },
  stat: { flex: 1, alignItems: 'center', paddingHorizontal: spacing.sm },
  statValue: { fontSize: 26, lineHeight: 32, fontWeight: '700', fontVariant: ['tabular-nums'] },
  statLabel: { ...typography.caption1, textAlign: 'center', marginTop: 2 }
})

/**
 * The home page in miniature, for its card in the tab grid. Drawn natively:
 * a screenshot would show the web page loading underneath (the default
 * homepage), not the home page drawn over it. Private tabs get their own mark.
 */
export function HomeTabPreview({ isPrivate }: { isPrivate?: boolean }) {
  const { t } = useTranslation()
  const { colors, isDark } = useTheme()
  if (isPrivate) {
    return (
      <View style={[previewStyles.root, previewStyles.center, { backgroundColor: colors.background }]}>
        <Ionicons name="eye-off-outline" size={26} color={colors.textSecondary} />
        <Text style={[previewStyles.privateText, { color: colors.textSecondary }]} numberOfLines={1}>
          {t('private_tab')}
        </Text>
      </View>
    )
  }
  return (
    <View style={[previewStyles.root, { backgroundColor: colors.background }]}>
      <View style={previewStyles.blob} pointerEvents="none">
        <Blob size={220} color={colors.accent} opacity={isDark ? 0.3 : 0.18} id="home-preview-blob" />
      </View>
      <Text style={[previewStyles.headline, { color: colors.textPrimary }]} numberOfLines={1} adjustsFontSizeToFit>
        {t('home_hero_browser')}
      </Text>
      <View
        style={[
          previewStyles.stats,
          {
            backgroundColor: isDark ? 'rgba(255,255,255,0.06)' : 'rgba(255,255,255,0.8)',
            borderColor: isDark ? 'rgba(255,255,255,0.12)' : 'rgba(21,24,30,0.08)'
          }
        ]}
      >
        {[0, 1, 2].map(i => (
          <View key={i} style={previewStyles.stat}>
            <View style={[previewStyles.statValue, { backgroundColor: colors.textPrimary }]} />
            <View style={[previewStyles.statLabel, { backgroundColor: colors.separator }]} />
          </View>
        ))}
      </View>
      <View style={[previewStyles.line, { backgroundColor: colors.separator, width: '40%' }]} />
      <View style={[previewStyles.card, { borderColor: colors.separator }]} />
    </View>
  )
}

const previewStyles = StyleSheet.create({
  root: { flex: 1, overflow: 'hidden', paddingHorizontal: 10, paddingTop: 22 },
  center: { alignItems: 'center', justifyContent: 'center', paddingTop: 0 },
  blob: { position: 'absolute', top: -110, left: -80 },
  headline: { fontSize: 15, fontWeight: '800', letterSpacing: -0.3, textAlign: 'center', marginBottom: 10 },
  stats: { flexDirection: 'row', borderRadius: 8, borderWidth: StyleSheet.hairlineWidth, paddingVertical: 7 },
  stat: { flex: 1, alignItems: 'center', gap: 4 },
  statValue: { width: 8, height: 8, borderRadius: 2, opacity: 0.8 },
  statLabel: { width: 26, height: 3, borderRadius: 2 },
  line: { height: 4, borderRadius: 2, marginTop: 14 },
  card: { height: 26, borderRadius: 8, borderWidth: 1, borderStyle: 'dashed', marginTop: 8 },
  privateText: { fontSize: 12, marginTop: 6 }
})
