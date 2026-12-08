/**
 * No contacts yet (desktop's ContactsArt): two contact cards fan out from a
 * stack (opaque, so the cards don't show through each other), the front one is
 * starred, and a "+" person floats beside it, ready to be added.
 * Resting frame: the stack fanned, the star on, the add mark beside it.
 */
import React from 'react'
import { StyleSheet, View } from 'react-native'
import Animated from 'react-native-reanimated'
import { Ionicons } from '@expo/vector-icons'
import { type ArtProps, ArtDot, ArtStage, Bar, GlassCard, GroundShadow, SoftGlow, tilt, useArtInk } from './Glass'
import { cardArrive, floatY, popIn, SLOW_MS, useLoop } from './motion'

/** One contact card; a card further back is set back by dimming only what's drawn on it. */
function ContactCard({ width = 132, star = false, depth = 0 }: { width?: number; star?: boolean; depth?: number }) {
  const c = useArtInk()
  const loop = useLoop()
  return (
    <GlassCard width={width} height={52} radius={14} glint={star} glintDelay={2200} style={{ backgroundColor: c.glassOpaque }}>
      <View style={[styles.card, { opacity: 1 - depth * 0.25 }]}>
        <ArtDot icon="person" size={28} solid={star} />
        <View style={styles.lines}>
          <Bar width={star ? 56 : 46} height={5} />
          <Bar width={34} height={4} soft />
        </View>
        {star ? (
          <Animated.View style={loop(popIn, { delay: 500 })}>
            <Ionicons name="star" size={14} color={c.ink} />
          </Animated.View>
        ) : null}
      </View>
    </GlassCard>
  )
}

export function ContactsArt({ scale }: ArtProps = {}) {
  const c = useArtInk()
  const loop = useLoop()
  return (
    <ArtStage width={250} height={172} scale={scale}>
      <SoftGlow frame={{ left: 50, top: 28, width: 150, height: 112 }} />
      <GroundShadow left={56} top={146} width={138} />
      <View style={styles.center}>
        <View style={[styles.stack, tilt({ rx: 14, ry: -10, rz: -2 })]}>
          <View style={[styles.abs, { left: 26, top: 6 }]}>
            <ContactCard width={118} depth={2} />
          </View>
          <View style={[styles.abs, { left: 14, top: 36 }]}>
            <ContactCard width={126} depth={1} />
          </View>
          <Animated.View style={[styles.abs, { left: 0, top: 68 }, loop(cardArrive)]}>
            <ContactCard width={140} star />
          </Animated.View>
        </View>
        <Animated.View style={[styles.add, loop(floatY, { duration: SLOW_MS })]}>
          <GlassCard width={36} height={36} radius={18}>
            <View style={styles.fill}>
              <Ionicons name="person-add-outline" size={18} color={c.ink} />
            </View>
          </GlassCard>
        </Animated.View>
      </View>
    </ArtStage>
  )
}

const styles = StyleSheet.create({
  center: { flex: 1, alignItems: 'center', justifyContent: 'center' },
  stack: { width: 170, height: 128 },
  abs: { position: 'absolute' },
  card: { flex: 1, flexDirection: 'row', alignItems: 'center', gap: 9, paddingHorizontal: 10 },
  lines: { flex: 1, gap: 6 },
  add: { position: 'absolute', right: 26, top: 20 },
  fill: { flex: 1, alignItems: 'center', justifyContent: 'center' }
})
