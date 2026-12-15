/**
 * Trust, with no certifiers yet: a glass certificate card whose seal is
 * stamped on, a check ticking in, and two people who'd vouch drifting in
 * beside it. Resting frame: sealed and checked.
 */
import React from 'react'
import { StyleSheet, View } from 'react-native'
import Animated from 'react-native-reanimated'
import { Ionicons } from '@expo/vector-icons'
import { ArtStage, Bar, GlassCard, GroundShadow, SoftGlow, tilt, useArtInk } from './Glass'
import { chipIn, floatY, popIn, ripple, SLOW_MS, useLoop } from './motion'

export function CertifiersArt() {
  const c = useArtInk()
  const loop = useLoop()
  return (
    <ArtStage width={250} height={168}>
      <SoftGlow frame={{ left: 45, top: 30, width: 160, height: 110 }} />
      <GroundShadow left={56} top={146} width={130} />
      <View style={styles.row}>
        <Animated.View style={loop(floatY, { duration: SLOW_MS })}>
          <View style={tilt({ rx: 14, ry: 14, rz: 2 })}>
            <GlassCard width={128} height={104} glint glintDelay={2400}>
              <View style={styles.cert}>
                <View style={styles.sealWrap}>
                  <Animated.View style={[styles.ring, { borderColor: c.ink }, loop(ripple, { delay: 900 })]} />
                  <View style={[styles.seal, { backgroundColor: c.ink }]}>
                    <Ionicons name="ribbon-outline" size={16} color={c.onInk} />
                  </View>
                </View>
                <Bar width={80} />
                <Bar width={56} soft />
              </View>
              <Animated.View
                style={[
                  styles.check,
                  { backgroundColor: c.glassFill, borderColor: c.glassRim },
                  loop(popIn, { delay: 600 })
                ]}
              >
                <Ionicons name="checkmark" size={13} color={c.ink} />
              </Animated.View>
            </GlassCard>
          </View>
        </Animated.View>
        <View style={styles.people}>
          {['person-outline', 'business-outline'].map((icon, i) => (
            <Animated.View key={icon} style={loop(chipIn, { delay: 300 + i * 400 })}>
              <GlassCard width={40} height={40} radius={20}>
                <View style={styles.person}>
                  <Ionicons name={icon as any} size={17} color={c.ink} />
                </View>
              </GlassCard>
            </Animated.View>
          ))}
        </View>
      </View>
    </ArtStage>
  )
}

const styles = StyleSheet.create({
  row: { flex: 1, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 16 },
  cert: { flex: 1, alignItems: 'center', justifyContent: 'center', gap: 8 },
  sealWrap: { alignItems: 'center', justifyContent: 'center', marginBottom: 2 },
  ring: { position: 'absolute', width: 36, height: 36, borderRadius: 18, borderWidth: 1.5 },
  seal: { width: 32, height: 32, borderRadius: 16, alignItems: 'center', justifyContent: 'center' },
  check: {
    position: 'absolute',
    right: -8,
    top: -8,
    width: 26,
    height: 26,
    borderRadius: 13,
    borderWidth: StyleSheet.hairlineWidth,
    alignItems: 'center',
    justifyContent: 'center'
  },
  people: { gap: 10 },
  person: { flex: 1, alignItems: 'center', justifyContent: 'center' }
})
