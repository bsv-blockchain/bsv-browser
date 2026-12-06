/**
 * Search keywords with none of your own yet: a glass address bar types a
 * keyword and a search ("g bitcoin"), and a result card for the site it
 * stands for slides up under it. Resting frame: typed, card showing.
 */
import React, { useMemo, useState } from 'react'
import { StyleSheet, View } from 'react-native'
import Animated from 'react-native-reanimated'
import { Ionicons } from '@expo/vector-icons'
import { ArtStage, ArtWord, Bar, GlassCard, GroundShadow, SoftGlow, tilt, useArtInk } from './Glass'
import { caretBlink, resultLand, SLOW_MS, stackArrive, typeIn, typeSteps, useLoop, EASE_OUT } from './motion'

const TYPED = 'g bitcoin'

export function QuicklinkArt() {
  const c = useArtInk()
  const loop = useLoop()
  const [width, setWidth] = useState(0)
  const typing = useMemo(() => (width > 0 ? typeIn(Math.ceil(width)) : null), [width])
  return (
    <ArtStage width={250} height={160}>
      <SoftGlow frame={{ left: 45, top: 25, width: 160, height: 100 }} />
      <GroundShadow left={60} top={140} width={130} />
      <View style={styles.measure}>
        <View onLayout={e => setWidth(e.nativeEvent.layout.width)}>
          <ArtWord size={12} weight="600">
            {TYPED}
          </ArtWord>
        </View>
      </View>
      <View style={styles.center}>
        <View style={tilt({ rx: 14, ry: -10, rz: -2 })}>
          {/* the address bar */}
          <GlassCard width={172} height={36} radius={18} glint glintDelay={3000}>
            <View style={styles.field}>
              <View style={[styles.keyword, { backgroundColor: c.ink }]}>
                <Ionicons name="flash" size={10} color={c.onInk} />
              </View>
              <Animated.View
                style={[
                  styles.typed,
                  { width: width || undefined },
                  typing ? loop(typing, { duration: SLOW_MS, easing: typeSteps(TYPED.length) }) : null
                ]}
              >
                <ArtWord size={12} weight="600">
                  {TYPED}
                </ArtWord>
              </Animated.View>
              <Animated.View style={[styles.caret, { backgroundColor: c.ink }, loop(caretBlink, { duration: 900 })]} />
            </View>
          </GlassCard>
          {/* the site it opened */}
          <Animated.View style={[styles.result, loop(resultLand, { duration: SLOW_MS })]}>
            <GlassCard width={150} height={58}>
              <View style={styles.resultBody}>
                <Ionicons name="logo-google" size={16} color={c.ink} />
                <View style={{ gap: 5 }}>
                  <Bar width={74} />
                  <Bar width={50} soft />
                </View>
              </View>
            </GlassCard>
          </Animated.View>
          <Animated.View style={[styles.arrow, loop(stackArrive, { duration: SLOW_MS, easing: EASE_OUT })]}>
            <Ionicons name="arrow-down" size={14} color={c.ink} style={{ opacity: 0.6 }} />
          </Animated.View>
        </View>
      </View>
    </ArtStage>
  )
}

const styles = StyleSheet.create({
  measure: { position: 'absolute', opacity: 0, left: -1000 },
  center: { flex: 1, alignItems: 'center', justifyContent: 'center' },
  field: { flex: 1, flexDirection: 'row', alignItems: 'center', paddingHorizontal: 10, gap: 6 },
  keyword: { width: 18, height: 18, borderRadius: 9, alignItems: 'center', justifyContent: 'center' },
  typed: { overflow: 'hidden' },
  caret: { width: 1.5, height: 13, borderRadius: 1, marginLeft: -4 },
  result: { marginTop: 22, alignSelf: 'center' },
  resultBody: { flex: 1, flexDirection: 'row', alignItems: 'center', gap: 10, paddingHorizontal: 14 },
  arrow: { position: 'absolute', top: 40, alignSelf: 'center' }
})
