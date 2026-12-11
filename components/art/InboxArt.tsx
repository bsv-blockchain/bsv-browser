/**
 * Payments that arrived while you were away, with none yet (desktop's InboxArt):
 * a payment drops into a glass inbox tray and settles there, then its amount pops
 * in beside it. Resting frame: the payment tucked into the tray, the amount showing.
 *
 * `disconnected` (no message box): the tray waits with an empty dashed slot where
 * payments would land, a plug drifting beside it, ready to be connected.
 * Resting frame: the tray, the empty slot and the plug.
 *
 * `chat` (Messages, nothing yet): a message drops in instead of a payment, and no amount shows.
 */
import React from 'react'
import { StyleSheet, View } from 'react-native'
import Animated from 'react-native-reanimated'
import { Ionicons } from '@expo/vector-icons'
import { type ArtProps, ArtChip, ArtDot, ArtStage, Bar, GlassCard, GroundShadow, SoftGlow, tilt, useArtInk } from './Glass'
import { dropIn, EASE_OUT, floatY, popIn, SLOW_MS, useLoop } from './motion'

export function InboxArt({ scale, disconnected = false, chat = false }: ArtProps & { disconnected?: boolean; chat?: boolean } = {}) {
  const c = useArtInk()
  const loop = useLoop()
  return (
    <ArtStage width={250} height={172} scale={scale}>
      <SoftGlow frame={{ left: 50, top: 28, width: 150, height: 112 }} />
      <GroundShadow left={52} top={146} width={146} />
      <View style={styles.center}>
        <View style={[styles.box, tilt({ rx: 14, ry: -10, rz: -2 })]}>
          {disconnected ? (
            /* the slot where payments would land, empty */
            <View style={[styles.slot, { borderColor: c.line }]} />
          ) : (
            /* the payment, dropping in */
            <Animated.View style={[styles.payment, loop(dropIn, { easing: EASE_OUT })]}>
              <GlassCard width={96} height={62} radius={12}>
                <View style={styles.paymentRow}>
                  {chat ? <Ionicons name="chatbubble-ellipses-outline" size={20} color={c.ink} /> : <ArtDot arrow="in" solid size={20} />}
                  <View style={styles.lines}>
                    <Bar width={44} height={5} />
                    <Bar width={30} height={5} soft />
                  </View>
                </View>
              </GlassCard>
            </Animated.View>
          )}
          {/* the tray, in front */}
          <View style={styles.tray}>
            <GlassCard width={156} height={64} radius={16} glint glintDelay={2600}>
              <View style={styles.trayFace}>
                <Ionicons name="file-tray-outline" size={22} color={c.ink} style={{ opacity: 0.7 }} />
                <Bar width={58} height={4} soft />
              </View>
            </GlassCard>
          </View>
        </View>
        {disconnected ? (
          /* the plug, waiting to be connected */
          <Animated.View style={[styles.plug, loop(floatY, { duration: SLOW_MS })]}>
            <GlassCard width={34} height={34} radius={17}>
              <View style={styles.fill}>
                <Ionicons name="power-outline" size={18} color={c.ink} />
              </View>
            </GlassCard>
          </Animated.View>
        ) : chat ? null : (
          /* the amount, once it has landed */
          <Animated.View style={[styles.amount, loop(popIn, { delay: 300 })]}>
            <ArtChip word="+500" arrow="in" tone="in" height={22} />
          </Animated.View>
        )}
      </View>
    </ArtStage>
  )
}

const styles = StyleSheet.create({
  center: { flex: 1, alignItems: 'center', justifyContent: 'center' },
  box: { width: 170, height: 124 },
  slot: {
    position: 'absolute',
    left: 37,
    top: 10,
    width: 96,
    height: 60,
    borderRadius: 12,
    borderWidth: 1.5,
    borderStyle: 'dashed'
  },
  payment: { position: 'absolute', left: 37, top: 6 },
  paymentRow: { flexDirection: 'row', alignItems: 'flex-start', gap: 8, padding: 10 },
  lines: { paddingTop: 3, gap: 6 },
  tray: { position: 'absolute', left: 7, top: 52 },
  trayFace: { flex: 1, alignItems: 'center', justifyContent: 'center', gap: 8 },
  plug: { position: 'absolute', right: 22, top: 18 },
  amount: { position: 'absolute', right: 14, top: 16 },
  fill: { flex: 1, alignItems: 'center', justifyContent: 'center' }
})
