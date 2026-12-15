/**
 * Waiting for someone to accept a chat (or for your other device to add this one): you on the left,
 * them on the right, a dashed link between, an envelope crossing it, and a clock on their side
 * while they think about it.
 *
 * `device`: the two ends are this phone and your other device (a computer) instead of two people.
 * Resting frame (reduced motion): the envelope at the start of the link, the clock showing.
 */
import React from 'react'
import { StyleSheet, View } from 'react-native'
import Animated from 'react-native-reanimated'
import { Ionicons } from '@expo/vector-icons'
import { type ArtProps, ArtDot, ArtStage, Bar, GlassCard, GroundShadow, SoftGlow, tilt, useArtInk } from './Glass'
import { fadeHint, floatY, LOOP_MS, popIn, ripple, SLOW_MS, travel, useLoop } from './motion'

const LINK = 46
const across = travel(LINK - 22)

function End({ icon, width, height, faint, face }: { icon: React.ComponentProps<typeof Ionicons>['name']; width: number; height: number; faint?: boolean; face?: React.ReactNode }) {
  return (
    <GlassCard width={width} height={height} radius={16}>
      <View style={[styles.end, faint ? { opacity: 0.7 } : null]}>
        {face ?? <ArtDot icon={icon} size={26} solid={!faint} />}
        <Bar width={width - 38} height={5} soft={faint} />
        <Bar width={width - 52} height={4} soft />
      </View>
    </GlassCard>
  )
}

/** `you` and `them`: real avatars on the two cards (an icon when absent). */
export function WaitingArt({ device = false, scale, you, them }: ArtProps & { device?: boolean; you?: React.ReactNode; them?: React.ReactNode } = {}) {
  const c = useArtInk()
  const loop = useLoop()
  const link = c.isDark ? 'rgba(245,245,245,0.45)' : 'rgba(17,17,17,0.38)'
  return (
    <ArtStage width={270} height={176} scale={scale}>
      <SoftGlow frame={{ left: 24, top: 36, width: 222, height: 104 }} />
      <GroundShadow left={26} top={148} width={92} />
      <GroundShadow left={152} top={148} width={92} />
      <View style={styles.row}>
        <Animated.View style={loop(floatY, { duration: SLOW_MS })}>
          <View style={tilt({ rx: 10, ry: 16, rz: -3 })}>
            <End icon={device ? 'phone-portrait' : 'person'} width={86} height={92} face={you} />
          </View>
        </Animated.View>

        <View style={styles.link}>
          <View style={[styles.dashes, { borderColor: link }]} />
          <Animated.View style={[styles.letter, { backgroundColor: c.ink }, loop(across, { duration: LOOP_MS })]}>
            <Ionicons name="mail" size={11} color={c.onInk} />
          </Animated.View>
        </View>

        <Animated.View style={loop(floatY, { duration: SLOW_MS, delay: 600 })}>
          <View style={tilt({ rx: 10, ry: -16, rz: 3 })}>
            <End icon={device ? 'laptop' : 'person'} width={86} height={92} faint face={them} />
            {[0, 1600].map(d => (
              <Animated.View key={d} style={[styles.ring, { borderColor: c.ink }, loop(ripple, { duration: 3200, delay: d })]} />
            ))}
            <Animated.View style={[styles.clock, loop(popIn, { delay: 300 })]}>
              <GlassCard width={28} height={28} radius={14}>
                <View style={styles.fill}>
                  <Animated.View style={loop(fadeHint, { duration: SLOW_MS })}>
                    <Ionicons name="time-outline" size={16} color={c.ink} />
                  </Animated.View>
                </View>
              </GlassCard>
            </Animated.View>
          </View>
        </Animated.View>
      </View>
    </ArtStage>
  )
}

const styles = StyleSheet.create({
  row: { flex: 1, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', paddingTop: 8 },
  end: { flex: 1, alignItems: 'center', justifyContent: 'center', gap: 7 },
  link: { width: LINK, height: 26, flexDirection: 'row', alignItems: 'center', marginHorizontal: 6 },
  dashes: { flex: 1, height: 0, borderTopWidth: 2, borderStyle: 'dashed' },
  letter: { position: 'absolute', left: 0, width: 24, height: 20, borderRadius: 10, alignItems: 'center', justifyContent: 'center' },
  ring: { position: 'absolute', left: 3, top: 6, width: 80, height: 80, borderRadius: 40, borderWidth: 1.5, opacity: 0 },
  clock: { position: 'absolute', right: -10, top: -10 },
  fill: { flex: 1, alignItems: 'center', justifyContent: 'center' }
})
