/**
 * Payment requests, with none yet (ported from desktop's RequestsArt): a request card slides
 * in from someone, "Pay 500 sats", over the faint shape of a second one, and a check pops in
 * beside it once it is answered. Resting frame: the request card in place, the check showing.
 *
 * `disconnected` (no message box): the request's place is an empty dashed card with the
 * person faint inside it, and a plug drifts beside it, ready to be connected.
 * Resting frame: the dashed card and the plug.
 */
import React from 'react'
import { StyleSheet, View } from 'react-native'
import Animated from 'react-native-reanimated'
import { Ionicons } from '@expo/vector-icons'
import { useTranslation } from 'react-i18next'
import { type ArtProps, ArtStage, ArtWord, Bar, GlassCard, GroundShadow, SoftGlow, tilt, useArtInk } from './Glass'
import { cardArrive, EASE_OUT, floatY, popIn, SLOW_MS, useLoop } from './motion'

function PersonDot({ size }: { size: number }) {
  const c = useArtInk()
  return (
    <View style={[styles.dot, { width: size, height: size, borderRadius: size / 2, backgroundColor: c.ink }]}>
      <Ionicons name="person" size={size * 0.55} color={c.onInk} />
    </View>
  )
}

export function RequestsArt({ disconnected = false, scale }: ArtProps & { disconnected?: boolean } = {}) {
  const c = useArtInk()
  const loop = useLoop()
  const { t } = useTranslation()

  return (
    <ArtStage width={250} height={172} scale={scale}>
      <SoftGlow frame={{ left: 50, top: 30, width: 150, height: 108 }} />
      <GroundShadow left={58} top={146} width={136} />
      <View style={styles.center}>
        <Animated.View style={loop(floatY, { duration: SLOW_MS })}>
          <View style={tilt({ rx: 16, ry: 12, rz: 3 })}>
            {/* the faint shape of another request behind */}
            <View style={styles.behind}>
              <GlassCard width={148} height={96} radius={14} />
            </View>
            {disconnected ? (
              /* where a request would be, empty */
              <View style={[styles.empty, { borderColor: c.line, backgroundColor: c.glassFill }]}>
                <View style={{ opacity: 0.5 }}>
                  <PersonDot size={26} />
                </View>
                <View style={styles.lines}>
                  <Bar width={64} soft />
                  <Bar width={40} soft />
                </View>
              </View>
            ) : (
              /* the request, arriving */
              <Animated.View style={loop(cardArrive, { easing: EASE_OUT })}>
                <GlassCard width={168} height={100} glint glintDelay={2600}>
                  <View style={styles.card}>
                    <View style={styles.row}>
                      <PersonDot size={24} />
                      <Bar width={62} height={5} soft />
                    </View>
                    <View style={styles.amount}>
                      <ArtWord size={15} weight="700" maxWidth={60}>
                        {t('art_pay')}
                      </ArtWord>
                      <ArtWord size={15} weight="700">
                        500
                      </ArtWord>
                      <ArtWord size={9} soft>
                        sats
                      </ArtWord>
                    </View>
                    <Bar width={90} height={5} soft />
                  </View>
                </GlassCard>
              </Animated.View>
            )}
          </View>
        </Animated.View>

        {disconnected ? (
          /* the plug, waiting to be connected */
          <Animated.View style={[styles.plug, loop(floatY, { duration: SLOW_MS, delay: 800 })]}>
            <GlassCard width={34} height={34} radius={17}>
              <View style={styles.badgeIcon}>
                <Ionicons name="power-outline" size={18} color={c.ink} />
              </View>
            </GlassCard>
          </Animated.View>
        ) : (
          /* answered */
          <Animated.View style={[styles.check, loop(popIn, { delay: 300 })]}>
            <GlassCard width={32} height={32} radius={16}>
              <View style={styles.badgeIcon}>
                <Ionicons name="checkmark" size={16} color={c.ink} />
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
  behind: { position: 'absolute', left: 10, top: -12, opacity: 0.5 },
  empty: {
    width: 168,
    height: 100,
    borderRadius: 14,
    borderWidth: 1.5,
    borderStyle: 'dashed',
    padding: 14,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10
  },
  lines: { gap: 7 },
  card: { padding: 14, gap: 10 },
  row: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  amount: { flexDirection: 'row', alignItems: 'baseline', gap: 5 },
  dot: { alignItems: 'center', justifyContent: 'center' },
  plug: { position: 'absolute', right: 22, top: 14 },
  check: { position: 'absolute', right: 20, top: 12 },
  badgeIcon: { flex: 1, alignItems: 'center', justifyContent: 'center' }
})
