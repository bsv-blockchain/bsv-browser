/**
 * Copy from BSV Desktop, in pictures (the same family as BSV Desktop's CopyArt): a glass computer
 * on the left, this phone on the right, a dashed link between them.
 *
 * - intro: a wallet chip crosses from the computer and the phone gets a check.
 * - searching: rings spread from the phone, looking for the computer.
 * - copying: record chips stream across, one after another.
 * - done: both rest; the phone wears a solid check.
 * - offline: the link is broken, with a slashed dot in the gap.
 *
 * Resting frames (reduced motion, via useLoop): one chip midway, a faint ring, the check.
 *
 * `reverse`: this phone sends to the computer (Copy to computer): the chips travel the other way
 * and the computer gets the check.
 */
import React from 'react'
import { StyleSheet, View } from 'react-native'
import Animated from 'react-native-reanimated'
import { Ionicons } from '@expo/vector-icons'
import { ArtStage, Bar, GlassCard, GroundShadow, SoftGlow, tilt, useArtInk } from './Glass'
import { chipConfirm, fadeHint, floatY, LOOP_MS, ripple, SLOW_MS, travel, useLoop } from './motion'

export type CopyArtMode = 'intro' | 'searching' | 'copying' | 'done' | 'offline'

const LINK = 58
const across = travel(LINK - 20)

export function CopyArt({ mode = 'intro', reverse = false }: { mode?: CopyArtMode, reverse?: boolean }) {
  const c = useArtInk()
  const loop = useLoop()
  // the link between the two: stronger than a skeleton line, so it reads on the grey Settings background too
  const link = c.isDark ? 'rgba(245,245,245,0.45)' : 'rgba(17,17,17,0.38)'
  const chip = (delay: number, icon: keyof typeof Ionicons.glyphMap) => (
    <Animated.View key={delay} style={[styles.chip, { backgroundColor: c.ink }, loop(across, { duration: LOOP_MS, delay })]}>
      <Ionicons name={icon} size={11} color={c.onInk} style={reverse ? styles.unflip : undefined} />
    </Animated.View>
  )

  return (
    <ArtStage width={270} height={176}>
      <SoftGlow frame={{ left: 24, top: 36, width: 222, height: 104 }} />
      <GroundShadow left={22} top={150} width={110} />
      <GroundShadow left={186} top={150} width={62} />

      <View style={styles.row}>
        {/* the computer */}
        <Animated.View style={loop(floatY, { duration: SLOW_MS })}>
          <View style={tilt({ rx: 10, ry: 18, rz: -3 })}>
            <GlassCard width={112} height={76} radius={10} glint={mode === 'intro' || mode === 'done'} glintDelay={1200}>
              <View style={styles.screen}>
                <View style={styles.titleRow}>
                  <View style={[styles.dot, { backgroundColor: c.ink }]}><Ionicons name="laptop-outline" size={11} color={c.onInk} /></View>
                  <Bar width={44} height={5} />
                </View>
                <Bar width={70} height={5} soft />
                <Bar width={56} height={5} soft />
              </View>
            </GlassCard>
            <View style={[styles.base, { backgroundColor: c.line }]} />
            {reverse && (mode === 'intro' || mode === 'copying' || mode === 'done') && (
              <Animated.View style={[styles.check, { backgroundColor: c.ink }, mode === 'done' ? null : loop(chipConfirm, { delay: mode === 'copying' ? 3600 : 0 })]}>
                <Ionicons name="checkmark" size={13} color={c.onInk} />
              </Animated.View>
            )}
          </View>
        </Animated.View>

        {/* the link */}
        <View style={[styles.link, reverse ? styles.flip : null]}>
          {mode === 'offline'
            ? <>
                <View style={[styles.dashesHalf, { borderColor: link }]} />
                <Animated.View style={[styles.gap, { backgroundColor: c.glassOpaque, borderColor: link }, loop(fadeHint, { duration: SLOW_MS })]}>
                  <Ionicons name="close" size={11} color={c.ink} />
                </Animated.View>
                <View style={[styles.dashesHalf, { borderColor: link }]} />
              </>
            : <View style={[styles.dashes, { borderColor: link }]} />}
          {mode === 'intro' && chip(0, 'wallet-outline')}
          {mode === 'copying' && [0, 1200, 2400, 3600].map((d, i) => chip(d, i === 0 ? 'wallet-outline' : 'document-text-outline'))}
        </View>

        {/* this phone */}
        <Animated.View style={loop(floatY, { duration: SLOW_MS, delay: 600 })}>
          <View style={tilt({ rx: 10, ry: -20, rz: 4 })}>
            <GlassCard width={56} height={98} radius={14}>
              <View style={styles.phone}>
                <View style={[styles.dot, { backgroundColor: c.ink }]}><Ionicons name="phone-portrait-outline" size={11} color={c.onInk} /></View>
                <Bar width={32} height={4} />
                <Bar width={26} height={4} soft />
                <Bar width={30} height={4} soft />
              </View>
            </GlassCard>
            {mode === 'searching' && [0, 1200, 2400].map(d => (
              <Animated.View key={d} style={[styles.ring, { borderColor: c.ink }, loop(ripple, { duration: 3600, delay: d })]} />
            ))}
            {!reverse && (mode === 'intro' || mode === 'copying' || mode === 'done') && (
              <Animated.View style={[styles.check, { backgroundColor: c.ink }, mode === 'done' ? null : loop(chipConfirm, { delay: mode === 'copying' ? 3600 : 0 })]}>
                <Ionicons name="checkmark" size={13} color={c.onInk} />
              </Animated.View>
            )}
          </View>
        </Animated.View>
      </View>
    </ArtStage>
  )
}

const styles = StyleSheet.create({
  row: { flex: 1, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', paddingTop: 8 },
  screen: { flex: 1, padding: 11, gap: 7 },
  titleRow: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  dot: { width: 18, height: 18, borderRadius: 9, alignItems: 'center', justifyContent: 'center' },
  base: { alignSelf: 'center', width: 124, height: 5, borderRadius: 3, marginTop: 3 },
  link: { width: LINK, height: 26, flexDirection: 'row', alignItems: 'center', marginHorizontal: 6 },
  dashes: { flex: 1, height: 0, borderTopWidth: 2, borderStyle: 'dashed' },
  dashesHalf: { flex: 1, height: 0, borderTopWidth: 2, borderStyle: 'dashed' },
  gap: { width: 22, height: 22, borderRadius: 11, borderWidth: 1.5, alignItems: 'center', justifyContent: 'center', marginHorizontal: 3 },
  chip: { position: 'absolute', left: 0, width: 26, height: 20, borderRadius: 10, alignItems: 'center', justifyContent: 'center' },
  phone: { flex: 1, alignItems: 'center', paddingTop: 12, gap: 7 },
  ring: { position: 'absolute', left: -12, top: 9, width: 80, height: 80, borderRadius: 40, borderWidth: 1.5 },
  flip: { transform: [{ scaleX: -1 }] },
  unflip: { transform: [{ scaleX: -1 }] },
  check: { position: 'absolute', right: -9, top: -9, width: 22, height: 22, borderRadius: 11, alignItems: 'center', justifyContent: 'center' }
})
