/**
 * Messages, in three moods (the same family as InboxArt and ContactsArt):
 * - list: no chats yet. A message from someone lands, yours answers, and a typing bubble pops in.
 * - empty: a chat with nothing said. A hand waves over a bubble, above an empty composer.
 * - closed: a chat that has ended (left, or declined). A dashed bubble with nothing in it.
 *
 * Resting frames (reduced motion, via useLoop): list shows both bubbles and the typing bubble,
 * empty shows the hand upright, closed holds still.
 */
import React from 'react'
import { StyleSheet, View } from 'react-native'
import Animated from 'react-native-reanimated'
import { Ionicons } from '@expo/vector-icons'
import { type ArtProps, ArtDot, ArtStage, Bar, GlassCard, GroundShadow, SoftGlow, tilt, useArtInk } from './Glass'
import { cardArrive, fadeHint, floatY, popIn, SLOW_MS, useLoop, wave } from './motion'

export type ChatArtMode = 'list' | 'empty' | 'closed'

function TypingDots() {
  const c = useArtInk()
  return (
    <View style={styles.dots}>
      {[0.9, 0.6, 0.35].map(o => (
        <View key={o} style={[styles.typingDot, { backgroundColor: c.ink, opacity: o }]} />
      ))}
    </View>
  )
}

export function ChatArt({ mode = 'list', scale }: ArtProps & { mode?: ChatArtMode } = {}) {
  const c = useArtInk()
  const loop = useLoop()
  return (
    <ArtStage width={250} height={172} scale={scale}>
      <SoftGlow frame={{ left: 50, top: 28, width: 150, height: 112 }} />
      <GroundShadow left={52} top={146} width={146} />
      <View style={styles.center}>
        <View style={[styles.box, tilt({ rx: 12, ry: -10, rz: -2 })]}>
          {mode === 'list' ? (
            <>
              {/* theirs */}
              <Animated.View style={[styles.abs, { left: 0, top: 4 }, loop(cardArrive)]}>
                <GlassCard width={122} height={46} radius={16} glint glintDelay={2600}>
                  <View style={styles.bubble}>
                    <ArtDot icon="person" size={24} />
                    <View style={styles.lines}>
                      <Bar width={58} height={5} />
                      <Bar width={38} height={4} soft />
                    </View>
                  </View>
                </GlassCard>
              </Animated.View>
              {/* yours */}
              <Animated.View style={[styles.abs, { left: 46, top: 58 }, loop(cardArrive, { delay: 900 })]}>
                <View style={[styles.mine, { backgroundColor: c.ink }]}>
                  <View style={[styles.mark, { backgroundColor: c.onInk, width: 54 }]} />
                  <View style={[styles.mark, { backgroundColor: c.onInk, width: 34, opacity: 0.5 }]} />
                </View>
              </Animated.View>
              {/* typing */}
              <Animated.View style={[styles.abs, { left: 0, top: 100 }, loop(popIn, { delay: 1800 })]}>
                <GlassCard width={50} height={26} radius={13}>
                  <TypingDots />
                </GlassCard>
              </Animated.View>
            </>
          ) : mode === 'empty' ? (
            <>
              <Animated.View style={[styles.abs, { left: 8, top: 6 }, loop(floatY, { duration: SLOW_MS })]}>
                <GlassCard width={150} height={62} radius={18} glint glintDelay={2200}>
                  <View style={styles.hello}>
                    <Animated.View style={[{ transformOrigin: 'bottom center' }, loop(wave)]}>
                      <Ionicons name="hand-left-outline" size={26} color={c.ink} />
                    </Animated.View>
                    <View style={styles.lines}>
                      <Bar width={54} height={5} />
                      <Bar width={36} height={4} soft />
                    </View>
                  </View>
                </GlassCard>
              </Animated.View>
              {/* the composer, waiting */}
              <View style={[styles.composer, { borderColor: c.line }]}>
                <Bar width={64} height={5} soft />
                <ArtDot icon="arrow-up" size={20} solid />
              </View>
            </>
          ) : (
            <>
              <Animated.View style={[styles.abs, { left: 8, top: 14 }, loop(fadeHint, { duration: SLOW_MS })]}>
                <View style={[styles.closed, { borderColor: c.line, backgroundColor: c.glassFill }]}>
                  <View style={{ opacity: 0.5 }}>
                    <ArtDot icon="person" size={26} />
                  </View>
                  <View style={styles.lines}>
                    <Bar width={62} height={5} soft />
                    <Bar width={40} height={4} soft />
                  </View>
                </View>
              </Animated.View>
              <View style={[styles.abs, { right: 4, top: 4 }]}>
                <GlassCard width={32} height={32} radius={16}>
                  <View style={styles.fill}>
                    <Ionicons name="close" size={16} color={c.ink} />
                  </View>
                </GlassCard>
              </View>
            </>
          )}
        </View>
        {mode === 'list' && (
          /* encrypted */
          <Animated.View style={[styles.lock, loop(floatY, { duration: SLOW_MS })]}>
            <GlassCard width={32} height={32} radius={16}>
              <View style={styles.fill}>
                <Ionicons name="lock-closed-outline" size={16} color={c.ink} />
              </View>
            </GlassCard>
          </Animated.View>
        )}
      </View>
    </ArtStage>
  )
}

const styles = StyleSheet.create({
  center: { flex: 1, alignItems: 'center', justifyContent: 'center' },
  box: { width: 170, height: 128 },
  abs: { position: 'absolute' },
  bubble: { flex: 1, flexDirection: 'row', alignItems: 'center', gap: 8, paddingHorizontal: 11 },
  lines: { gap: 6 },
  mine: { width: 104, height: 36, borderRadius: 16, borderBottomRightRadius: 5, paddingHorizontal: 14, justifyContent: 'center', gap: 5 },
  mark: { height: 4, borderRadius: 2 },
  dots: { flex: 1, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 4 },
  typingDot: { width: 5, height: 5, borderRadius: 2.5 },
  hello: { flex: 1, flexDirection: 'row', alignItems: 'center', gap: 12, paddingHorizontal: 16 },
  composer: { position: 'absolute', left: 4, top: 88, width: 158, height: 32, borderRadius: 16, borderWidth: 1.5, borderStyle: 'dashed', flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between', paddingLeft: 14, paddingRight: 5 },
  closed: { width: 138, height: 58, borderRadius: 18, borderWidth: 1.5, borderStyle: 'dashed', flexDirection: 'row', alignItems: 'center', gap: 10, paddingHorizontal: 14 },
  lock: { position: 'absolute', right: 22, top: 16 },
  fill: { flex: 1, alignItems: 'center', justifyContent: 'center' }
})
