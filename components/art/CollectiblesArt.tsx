/**
 * Collectibles: three glass cards fanned out like a hand of trading cards, the
 * front one carrying a diamond. Same look and motion as the other pictures in
 * this folder. A placeholder picture for the Collectibles tab until its real
 * contents arrive.
 */
import React from 'react'
import { StyleSheet, View } from 'react-native'
import Animated from 'react-native-reanimated'
import { Ionicons } from '@expo/vector-icons'
import { ArtStage, Bar, GlassCard, SoftGlow, tilt, useArtInk } from './Glass'
import { floatY, useLoop } from './motion'

export function CollectiblesArt() {
  const c = useArtInk()
  const loop = useLoop()
  return (
    <ArtStage width={250} height={168}>
      <SoftGlow frame={{ left: 55, top: 20, width: 140, height: 124 }} />
      <View style={styles.center}>
        <View style={[styles.card, tilt({ rz: -14 }), { left: 58, top: 30 }]}>
          <GlassCard width={74} height={100} />
        </View>
        <View style={[styles.card, tilt({ rz: 14 }), { left: 118, top: 30 }]}>
          <GlassCard width={74} height={100} />
        </View>
        <Animated.View style={[styles.card, { left: 86, top: 22 }, loop(floatY, { duration: 4800 })]}>
          <GlassCard width={78} height={108} glint>
            <View style={styles.face}>
              <Ionicons name="diamond-outline" size={30} color={c.ink} />
              <Bar width={40} />
            </View>
          </GlassCard>
        </Animated.View>
      </View>
    </ArtStage>
  )
}

const styles = StyleSheet.create({
  center: { flex: 1 },
  card: { position: 'absolute' },
  face: { flex: 1, alignItems: 'center', justifyContent: 'center', gap: 12 }
})
