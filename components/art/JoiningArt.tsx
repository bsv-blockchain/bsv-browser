/**
 * Setting up a chat's encryption: a glass chat card has its lines written one by one while a scan
 * line passes down it, then a lock pops onto its corner and ripples once. Reads as "securing".
 * Resting frame (reduced motion): the lines drawn and the lock showing, no scan line.
 */
import React from 'react'
import { StyleSheet, View } from 'react-native'
import Animated from 'react-native-reanimated'
import { Ionicons } from '@expo/vector-icons'
import { type ArtProps, ArtDot, ArtStage, Bar, GlassCard, GroundShadow, SoftGlow, tilt, useArtInk } from './Glass'
import { chipConfirm, floatY, lineWrite, ripple, scanDown, SLOW_MS, useLoop } from './motion'

const CARD_H = 104
const scan = scanDown(CARD_H - 8)

export function JoiningArt({ scale }: ArtProps = {}) {
  const c = useArtInk()
  const loop = useLoop()
  return (
    <ArtStage width={250} height={172} scale={scale}>
      <SoftGlow frame={{ left: 50, top: 28, width: 150, height: 112 }} />
      <GroundShadow left={56} top={146} width={138} />
      <View style={styles.center}>
        <Animated.View style={loop(floatY, { duration: SLOW_MS })}>
          <View style={tilt({ rx: 12, ry: -12, rz: 2 })}>
            <GlassCard width={158} height={CARD_H} radius={16} glint glintDelay={2400}>
              <View style={styles.card}>
                <View style={styles.head}>
                  <ArtDot icon="person" size={24} />
                  <Bar width={52} height={5} />
                </View>
                {[96, 112, 72].map((w, i) => (
                  <Animated.View key={w} style={[{ transformOrigin: 'left' }, loop(lineWrite, { delay: i * 260 })]}>
                    <Bar width={w} height={5} soft={i > 0} />
                  </Animated.View>
                ))}
              </View>
              <Animated.View style={[styles.scan, { backgroundColor: c.ink }, loop(scan)]} pointerEvents="none" />
            </GlassCard>
            <View style={styles.lock}>
              <Animated.View style={[styles.ring, { borderColor: c.ink }, loop(ripple, { duration: 3200, delay: 3000 })]} />
              <Animated.View style={[styles.lockDot, { backgroundColor: c.ink }, loop(chipConfirm)]}>
                <Ionicons name="lock-closed" size={14} color={c.onInk} />
              </Animated.View>
            </View>
          </View>
        </Animated.View>
      </View>
    </ArtStage>
  )
}

const styles = StyleSheet.create({
  center: { flex: 1, alignItems: 'center', justifyContent: 'center' },
  card: { flex: 1, padding: 14, gap: 9 },
  head: { flexDirection: 'row', alignItems: 'center', gap: 8, marginBottom: 2 },
  scan: { position: 'absolute', left: 8, right: 8, top: 4, height: 2, borderRadius: 1, opacity: 0 },
  lock: { position: 'absolute', right: -12, bottom: -12, width: 30, height: 30, alignItems: 'center', justifyContent: 'center' },
  lockDot: { width: 30, height: 30, borderRadius: 15, alignItems: 'center', justifyContent: 'center' },
  ring: { position: 'absolute', width: 30, height: 30, borderRadius: 15, borderWidth: 1.5, opacity: 0 }
})
