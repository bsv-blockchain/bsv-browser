/**
 * Nothing wrong (desktop's HealthyArt): a glass wallet card wearing a shield
 * with a check. A scan line sweeps down over its rows and, once it has passed,
 * a "Healthy" chip lands. Resting frame: the card and its shield, no scan
 * line, the chip showing.
 */
import React from 'react'
import { StyleSheet, View } from 'react-native'
import Animated from 'react-native-reanimated'
import { Ionicons } from '@expo/vector-icons'
import { useTranslation } from 'react-i18next'
import Svg, { Defs, LinearGradient, Rect, Stop } from 'react-native-svg'
import { type ArtProps, ArtChip, ArtDot, ArtStage, Bar, GlassCard, GroundShadow, SoftGlow, tilt, useArtInk } from './Glass'
import { chipConfirm, EASE_IN_OUT, EASE_OUT, floatY, scanDown, SLOW_MS, useLoop } from './motion'

const CARD_W = 156
const CARD_H = 112
const sweep = scanDown(CARD_H - 18)

export function HealthyArt({ scale }: ArtProps = {}) {
  const c = useArtInk()
  const loop = useLoop()
  const { t } = useTranslation()
  return (
    <ArtStage width={250} height={176} scale={scale}>
      <SoftGlow frame={{ left: 50, top: 30, width: 150, height: 110 }} />
      <GroundShadow left={58} top={150} width={136} />
      <View style={styles.center}>
        <Animated.View style={loop(floatY, { duration: SLOW_MS })}>
          <View style={tilt({ rx: 14, ry: -10, rz: -2 })}>
            <GlassCard width={CARD_W} height={CARD_H} glint glintDelay={3000}>
              <View style={styles.rows}>
                <View style={styles.row}>
                  <ArtDot icon="wallet-outline" solid />
                  <Bar width={64} height={7} />
                </View>
                {[84, 70, 92].map((w, i) => (
                  <View key={i} style={[styles.row, styles.indent]}>
                    <View style={[styles.bullet, { backgroundColor: c.line }]} />
                    <Bar width={w} soft />
                  </View>
                ))}
              </View>
              {/* the scan line, clipped to the glass */}
              <View style={styles.clip} pointerEvents="none">
                <Animated.View style={[styles.scan, loop(sweep, { easing: EASE_IN_OUT })]}>
                  <Svg width={CARD_W} height={16}>
                    <Defs>
                      <LinearGradient id="healthy-scan" x1="0" y1="0" x2="0" y2="1">
                        <Stop offset="0" stopColor={c.glow} stopOpacity={0} />
                        <Stop offset="1" stopColor={c.glow} stopOpacity={0.1} />
                      </LinearGradient>
                    </Defs>
                    <Rect width={CARD_W} height={16} fill="url(#healthy-scan)" />
                  </Svg>
                  <View style={[styles.scanLine, { backgroundColor: c.ink }]} />
                </Animated.View>
              </View>
            </GlassCard>
            {/* the shield */}
            <View style={styles.shield}>
              <GlassCard width={40} height={40} radius={20}>
                <View style={styles.fill}>
                  <Ionicons name="shield-checkmark-outline" size={22} color={c.ink} />
                </View>
              </GlassCard>
            </View>
          </View>
        </Animated.View>
        <Animated.View style={[styles.chip, loop(chipConfirm, { easing: EASE_OUT })]}>
          <ArtChip word={t('art_healthy')} icon="checkmark" solid height={22} />
        </Animated.View>
      </View>
    </ArtStage>
  )
}

const styles = StyleSheet.create({
  center: { flex: 1, alignItems: 'center', justifyContent: 'center' },
  rows: { paddingHorizontal: 12, paddingTop: 14, gap: 11 },
  row: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  indent: { paddingLeft: 4 },
  bullet: { width: 6, height: 6, borderRadius: 3 },
  clip: { position: 'absolute', left: 0, right: 0, top: 0, bottom: 0, borderRadius: 14, overflow: 'hidden' },
  scan: { position: 'absolute', left: 0, right: 0, top: 0, height: 18, opacity: 0 },
  scanLine: { marginHorizontal: 8, height: 2, borderRadius: 1, opacity: 0.45 },
  shield: { position: 'absolute', right: -14, top: -14 },
  fill: { flex: 1, alignItems: 'center', justifyContent: 'center' },
  chip: { position: 'absolute', right: 26, bottom: 18 }
})
