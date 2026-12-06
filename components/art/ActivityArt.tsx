/**
 * Wallet activity, with nothing yet: a glass ledger whose first payment slides
 * in at the top — "Received", with its amount in sats — over the faint shape
 * of payments still to come. Resting frame: the received row in place.
 */
import React from 'react'
import { StyleSheet, View } from 'react-native'
import Animated from 'react-native-reanimated'
import { Ionicons } from '@expo/vector-icons'
import { useTranslation } from 'react-i18next'
import { ArtStage, ArtWord, GlassCard, GroundShadow, SoftGlow, tilt, useArtInk } from './Glass'
import { cardArrive, EASE_OUT, floatY, popIn, SLOW_MS, useLoop } from './motion'

export function ActivityArt() {
  const c = useArtInk()
  const loop = useLoop()
  const { t } = useTranslation()
  const onInk = c.onInk

  return (
    <ArtStage width={250} height={176}>
      <SoftGlow frame={{ left: 50, top: 30, width: 150, height: 110 }} />
      <GroundShadow left={58} top={152} width={136} />
      <View style={styles.center}>
        <Animated.View style={loop(floatY, { duration: SLOW_MS })}>
          <View style={tilt({ rx: 16, ry: -12, rz: -3 })}>
            <GlassCard width={168} height={124} glint glintDelay={2600}>
              <View style={styles.ledger}>
                {/* the first payment arriving */}
                <Animated.View style={[styles.row, loop(cardArrive, { easing: EASE_OUT })]}>
                  <View style={[styles.dot, { backgroundColor: c.ink }]}>
                    <Ionicons name="arrow-down" size={11} color={onInk} />
                  </View>
                  <ArtWord size={11} weight="700" maxWidth={70} style={styles.label}>
                    {t('art_received')}
                  </ArtWord>
                  <ArtWord size={11} weight="700">
                    +1,000
                  </ArtWord>
                </Animated.View>

                {/* the rows still to come */}
                {[
                  { word: t('art_paid'), icon: 'arrow-up' as const, amount: '−250' },
                  { word: t('art_received'), icon: 'arrow-down' as const, amount: '+500' }
                ].map((r, i) => (
                  <View key={i} style={[styles.row, { opacity: 0.4 - i * 0.14 }]}>
                    <View style={[styles.dot, { backgroundColor: c.lineSoft }]}>
                      <Ionicons name={r.icon} size={11} color={c.ink} style={{ opacity: 0.6 }} />
                    </View>
                    <ArtWord size={10} soft maxWidth={70} style={styles.label}>
                      {r.word}
                    </ArtWord>
                    <ArtWord size={10} soft>
                      {r.amount}
                    </ArtWord>
                  </View>
                ))}
              </View>
              <View style={styles.unit}>
                <ArtWord size={8} soft>
                  sats
                </ArtWord>
              </View>
            </GlassCard>
          </View>
        </Animated.View>

        <Animated.View style={[styles.badge, loop(popIn, { delay: 300 })]}>
          <GlassCard width={32} height={32} radius={16}>
            <View style={styles.badgeIcon}>
              <Ionicons name="checkmark" size={16} color={c.ink} />
            </View>
          </GlassCard>
        </Animated.View>
      </View>
    </ArtStage>
  )
}

const styles = StyleSheet.create({
  center: { flex: 1, alignItems: 'center', justifyContent: 'center' },
  ledger: { paddingHorizontal: 12, paddingTop: 14, gap: 12 },
  row: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  dot: { width: 22, height: 22, borderRadius: 11, alignItems: 'center', justifyContent: 'center' },
  label: { flex: 1 },
  unit: { position: 'absolute', right: 12, bottom: 8 },
  badge: { position: 'absolute', right: 28, top: 18 },
  badgeIcon: { flex: 1, alignItems: 'center', justifyContent: 'center' }
})
