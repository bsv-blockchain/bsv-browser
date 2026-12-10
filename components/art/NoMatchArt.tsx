/**
 * A search that found nothing: a glass search field types a word letter by
 * letter, the cursor blinking, then a "0" lands on it over a faint list. It
 * reads as a search at a glance, and differs from "nothing yet" on purpose.
 * Resting frame: the word typed, the 0 showing.
 */
import React, { useMemo, useState } from 'react'
import { StyleSheet, View } from 'react-native'
import Animated from 'react-native-reanimated'
import { Ionicons } from '@expo/vector-icons'
import { useTranslation } from 'react-i18next'
import { type ArtProps, ArtStage, ArtWord, Bar, GlassCard, GroundShadow, SoftGlow, tilt, useArtInk } from './Glass'
import { caretBlink, fadeHint, resultLand, SLOW_MS, typeIn, typeSteps, useLoop } from './motion'

const FIELD_W = 168

export function NoMatchArt({ scale }: ArtProps = {}) {
  const c = useArtInk()
  const loop = useLoop()
  const { t } = useTranslation()
  const word = t('art_search_word')
  // the typed word's real width, measured once, so the reveal ends on its last letter
  const [wordWidth, setWordWidth] = useState(0)
  const typing = useMemo(() => (wordWidth > 0 ? typeIn(Math.ceil(wordWidth)) : null), [wordWidth])
  const onInk = c.onInk

  return (
    <ArtStage width={250} height={168} scale={scale}>
      <SoftGlow frame={{ left: 45, top: 25, width: 160, height: 110 }} />
      <GroundShadow left={60} top={146} width={130} />

      {/* measure the word off-screen */}
      <View style={styles.measure}>
        <View onLayout={e => setWordWidth(e.nativeEvent.layout.width)}>
          <ArtWord size={11} weight="600">
            {word}
          </ArtWord>
        </View>
      </View>

      <View style={styles.center}>
        <View style={tilt({ rx: 14, ry: -10, rz: -2 })}>
          {/* the list underneath, looked through and found wanting */}
          <GlassCard width={148} height={84} style={styles.list}>
            <View style={styles.listBody}>
              {[0, 1, 2].map(i => (
                <Animated.View
                  key={i}
                  style={[styles.row, { opacity: 0.3 }, loop(fadeHint, { duration: SLOW_MS, delay: i * 500 })]}
                >
                  <View style={[styles.rowDot, { backgroundColor: c.line }]} />
                  <Bar width={74 - i * 12} />
                </Animated.View>
              ))}
            </View>
          </GlassCard>

          {/* the search */}
          <GlassCard width={FIELD_W} height={36} radius={18} glint glintDelay={3000} style={styles.field}>
            <View style={styles.fieldBody}>
              <Ionicons name="search" size={13} color={c.ink} style={{ opacity: 0.7 }} />
              <Animated.View
                style={[
                  styles.typed,
                  { width: wordWidth || undefined },
                  typing ? loop(typing, { duration: SLOW_MS, easing: typeSteps(word.length) }) : null
                ]}
              >
                <ArtWord size={11} weight="600">
                  {word}
                </ArtWord>
              </Animated.View>
              <Animated.View style={[styles.caret, { backgroundColor: c.ink }, loop(caretBlink, { duration: 900 })]} />
            </View>
            <Animated.View style={[styles.zero, { backgroundColor: c.ink }, loop(resultLand, { duration: SLOW_MS })]}>
              <ArtWord size={10} weight="700" style={{ color: onInk }}>
                0
              </ArtWord>
            </Animated.View>
          </GlassCard>
        </View>
      </View>
    </ArtStage>
  )
}

const styles = StyleSheet.create({
  measure: { position: 'absolute', opacity: 0, left: -1000, top: 0 },
  center: { flex: 1, alignItems: 'center', justifyContent: 'center' },
  list: { position: 'absolute', left: 10, top: 26 },
  listBody: { padding: 14, paddingTop: 22, gap: 11 },
  row: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  rowDot: { width: 12, height: 12, borderRadius: 6 },
  field: { marginTop: -46 },
  fieldBody: { flex: 1, flexDirection: 'row', alignItems: 'center', paddingHorizontal: 12, gap: 6 },
  typed: { overflow: 'hidden' },
  caret: { width: 1.5, height: 13, borderRadius: 1, marginLeft: -4 },
  zero: {
    position: 'absolute',
    right: 6,
    top: 6,
    width: 24,
    height: 24,
    borderRadius: 12,
    alignItems: 'center',
    justifyContent: 'center'
  }
})
