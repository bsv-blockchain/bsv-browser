/**
 * Something didn't load (desktop's ErrorArt): a glass page whose lines keep
 * trying to write in, a cloud with a slash on a glass disc in front of it, and
 * a "Retry" chip that pops in beside it, pointing at the button under the picture.
 * Resting frame: the page's lines written, the cloud showing, the chip in place.
 */
import React from 'react'
import { StyleSheet, View } from 'react-native'
import Animated from 'react-native-reanimated'
import { Ionicons } from '@expo/vector-icons'
import { useTranslation } from 'react-i18next'
import { type ArtProps, ArtChip, ArtStage, Bar, GlassCard, GroundShadow, SoftGlow, tilt, useArtInk } from './Glass'
import { EASE_OUT, flicker, lineWrite, LOOP_MS, popIn, SLOW_MS, useLoop } from './motion'

export function ErrorArt({ scale }: ArtProps = {}) {
  const c = useArtInk()
  const loop = useLoop()
  const { t } = useTranslation()
  return (
    <ArtStage width={250} height={168} scale={scale}>
      <SoftGlow frame={{ left: 50, top: 22, width: 150, height: 112 }} />
      <GroundShadow left={64} top={148} width={122} />
      <View style={styles.center}>
        <View style={tilt({ rx: 12, ry: -8, rz: -2 })}>
          {/* the page that never arrived: its lines keep trying to write in */}
          <GlassCard width={150} height={112}>
            <View style={styles.page}>
              <Bar width={70} height={8} />
              {[96, 110, 84].map((width, i) => (
                <Animated.View
                  key={i}
                  style={[styles.line, loop(lineWrite, { duration: SLOW_MS, delay: i * 250 })]}
                >
                  <Bar width={width} soft />
                </Animated.View>
              ))}
            </View>
          </GlassCard>
          {/* the connection that dropped */}
          <View style={styles.cloud}>
            <GlassCard width={62} height={62} radius={31}>
              <View style={styles.fill}>
                <Animated.View style={loop(flicker, { duration: LOOP_MS, easing: 'linear' })}>
                  <Ionicons name="cloud-offline-outline" size={28} color={c.ink} />
                </Animated.View>
              </View>
            </GlassCard>
          </View>
          <Animated.View style={[styles.chip, loop(popIn, { duration: LOOP_MS, easing: EASE_OUT })]}>
            <ArtChip word={t('retry')} icon="refresh" solid height={22} />
          </Animated.View>
        </View>
      </View>
    </ArtStage>
  )
}

const styles = StyleSheet.create({
  center: { flex: 1, alignItems: 'center', justifyContent: 'center' },
  page: { padding: 16, gap: 10 },
  line: { transformOrigin: 'left' },
  cloud: { position: 'absolute', right: -26, top: -18 },
  fill: { flex: 1, alignItems: 'center', justifyContent: 'center' },
  chip: { position: 'absolute', left: -18, bottom: -12 }
})
