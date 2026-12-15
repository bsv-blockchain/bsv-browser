/**
 * Illustrations for the screens added after the first set: page-load errors
 * (one picture per cause), an empty Downloads list, Reader view on a page that
 * isn't an article, and the private-browsing mark. Same technique and look as
 * the other pictures here: glass cards, monochrome ink, Reanimated CSS loops,
 * a readable resting frame under Reduce Motion, one-word labels.
 */
import React from 'react'
import { StyleSheet, View } from 'react-native'
import Animated, { css } from 'react-native-reanimated'
import { Ionicons } from '@expo/vector-icons'
import { useTranslation } from 'react-i18next'
import { ArtChip, ArtStage, Bar, GlassCard, GroundShadow, SoftGlow, tilt, useArtInk } from './Glass'
import {
  EASE_IN_OUT,
  EASE_OUT,
  LOOP_MS,
  SLOW_MS,
  fadeHint,
  labelAfter,
  labelBefore,
  lineWrite,
  popIn,
  ripple,
  sweep,
  useLoop
} from './motion'
import type { LoadErrorKind } from '@/stores/loadErrorStore'

type IconName = React.ComponentProps<typeof Ionicons>['name']

/* ───────────── shared motion ───────────── */

/** an hourglass turning over, then waiting */
const hourglassTurn = css.keyframes({
  '0%': { transform: [{ rotate: '0deg' }] },
  '18%': { transform: [{ rotate: '180deg' }] },
  '50%': { transform: [{ rotate: '180deg' }] },
  '68%': { transform: [{ rotate: '360deg' }] },
  '100%': { transform: [{ rotate: '360deg' }] }
})

/** a small shake, for a shield that won't hold */
const shake = css.keyframes({
  '0%': { transform: [{ translateX: 0 }] },
  '40%': { transform: [{ translateX: 0 }] },
  '44%': { transform: [{ translateX: -4 }] },
  '48%': { transform: [{ translateX: 4 }] },
  '52%': { transform: [{ translateX: -3 }] },
  '56%': { transform: [{ translateX: 0 }] },
  '100%': { transform: [{ translateX: 0 }] }
})

/** the two halves of a line pulling apart */
const splitLeft = css.keyframes({
  '0%': { transform: [{ translateX: 0 }, { rotate: '0deg' }] },
  '35%': { transform: [{ translateX: 0 }, { rotate: '0deg' }] },
  '45%': { transform: [{ translateX: -10 }, { rotate: '-12deg' }] },
  '85%': { transform: [{ translateX: -10 }, { rotate: '-12deg' }] },
  '100%': { transform: [{ translateX: 0 }, { rotate: '0deg' }] }
})
const splitRight = css.keyframes({
  '0%': { transform: [{ translateX: 0 }, { rotate: '0deg' }] },
  '35%': { transform: [{ translateX: 0 }, { rotate: '0deg' }] },
  '45%': { transform: [{ translateX: 10 }, { rotate: '12deg' }] },
  '85%': { transform: [{ translateX: 10 }, { rotate: '12deg' }] },
  '100%': { transform: [{ translateX: 0 }, { rotate: '0deg' }] }
})

/** a file card dropping into the tray, staying, then lifting away */
const dropIn = css.keyframes({
  '0%': { opacity: 0, transform: [{ translateY: -46 }] },
  '22%': { opacity: 1, transform: [{ translateY: 4 }] },
  '28%': { opacity: 1, transform: [{ translateY: 0 }] },
  '84%': { opacity: 1, transform: [{ translateY: 0 }] },
  '96%': { opacity: 0, transform: [{ translateY: 0 }] },
  '100%': { opacity: 0, transform: [{ translateY: -46 }] }
})

/** an arrow nudging down, pointing at the tray */
const nudgeDown = css.keyframes({
  '0%': { transform: [{ translateY: 0 }] },
  '50%': { transform: [{ translateY: 5 }] },
  '100%': { transform: [{ translateY: 0 }] }
})

/* ───────────── page-load errors ───────────── */

const ERROR_ICONS: Record<LoadErrorKind, IconName> = {
  offline: 'cloud-offline-outline',
  host: 'search',
  timeout: 'hourglass-outline',
  lost: 'git-commit-outline',
  insecure: 'shield-outline',
  generic: 'alert-circle-outline',
  dangerous: 'warning-outline'
}

/**
 * A page that didn't arrive, with the cause acted out on top: signal fading
 * (offline), a magnifier finding nothing (not found), an hourglass turning
 * (timed out), a line snapping (dropped), a shield shaking (insecure).
 */
export function ErrorArt({ kind }: { kind: LoadErrorKind }) {
  const c = useArtInk()
  const loop = useLoop()
  const { t } = useTranslation()

  const glyph = (() => {
    switch (kind) {
      case 'offline':
        return (
          <View style={styles.glyph}>
            {[0, 1, 2].map(i => (
              <Animated.View
                key={i}
                style={[
                  styles.ring,
                  { borderColor: c.ink, width: 34 + i * 18, height: 34 + i * 18, borderRadius: 17 + i * 9 },
                  loop(ripple, { duration: LOOP_MS, delay: i * 500 })
                ]}
              />
            ))}
            <Ionicons name={ERROR_ICONS.offline} size={30} color={c.ink} />
          </View>
        )
      case 'host':
        return (
          <Animated.View style={[styles.glyph, loop(sweep, { duration: SLOW_MS, easing: EASE_IN_OUT })]}>
            <Ionicons name="search" size={30} color={c.ink} />
          </Animated.View>
        )
      case 'timeout':
        return (
          <Animated.View style={[styles.glyph, loop(hourglassTurn, { duration: SLOW_MS, easing: EASE_IN_OUT })]}>
            <Ionicons name="hourglass-outline" size={30} color={c.ink} />
          </Animated.View>
        )
      case 'lost':
        return (
          <View style={[styles.glyph, { flexDirection: 'row' }]}>
            <Animated.View style={[styles.half, { backgroundColor: c.ink }, loop(splitLeft, { duration: LOOP_MS })]} />
            <Animated.View style={[styles.half, { backgroundColor: c.ink }, loop(splitRight, { duration: LOOP_MS })]} />
          </View>
        )
      case 'insecure':
        return (
          <Animated.View style={[styles.glyph, loop(shake, { duration: LOOP_MS })]}>
            <Ionicons name="shield-outline" size={32} color={c.ink} />
            <View style={styles.crack}>
              <Ionicons name="close" size={16} color={c.ink} />
            </View>
          </Animated.View>
        )
      case 'dangerous':
        return (
          <Animated.View style={[styles.glyph, loop(shake, { duration: LOOP_MS })]}>
            <Ionicons name="warning-outline" size={32} color={c.ink} />
          </Animated.View>
        )
      default:
        return (
          <View style={styles.glyph}>
            <Ionicons name="alert-circle-outline" size={30} color={c.ink} />
          </View>
        )
    }
  })()

  return (
    <ArtStage width={250} height={168}>
      <SoftGlow frame={{ left: 50, top: 22, width: 150, height: 112 }} />
      <GroundShadow left={64} top={148} width={122} />
      <View style={styles.center}>
        <View style={tilt({ rx: 12, ry: -8, rz: -2 })}>
          {/* the page that never arrived: its lines keep trying to write in */}
          <GlassCard width={150} height={112}>
            <View style={styles.pageBody}>
              <Bar width={70} height={8} />
              {[96, 110, 84].map((w, i) => (
                <Animated.View
                  key={i}
                  style={[{ transformOrigin: 'left' }, loop(lineWrite, { duration: SLOW_MS, delay: i * 250 })]}
                >
                  <Bar width={w} soft />
                </Animated.View>
              ))}
            </View>
          </GlassCard>
          <View style={styles.glyphWrap}>
            <GlassCard width={66} height={66} radius={33}>
              <View style={styles.glyphCenter}>{glyph}</View>
            </GlassCard>
          </View>
          <Animated.View style={[styles.errorChip, loop(popIn, { duration: LOOP_MS, easing: EASE_OUT })]}>
            <ArtChip word={t(`art_err_${kind}`)} solid height={22} />
          </Animated.View>
        </View>
      </View>
    </ArtStage>
  )
}

/* ───────────── empty Downloads ───────────── */

/** A file card drops into a glass tray and a "Saved" chip lands on it. */
export function DownloadsArt() {
  const c = useArtInk()
  const loop = useLoop()
  const { t } = useTranslation()
  return (
    <ArtStage width={250} height={168}>
      <SoftGlow frame={{ left: 55, top: 30, width: 140, height: 110 }} />
      <GroundShadow left={58} top={148} width={134} />
      <View style={styles.center}>
        <Animated.View style={[styles.arrow, loop(nudgeDown, { duration: 1800, easing: EASE_IN_OUT })]}>
          <Ionicons name="arrow-down" size={18} color={c.ink} style={{ opacity: 0.55 }} />
        </Animated.View>
        <Animated.View style={[styles.file, loop(dropIn, { duration: LOOP_MS, easing: EASE_OUT })]}>
          <GlassCard width={74} height={58} radius={12}>
            <View style={styles.fileBody}>
              <Ionicons name="document-text-outline" size={18} color={c.ink} />
              <Bar width={34} soft />
              <Bar width={24} soft />
            </View>
          </GlassCard>
        </Animated.View>
        <View style={tilt({ rx: 18 })}>
          <GlassCard width={150} height={46} radius={16} glint glintDelay={2400}>
            <View style={styles.trayLip}>
              <Bar width={110} height={4} soft />
            </View>
          </GlassCard>
        </View>
        <Animated.View style={[styles.savedChip, loop(popIn, { duration: LOOP_MS, easing: EASE_OUT })]}>
          <ArtChip word={t('art_saved')} icon="checkmark" solid height={22} />
        </Animated.View>
      </View>
    </ArtStage>
  )
}

/* ───────────── Reader view unavailable ───────────── */

/** A busy page tries to settle into a clean column of text, and can't quite. */
export function ReaderArt() {
  const c = useArtInk()
  const loop = useLoop()
  const { t } = useTranslation()
  return (
    <ArtStage width={250} height={168}>
      <SoftGlow frame={{ left: 55, top: 24, width: 140, height: 116 }} />
      <View style={styles.center}>
        <View style={tilt({ rx: 10, ry: 8, rz: 2 })}>
          <GlassCard width={132} height={120}>
            {/* before: a busy page (menus, boxes, scraps) */}
            <Animated.View style={[styles.busy, loop(labelBefore, { duration: SLOW_MS })]}>
              <View style={styles.busyRow}>
                <Bar width={30} height={6} />
                <Bar width={22} height={6} soft />
                <Bar width={26} height={6} soft />
              </View>
              <View style={styles.busyRow}>
                <View style={[styles.box, { backgroundColor: c.lineSoft }]} />
                <View style={{ gap: 6 }}>
                  <Bar width={50} soft />
                  <Bar width={40} soft />
                  <Bar width={46} soft />
                </View>
              </View>
              <View style={styles.busyRow}>
                <Bar width={36} soft />
                <View style={[styles.boxSmall, { backgroundColor: c.lineSoft }]} />
              </View>
            </Animated.View>
            {/* after: the clean column it hoped for, too thin to be an article */}
            <Animated.View style={[styles.clean, loop(labelAfter, { duration: SLOW_MS })]}>
              <Bar width={74} height={8} />
              <Bar width={96} soft />
              <Animated.View style={loop(fadeHint, { duration: 1600 })}>
                <Bar width={60} soft />
              </Animated.View>
            </Animated.View>
          </GlassCard>
        </View>
        <Animated.View style={[styles.readerChip, loop(popIn, { duration: SLOW_MS, easing: EASE_OUT, delay: 1600 })]}>
          <ArtChip word={t('art_article')} icon="reader-outline" height={22} />
        </Animated.View>
      </View>
    </ArtStage>
  )
}

/* ───────────── private-browsing mark (dark page, fixed colours) ───────────── */

const eyeOpen = css.keyframes({
  '0%': { opacity: 1 },
  '40%': { opacity: 1 },
  '50%': { opacity: 0 },
  '90%': { opacity: 0 },
  '100%': { opacity: 1 }
})
const eyeClosed = css.keyframes({
  '0%': { opacity: 0 },
  '42%': { opacity: 0 },
  '52%': { opacity: 1 },
  '88%': { opacity: 1 },
  '100%': { opacity: 0 }
})
const trailFade = css.keyframes({
  '0%': { opacity: 0.5, transform: [{ translateX: 0 }] },
  '60%': { opacity: 0, transform: [{ translateX: 18 }] },
  '100%': { opacity: 0, transform: [{ translateX: 18 }] }
})

/** The private page's mark: an eye closes, and the trail behind it fades away. */
export function PrivateMark({ ink, ring, fill }: { ink: string; ring: string; fill: string }) {
  const loop = useLoop()
  return (
    <View style={styles.privateWrap} accessibilityElementsHidden importantForAccessibility="no-hide-descendants">
      {[0, 1, 2].map(i => (
        <Animated.View
          key={i}
          style={[
            styles.trail,
            { backgroundColor: ink, left: 100 + i * 14, opacity: 0.4 - i * 0.12 },
            loop(trailFade, { duration: SLOW_MS, delay: i * 400 })
          ]}
        />
      ))}
      <View style={[styles.privateCircle, { backgroundColor: fill, borderColor: ring }]}>
        <Animated.View style={[StyleSheet.absoluteFill, styles.glyphCenter, loop(eyeOpen, { duration: SLOW_MS })]}>
          <Ionicons name="eye-outline" size={32} color={ink} />
        </Animated.View>
        <Animated.View style={[StyleSheet.absoluteFill, styles.glyphCenter, loop(eyeClosed, { duration: SLOW_MS })]}>
          <Ionicons name="eye-off-outline" size={32} color={ink} />
        </Animated.View>
      </View>
    </View>
  )
}

const styles = StyleSheet.create({
  center: { flex: 1, alignItems: 'center', justifyContent: 'center' },
  pageBody: { padding: 16, gap: 10 },
  glyphWrap: { position: 'absolute', left: 42, top: 26 },
  glyphCenter: { flex: 1, alignItems: 'center', justifyContent: 'center' },
  glyph: { alignItems: 'center', justifyContent: 'center' },
  ring: { position: 'absolute', borderWidth: 1.5 },
  half: { width: 18, height: 3, borderRadius: 2 },
  crack: { position: 'absolute', top: 7 },
  errorChip: { position: 'absolute', right: -24, top: -10 },
  arrow: { position: 'absolute', top: 6 },
  file: { position: 'absolute', top: 32, zIndex: 2 },
  fileBody: { flex: 1, padding: 10, gap: 5 },
  trayLip: { flex: 1, justifyContent: 'center', alignItems: 'center' },
  savedChip: { position: 'absolute', right: 34, top: 26 },
  busy: { position: 'absolute', top: 0, left: 0, right: 0, bottom: 0, padding: 14, gap: 12 },
  busyRow: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  box: { width: 34, height: 30, borderRadius: 6 },
  boxSmall: { width: 26, height: 14, borderRadius: 4 },
  clean: { position: 'absolute', top: 0, left: 0, right: 0, bottom: 0, padding: 16, gap: 10, justifyContent: 'center' },
  readerChip: { position: 'absolute', right: 28, top: 14 },
  privateWrap: { alignSelf: 'center', width: 120, height: 72, alignItems: 'center', justifyContent: 'center' },
  trail: { position: 'absolute', width: 10, height: 10, borderRadius: 5, top: 31 },
  privateCircle: {
    width: 72,
    height: 72,
    borderRadius: 36,
    borderWidth: StyleSheet.hairlineWidth,
    overflow: 'hidden'
  }
})

/* ───────────── Set up your wallet: the card's animated badge ───────────── */

/** a coin dropping into the wallet's slot, settling, then fading for the next */
const coinDrop = css.keyframes({
  '0%': { opacity: 0, transform: [{ translateY: -16 }, { scale: 0.9 }] },
  '18%': { opacity: 1, transform: [{ translateY: -10 }, { scale: 1 }] },
  '34%': { opacity: 1, transform: [{ translateY: 1 }, { scale: 1 }] },
  '40%': { opacity: 0, transform: [{ translateY: 3 }, { scale: 0.85 }] },
  '100%': { opacity: 0, transform: [{ translateY: 3 }, { scale: 0.85 }] }
})

/** the wallet giving a small nod as the coin lands */
const walletNod = css.keyframes({
  '0%': { transform: [{ translateY: 0 }, { scale: 1 }] },
  '34%': { transform: [{ translateY: 0 }, { scale: 1 }] },
  '40%': { transform: [{ translateY: 1.5 }, { scale: 0.96 }] },
  '50%': { transform: [{ translateY: 0 }, { scale: 1 }] },
  '100%': { transform: [{ translateY: 0 }, { scale: 1 }] }
})

/**
 * The "Set up your wallet" badge: a frosted glass disc (light and dark), the
 * wallet in ink, a coin dropping into it now and then, and a glint across the
 * glass. Decoration only; the card's text carries the meaning.
 */
export function WalletBadge({ size = 52 }: { size?: number }) {
  const c = useArtInk()
  const loop = useLoop()
  const icon = Math.round(size * 0.44)
  const coin = Math.round(size * 0.2)
  return (
    <View
      style={{ width: size, height: size }}
      accessibilityElementsHidden
      importantForAccessibility="no-hide-descendants"
      pointerEvents="none"
    >
      <GlassCard width={size} height={size} radius={size / 2} glint glintDelay={1200}>
        <View style={styles.glyphCenter}>
          <Animated.View style={loop(walletNod, { duration: LOOP_MS, easing: EASE_IN_OUT })}>
            <Ionicons name="wallet-outline" size={icon} color={c.ink} />
          </Animated.View>
          <Animated.View
            style={[
              {
                position: 'absolute',
                top: size * 0.22,
                width: coin,
                height: coin,
                borderRadius: coin / 2,
                backgroundColor: c.ink,
                alignItems: 'center',
                justifyContent: 'center'
              },
              // resting frame (Reduce Motion): no coin, just the wallet
              loop(coinDrop, { duration: LOOP_MS, easing: EASE_OUT }) ?? { opacity: 0 }
            ]}
          >
            <View style={{ width: coin * 0.42, height: 1.5, borderRadius: 1, backgroundColor: c.onInk }} />
          </Animated.View>
        </View>
      </GlassCard>
    </View>
  )
}
