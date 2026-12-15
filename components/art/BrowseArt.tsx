/**
 * The Bookmarks & history sheet with nothing in it: both halves of the sheet
 * in one picture. A page arrives on a small stack (history) and a ribbon drops
 * onto it (bookmarks), with the visit marked by a clock. Resting frame: the
 * stack, the ribbon and the clock.
 */
import React from 'react'
import { StyleSheet, View } from 'react-native'
import Animated from 'react-native-reanimated'
import { Ionicons } from '@expo/vector-icons'
import { useTranslation } from 'react-i18next'
import { AddressPill, ArtStage, Bar, GlassCard, GroundShadow, SoftGlow, tilt, useArtInk } from './Glass'
import { EASE_OUT, floatY, popIn, ribbonDrop, SLOW_MS, stackArrive, useLoop } from './motion'

const W = 132
const H = 100

export function BrowseArt() {
  const c = useArtInk()
  const loop = useLoop()
  const { t } = useTranslation()

  return (
    <ArtStage width={250} height={176}>
      <SoftGlow frame={{ left: 55, top: 28, width: 140, height: 115 }} />
      <GroundShadow left={60} top={150} width={130} />
      <View style={styles.center}>
        <View style={tilt({ rx: 16, ry: -12, rz: -4 })}>
          {/* earlier visits, behind */}
          <Animated.View style={[styles.back, loop(floatY, { duration: SLOW_MS, delay: 400 })]}>
            <GlassCard width={W - 16} height={H - 12} style={{ opacity: 0.6 }}>
              <View style={styles.body}>
                <AddressPill word={t('art_docs')} width={64} />
              </View>
            </GlassCard>
          </Animated.View>

          {/* the page just visited, then kept */}
          <Animated.View style={loop(stackArrive, { easing: EASE_OUT })}>
            <GlassCard width={W} height={H} glint glintDelay={2200}>
              <View style={styles.body}>
                <AddressPill word={t('art_news')} />
                <Bar width={96} />
                <Bar width={74} />
                <Bar width={52} soft />
              </View>
              <Animated.View style={[styles.ribbon, loop(ribbonDrop, { delay: 700 })]}>
                <View style={[styles.ribbonBody, { backgroundColor: c.ink }]} />
                <View style={[styles.ribbonNotch, { borderBottomColor: c.glassOpaque }]} />
              </Animated.View>
            </GlassCard>
          </Animated.View>
        </View>

        <Animated.View style={[styles.clock, loop(popIn, { delay: 300 })]}>
          <GlassCard width={32} height={32} radius={16}>
            <View style={styles.clockIcon}>
              <Ionicons name="time-outline" size={16} color={c.ink} />
            </View>
          </GlassCard>
        </Animated.View>
      </View>
    </ArtStage>
  )
}

const styles = StyleSheet.create({
  center: { flex: 1, alignItems: 'center', justifyContent: 'center' },
  back: { position: 'absolute', left: 16, top: -16 },
  body: { padding: 10, gap: 8 },
  ribbon: { position: 'absolute', top: -2, right: 12, width: 14, height: 26, alignItems: 'center' },
  ribbonBody: { width: 14, height: 26, borderTopLeftRadius: 2, borderTopRightRadius: 2 },
  ribbonNotch: {
    position: 'absolute',
    bottom: 0,
    width: 0,
    height: 0,
    borderLeftWidth: 7,
    borderRightWidth: 7,
    borderBottomWidth: 6,
    borderLeftColor: 'transparent',
    borderRightColor: 'transparent'
  },
  clock: { position: 'absolute', left: 40, bottom: 26 },
  clockIcon: { flex: 1, alignItems: 'center', justifyContent: 'center' }
})
