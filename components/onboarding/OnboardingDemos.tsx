/**
 * The animated demo cards in the first-run tour, after Brave's: a dark card
 * acting out the feature, with a cursor dot doing the tapping. Drawn with
 * plain views on Reanimated CSS keyframes (one shared 4.8 s beat), so they run
 * on the UI thread and hold a readable still frame under Reduce Motion.
 *
 * The card follows the theme: dark ink on a light card in light mode, light ink
 * on a near-black card in dark mode (Brave's look). Every colour comes from
 * useDemoPalette, so both versions are the same drawing.
 */
import React from 'react'
import { Platform, StyleSheet, Text, View } from 'react-native'
import Animated, { css } from 'react-native-reanimated'
import { Ionicons } from '@expo/vector-icons'
import { useTranslation } from 'react-i18next'
import { SearchEngineIcon } from '@/components/browser/SearchEngineIcon'
import { EASE_IN_OUT, EASE_OUT, LOOP_MS, useLoop } from '@/components/art/motion'
import { useTheme } from '@bsv/expo-wallet-toolbox/core/theme/ThemeContext'

export const DEMO_W = 300
export const DEMO_H = 240

/** The card's colours for the current theme. `a(o)` is the ink at opacity o. */
export function useDemoPalette() {
  const { isDark } = useTheme()
  const rgb = isDark ? '244,245,247' : '22,23,26'
  const a = (o: number) => `rgba(${rgb},${o})`
  return {
    isDark,
    a,
    bg: isDark ? '#16171A' : '#F2F3F5',
    cardRim: isDark ? 'rgba(255,255,255,0.08)' : 'rgba(21,24,30,0.08)',
    ink: isDark ? '#F4F5F7' : '#16171A',
    line: a(isDark ? 0.16 : 0.13),
    lineSoft: a(isDark ? 0.09 : 0.07),
    panel: isDark ? '#24262B' : '#FFFFFF',
    rim: isDark ? 'rgba(255,255,255,0.10)' : 'rgba(21,24,30,0.10)',
    surface: isDark ? 'rgba(255,255,255,0.08)' : 'rgba(255,255,255,0.85)',
    shadow: isDark ? 'rgba(0,0,0,0.5)' : 'rgba(21,24,30,0.14)',
    cursor: isDark ? 'rgba(255,255,255,0.85)' : 'rgba(22,23,26,0.78)',
    cursorRing: isDark ? 'rgba(255,255,255,0.35)' : 'rgba(22,23,26,0.22)'
  }
}

/* ───────────── shared pieces ───────────── */

function Line({ w, soft, style }: { w: number | `${number}%`; soft?: boolean; style?: object }) {
  const p = useDemoPalette()
  return <View style={[{ width: w, height: 7, borderRadius: 4, backgroundColor: soft ? p.lineSoft : p.line }, style]} />
}

function Word({ children, size = 11, weight = '600', color, style }: any) {
  const p = useDemoPalette()
  color = color ?? p.ink
  return (
    <Text
      allowFontScaling={false}
      numberOfLines={1}
      adjustsFontSizeToFit
      minimumFontScale={0.7}
      style={[{ fontSize: size, fontWeight: weight, color }, style]}
    >
      {children}
    </Text>
  )
}

/** A cursor dot that glides from `from` to `to`, taps, and fades out. */
function Cursor({ from, to, tapAt = 0.34 }: { from: [number, number]; to: [number, number]; tapAt?: number }) {
  const loop = useLoop()
  const pct = (x: number) => `${Math.round(x * 100)}%`
  const keyframes = React.useMemo(
    () =>
      css.keyframes({
        '0%': { opacity: 0, transform: [{ translateX: from[0] }, { translateY: from[1] }, { scale: 1 }] },
        '8%': { opacity: 1, transform: [{ translateX: from[0] }, { translateY: from[1] }, { scale: 1 }] },
        [pct(tapAt - 0.04)]: { opacity: 1, transform: [{ translateX: to[0] }, { translateY: to[1] }, { scale: 1 }] },
        [pct(tapAt)]: { opacity: 1, transform: [{ translateX: to[0] }, { translateY: to[1] }, { scale: 0.72 }] },
        [pct(tapAt + 0.05)]: { opacity: 1, transform: [{ translateX: to[0] }, { translateY: to[1] }, { scale: 1 }] },
        '70%': { opacity: 0, transform: [{ translateX: to[0] }, { translateY: to[1] }, { scale: 1 }] },
        '100%': { opacity: 0, transform: [{ translateX: from[0] }, { translateY: from[1] }, { scale: 1 }] }
      }),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [from[0], from[1], to[0], to[1], tapAt]
  )
  const style = loop(keyframes, { duration: LOOP_MS, easing: EASE_IN_OUT })
  const p = useDemoPalette()
  return (
    <Animated.View
      pointerEvents="none"
      style={[
        styles.cursor,
        { backgroundColor: p.cursor, borderColor: p.cursorRing, boxShadow: `0 4px 12px ${p.shadow}` },
        // resting frame (Reduce Motion): parked on the target
        !style && { transform: [{ translateX: to[0] }, { translateY: to[1] }] },
        style
      ]}
    />
  )
}

/** Appears just after the tap and stays until the loop resets. */
const afterTap = css.keyframes({
  '0%': { opacity: 0, transform: [{ scale: 0.6 }] },
  '36%': { opacity: 0, transform: [{ scale: 0.6 }] },
  '42%': { opacity: 1, transform: [{ scale: 1.08 }] },
  '46%': { opacity: 1, transform: [{ scale: 1 }] },
  '86%': { opacity: 1, transform: [{ scale: 1 }] },
  '94%': { opacity: 0, transform: [{ scale: 1 }] },
  '100%': { opacity: 0, transform: [{ scale: 0.6 }] }
})

/** Visible until the tap, then gone until the loop resets. */
const beforeTap = css.keyframes({
  '0%': { opacity: 1 },
  '36%': { opacity: 1 },
  '40%': { opacity: 0 },
  '94%': { opacity: 0 },
  '100%': { opacity: 1 }
})

function Done({
  word,
  icon,
  style
}: {
  word: string
  icon: React.ComponentProps<typeof Ionicons>['name']
  style?: object
}) {
  const loop = useLoop()
  const p = useDemoPalette()
  return (
    <Animated.View
      style={[
        styles.doneChip,
        { backgroundColor: p.ink },
        style,
        loop(afterTap, { duration: LOOP_MS, easing: EASE_OUT })
      ]}
    >
      <Ionicons name={icon} size={14} color={p.bg} />
      <Word size={12} weight="700" color={p.bg}>
        {word}
      </Word>
    </Animated.View>
  )
}

/* ───────────── Pay with a tap ───────────── */

const sheetUp = css.keyframes({
  '0%': { transform: [{ translateY: 130 }] },
  '12%': { transform: [{ translateY: 0 }] },
  '84%': { transform: [{ translateY: 0 }] },
  '96%': { transform: [{ translateY: 130 }] },
  '100%': { transform: [{ translateY: 130 }] }
})

export function PayDemo({ accent }: { accent: string }) {
  const { t } = useTranslation()
  const loop = useLoop()
  const p = useDemoPalette()
  return (
    <View style={styles.stage}>
      {/* the page */}
      <View style={styles.page}>
        <Line w={120} style={{ marginBottom: 12, height: 10 }} />
        <Line w="92%" soft style={{ marginBottom: 8 }} />
        <Line w="84%" soft style={{ marginBottom: 8 }} />
        <Line w="88%" soft style={{ marginBottom: 8 }} />
        <Line w="60%" soft />
      </View>
      {/* the payment sheet */}
      <Animated.View
        style={[
          styles.sheet,
          { backgroundColor: p.panel, borderColor: p.rim, boxShadow: `0 -8px 24px ${p.shadow}` },
          loop(sheetUp, { duration: LOOP_MS, easing: EASE_OUT })
        ]}
      >
        <View style={styles.sheetRow}>
          <View style={[styles.siteDot, { backgroundColor: p.line }]}>
            <Ionicons name="newspaper-outline" size={14} color={p.ink} />
          </View>
          <View style={{ flex: 1 }}>
            <Word size={12}>{t('onb_demo_article')}</Word>
            <Word size={10} weight="500" color={p.a(0.6)}>
              news.example
            </Word>
          </View>
          <Word size={15} weight="700">
            {t('onb_demo_sats')}
          </Word>
        </View>
        <View style={[styles.button, { backgroundColor: accent }]}>
          <Animated.View style={loop(beforeTap, { duration: LOOP_MS })}>
            <Word size={13} weight="700" color="#fff">
              {t('onb_demo_pay')}
            </Word>
          </Animated.View>
          <Animated.View style={[StyleSheet.absoluteFill, styles.center, loop(afterTap, { duration: LOOP_MS })]}>
            <Ionicons name="checkmark" size={18} color="#fff" />
          </Animated.View>
        </View>
      </Animated.View>
      <Done word={t('onb_demo_paid')} icon="checkmark-circle" style={{ top: 18, right: 18 }} />
      <Cursor from={[230, 40]} to={[150, 196]} />
    </View>
  )
}

/* ───────────── Sign in without passwords ───────────── */

const formDim = css.keyframes({
  '0%': { opacity: 1 },
  '38%': { opacity: 1 },
  '46%': { opacity: 0.25 },
  '88%': { opacity: 0.25 },
  '100%': { opacity: 1 }
})

const profileIn = css.keyframes({
  '0%': { opacity: 0, transform: [{ translateY: 16 }] },
  '40%': { opacity: 0, transform: [{ translateY: 16 }] },
  '50%': { opacity: 1, transform: [{ translateY: 0 }] },
  '86%': { opacity: 1, transform: [{ translateY: 0 }] },
  '94%': { opacity: 0, transform: [{ translateY: 0 }] },
  '100%': { opacity: 0, transform: [{ translateY: 16 }] }
})

export function SignInDemo({ accent }: { accent: string }) {
  const { t } = useTranslation()
  const loop = useLoop()
  const p = useDemoPalette()
  const field = { backgroundColor: p.lineSoft, borderColor: p.rim }
  return (
    <View style={styles.stage}>
      <Animated.View style={[styles.form, loop(formDim, { duration: LOOP_MS })]}>
        <Word size={10} weight="500" color={p.a(0.6)} style={{ marginBottom: 4 }}>
          {t('onb_demo_email')}
        </Word>
        <View style={[styles.field, field]} />
        <Word size={10} weight="500" color={p.a(0.6)} style={{ marginBottom: 4, marginTop: 10 }}>
          {t('onb_demo_password')}
        </Word>
        <View style={[styles.field, field, styles.fieldStruck]}>
          <Ionicons name="key-outline" size={12} color={p.a(0.35)} />
          <View style={[styles.strike, { backgroundColor: p.a(0.35) }]} />
        </View>
        <View style={[styles.button, { backgroundColor: accent, marginTop: 16 }]}>
          <Ionicons name="wallet-outline" size={14} color="#fff" />
          <Word size={12} weight="700" color="#fff">
            {t('onb_demo_with_wallet')}
          </Word>
        </View>
      </Animated.View>
      <Animated.View
        style={[
          styles.profile,
          { backgroundColor: p.panel, borderColor: p.rim, boxShadow: `0 10px 24px ${p.shadow}` },
          loop(profileIn, { duration: LOOP_MS, easing: EASE_OUT })
        ]}
      >
        <View style={[styles.avatar, { backgroundColor: accent }]}>
          <Ionicons name="person" size={18} color="#fff" />
        </View>
        <View style={{ flex: 1, gap: 6 }}>
          <Line w={90} />
          <Line w={130} soft />
        </View>
      </Animated.View>
      <Done word={t('onb_demo_signed_in')} icon="checkmark-circle" style={{ top: 18, right: 18 }} />
      <Cursor from={[240, 30]} to={[150, 174]} />
    </View>
  )
}

/* ───────────── Add to your Dock / home screen ───────────── */

const ICON = 40
const GRID_GAP = 22

const dragToDock = css.keyframes({
  '0%': { transform: [{ translateX: 0 }, { translateY: 0 }, { scale: 1 }] },
  '14%': { transform: [{ translateX: 0 }, { translateY: 0 }, { scale: 1 }] },
  '20%': { transform: [{ translateX: 0 }, { translateY: -4 }, { scale: 1.12 }] },
  '52%': { transform: [{ translateX: 57 }, { translateY: 145 }, { scale: 1.12 }] },
  '58%': { transform: [{ translateX: 57 }, { translateY: 149 }, { scale: 1 }] },
  '88%': { transform: [{ translateX: 57 }, { translateY: 149 }, { scale: 1 }] },
  '96%': { transform: [{ translateX: 0 }, { translateY: 0 }, { scale: 0.9 }] },
  '100%': { transform: [{ translateX: 0 }, { translateY: 0 }, { scale: 1 }] }
})

const wiggle = css.keyframes({
  '0%': { transform: [{ rotateZ: '0deg' }] },
  '16%': { transform: [{ rotateZ: '0deg' }] },
  '19%': { transform: [{ rotateZ: '-3deg' }] },
  '22%': { transform: [{ rotateZ: '3deg' }] },
  '25%': { transform: [{ rotateZ: '-2deg' }] },
  '28%': { transform: [{ rotateZ: '0deg' }] },
  '100%': { transform: [{ rotateZ: '0deg' }] }
})

const slotFade = css.keyframes({
  '0%': { opacity: 1 },
  '52%': { opacity: 1 },
  '58%': { opacity: 0 },
  '90%': { opacity: 0 },
  '100%': { opacity: 1 }
})

export function DockDemo({ accent }: { accent: string }) {
  const { t } = useTranslation()
  const loop = useLoop()
  const grid = Array.from({ length: 8 })
  const gridLeft = (DEMO_W - (4 * ICON + 3 * GRID_GAP)) / 2
  // the app sits at grid slot 1 (row 0, column 1); the empty dock slot is column 2
  const appLeft = gridLeft + (ICON + GRID_GAP)
  const appTop = 26
  const anim = loop(dragToDock, { duration: LOOP_MS, easing: EASE_IN_OUT })
  const p = useDemoPalette()
  return (
    <View style={styles.stage}>
      {grid.map((_, i) =>
        i === 1 ? null : (
          <View
            key={i}
            style={[
              styles.appIcon,
              {
                left: gridLeft + (i % 4) * (ICON + GRID_GAP),
                top: appTop + Math.floor(i / 4) * (ICON + 24),
                backgroundColor: p.lineSoft
              }
            ]}
          />
        )
      )}
      {/* the dock */}
      <View style={[styles.dock, { backgroundColor: p.surface, borderColor: p.rim }]}>
        {[0, 1, 2, 3].map(i =>
          i === 2 ? (
            <Animated.View
              key={i}
              style={[styles.dockSlot, { borderColor: p.a(0.35) }, loop(slotFade, { duration: LOOP_MS })]}
            />
          ) : (
            <View key={i} style={[styles.dockIcon, { backgroundColor: p.line }]} />
          )
        )}
      </View>
      {/* BSV Browser, being dragged */}
      <Animated.View
        style={[
          styles.appIcon,
          { left: appLeft, top: appTop, backgroundColor: accent, zIndex: 2 },
          anim ?? { transform: [{ translateX: 57 }, { translateY: 149 }] }
        ]}
      >
        <Animated.View style={[styles.center, { flex: 1 }, loop(wiggle, { duration: LOOP_MS })]}>
          <Ionicons name="compass" size={22} color="#fff" />
        </Animated.View>
      </Animated.View>
      <Word size={10} weight="600" color={p.a(0.6)} style={styles.dockLabel}>
        {Platform.OS === 'ios' ? t('onb_demo_dock') : t('onb_demo_home_screen')}
      </Word>
    </View>
  )
}

/* ───────────── Search engine (static preview of the address bar, driven by the choice) ───────────── */

export function PreviewDemo({ engine, engineId, accent }: { engine: string; engineId: string; accent: string }) {
  const p = useDemoPalette()
  const bar = (
    <View style={[styles.previewBar, { backgroundColor: p.isDark ? 'rgba(255,255,255,0.10)' : p.panel }]}>
      <SearchEngineIcon id={engineId} size={16} />
      <Word size={11} weight="500" color={p.a(0.75)}>
        {engine}
      </Word>
    </View>
  )
  return (
    <View style={styles.stage}>
      <View
        style={[
          styles.previewPhone,
          { borderColor: p.a(0.22), backgroundColor: p.isDark ? 'rgba(255,255,255,0.03)' : 'rgba(255,255,255,0.6)' }
        ]}
      >
        <View style={{ flex: 1, padding: 14, gap: 8 }}>
          <Line w={110} style={{ height: 10, marginBottom: 4 }} />
          <Line w="90%" soft />
          <Line w="80%" soft />
          <Line w="86%" soft />
          <View style={[styles.previewAccent, { backgroundColor: accent }]} />
        </View>
        {bar}
      </View>
    </View>
  )
}

const styles = StyleSheet.create({
  stage: { width: DEMO_W, height: DEMO_H, overflow: 'hidden' },
  center: { alignItems: 'center', justifyContent: 'center' },
  cursor: {
    position: 'absolute',
    borderWidth: 3,
    left: -11,
    top: -11,
    width: 22,
    height: 22,
    borderRadius: 11,
    zIndex: 5
  },
  page: { position: 'absolute', left: 22, right: 22, top: 26 },
  sheet: {
    position: 'absolute',
    borderWidth: StyleSheet.hairlineWidth,
    left: 14,
    right: 14,
    bottom: 12,
    padding: 14,
    borderRadius: 18
  },
  sheetRow: { flexDirection: 'row', alignItems: 'center', gap: 10, marginBottom: 12 },
  siteDot: {
    width: 28,
    height: 28,
    borderRadius: 8,
    alignItems: 'center',
    justifyContent: 'center'
  },
  button: {
    height: 38,
    borderRadius: 12,
    flexDirection: 'row',
    gap: 6,
    alignItems: 'center',
    justifyContent: 'center'
  },
  doneChip: {
    position: 'absolute',
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    paddingHorizontal: 10,
    height: 26,
    borderRadius: 13,
    zIndex: 4
  },
  form: { position: 'absolute', left: 36, right: 36, top: 34 },
  field: {
    borderWidth: StyleSheet.hairlineWidth,
    height: 28,
    borderRadius: 8
  },
  fieldStruck: { flexDirection: 'row', alignItems: 'center', paddingHorizontal: 8 },
  strike: { position: 'absolute', left: 6, right: 6, top: 13, height: 1.5 },
  profile: {
    position: 'absolute',
    borderWidth: StyleSheet.hairlineWidth,
    left: 30,
    right: 30,
    top: 92,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    padding: 14,
    borderRadius: 16
  },
  avatar: { width: 38, height: 38, borderRadius: 19, alignItems: 'center', justifyContent: 'center' },
  appIcon: { position: 'absolute', width: ICON, height: ICON, borderRadius: 11, overflow: 'hidden' },
  dock: {
    position: 'absolute',
    borderWidth: StyleSheet.hairlineWidth,
    left: 40,
    right: 40,
    bottom: 14,
    height: 62,
    borderRadius: 22,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-evenly'
  },
  dockIcon: { width: ICON, height: ICON, borderRadius: 11 },
  dockSlot: {
    width: ICON,
    height: ICON,
    borderRadius: 11,
    borderWidth: 1.5,
    borderStyle: 'dashed'
  },
  dockLabel: { position: 'absolute', bottom: 80, alignSelf: 'center', left: 0, right: 0, textAlign: 'center' },
  previewPhone: {
    position: 'absolute',
    left: 70,
    right: 70,
    top: 14,
    bottom: 14,
    borderRadius: 22,
    borderWidth: 1.5,
    overflow: 'hidden',
    padding: 6
  },
  previewBar: {
    height: 30,
    borderRadius: 15,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    paddingHorizontal: 10
  },
  previewAccent: { width: 60, height: 22, borderRadius: 8, marginTop: 8, opacity: 0.9 }
})
