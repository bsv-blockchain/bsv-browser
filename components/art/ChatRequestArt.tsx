/**
 * Someone wants to chat: their request card arrives over the faint shape of another, with an
 * Accept pill (solid) and a Decline pill (soft), and a fingertip taps Accept.
 * Resting frame (reduced motion): the card in place, no tap.
 */
import React from 'react'
import { StyleSheet, View } from 'react-native'
import Animated from 'react-native-reanimated'
import { Ionicons } from '@expo/vector-icons'
import { type ArtProps, ArtDot, ArtStage, Bar, GlassCard, GroundShadow, SoftGlow, tilt, useArtInk } from './Glass'
import { cardArrive, EASE_OUT, floatY, popIn, SLOW_MS, tap, useLoop } from './motion'

export function ChatRequestArt({ scale }: ArtProps = {}) {
  const c = useArtInk()
  const loop = useLoop()
  return (
    <ArtStage width={250} height={172} scale={scale}>
      <SoftGlow frame={{ left: 50, top: 30, width: 150, height: 108 }} />
      <GroundShadow left={58} top={146} width={136} />
      <View style={styles.center}>
        <Animated.View style={loop(floatY, { duration: SLOW_MS })}>
          <View style={tilt({ rx: 14, ry: 12, rz: 3 })}>
            <View style={styles.behind}>
              <GlassCard width={148} height={96} radius={14} />
            </View>
            <Animated.View style={loop(cardArrive, { easing: EASE_OUT })}>
              <GlassCard width={168} height={104} glint glintDelay={2600}>
                <View style={styles.card}>
                  <View style={styles.row}>
                    <ArtDot icon="person" size={26} solid />
                    <View style={styles.lines}>
                      <Bar width={64} height={5} />
                      <Bar width={42} height={4} soft />
                    </View>
                    <Ionicons name="chatbubble-ellipses-outline" size={18} color={c.ink} style={{ opacity: 0.7 }} />
                  </View>
                  <View style={styles.row}>
                    <View style={[styles.pill, { backgroundColor: c.ink }]}>
                      <Bar width={26} height={4} style={{ backgroundColor: c.onInk }} />
                      <Animated.View style={[styles.tap, { borderColor: c.ink }, loop(tap, { delay: 600 })]} />
                    </View>
                    <View style={[styles.pill, { backgroundColor: c.lineSoft }]}>
                      <Bar width={26} height={4} />
                    </View>
                  </View>
                </View>
              </GlassCard>
            </Animated.View>
          </View>
        </Animated.View>
        <Animated.View style={[styles.badge, loop(popIn, { delay: 300 })]}>
          <GlassCard width={32} height={32} radius={16}>
            <View style={styles.fill}>
              <Ionicons name="checkmark" size={16} color={c.ink} />
            </View>
          </GlassCard>
        </Animated.View>
      </View>
    </ArtStage>
  )
}

const styles = StyleSheet.create({
  center: { flex: 1, alignItems: 'center', justifyContent: 'center' },
  behind: { position: 'absolute', left: 10, top: -12, opacity: 0.5 },
  card: { flex: 1, padding: 14, justifyContent: 'space-between' },
  row: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  lines: { flex: 1, gap: 6 },
  pill: { flex: 1, height: 28, borderRadius: 14, alignItems: 'center', justifyContent: 'center' },
  tap: { position: 'absolute', width: 34, height: 34, borderRadius: 17, borderWidth: 2, opacity: 0 },
  badge: { position: 'absolute', right: 22, top: 12 },
  fill: { flex: 1, alignItems: 'center', justifyContent: 'center' }
})
