/**
 * Connections, with none paired: a desktop app shows a code to "Scan", the
 * phone's wallet offers to "Pair", a pulse travels the link between them and
 * a "Connected" chip confirms. Resting frame: both devices and the chip.
 */
import React from 'react'
import { StyleSheet, View } from 'react-native'
import Animated from 'react-native-reanimated'
import { Ionicons } from '@expo/vector-icons'
import { useTranslation } from 'react-i18next'
import { ArtChip, ArtStage, ArtWord, GlassCard, GroundShadow, SoftGlow, tilt, useArtInk } from './Glass'
import { chipConfirm, floatY, ripple, SLOW_MS, travel, useLoop } from './motion'

const LINK = 46
const travelAcross = travel(LINK - 8)

export function ConnectionsArt() {
  const c = useArtInk()
  const loop = useLoop()
  const { t } = useTranslation()

  return (
    <ArtStage width={260} height={176}>
      <SoftGlow frame={{ left: 30, top: 40, width: 200, height: 100 }} />
      <GroundShadow left={24} top={150} width={70} />
      <GroundShadow left={140} top={150} width={110} />

      {/* the confirmation, over the link */}
      <Animated.View style={[styles.connected, loop(chipConfirm)]}>
        <ArtChip word={t('art_connected')} icon="checkmark" solid height={22} />
      </Animated.View>

      <View style={styles.row}>
        {/* the phone */}
        <Animated.View style={loop(floatY, { duration: SLOW_MS })}>
          <View style={tilt({ rx: 10, ry: 20, rz: -4 })}>
            <GlassCard width={60} height={104} radius={14} glint glintDelay={2000}>
              <View style={styles.phone}>
                <View style={[styles.notch, { backgroundColor: c.line }]} />
                <Ionicons name="wallet-outline" size={20} color={c.ink} style={styles.phoneIcon} />
                <View style={[styles.pairButton, { backgroundColor: c.ink }]}>
                  <ArtWord size={8} weight="700" maxWidth={40} style={{ color: c.onInk }}>
                    {t('art_pair')}
                  </ArtWord>
                </View>
              </View>
            </GlassCard>
          </View>
        </Animated.View>

        {/* the link between them */}
        <View style={styles.link}>
          <View style={[styles.dashes, { borderColor: c.line }]} />
          <Animated.View style={[styles.pulse, { backgroundColor: c.ink }, loop(travelAcross)]} />
        </View>

        {/* the desktop app showing its pairing code */}
        <Animated.View style={loop(floatY, { duration: SLOW_MS, delay: 500 })}>
          <View style={tilt({ rx: 10, ry: -18, rz: 3 })}>
            <GlassCard width={108} height={80} radius={10}>
              <View style={styles.screen}>
                <View style={styles.qrWrap}>
                  <Animated.View style={[styles.ring, { borderColor: c.ink }, loop(ripple, { delay: 1400 })]} />
                  <Ionicons name="qr-code-outline" size={28} color={c.ink} />
                </View>
                <ArtWord size={9} weight="700" maxWidth={90}>
                  {t('art_scan')}
                </ArtWord>
              </View>
            </GlassCard>
            <View style={[styles.stand, { backgroundColor: c.line }]} />
          </View>
        </Animated.View>
      </View>
    </ArtStage>
  )
}

const styles = StyleSheet.create({
  row: { flex: 1, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', paddingTop: 10 },
  connected: { position: 'absolute', top: 16, alignSelf: 'center', zIndex: 2 },
  phone: { flex: 1, alignItems: 'center', paddingTop: 7 },
  notch: { width: 18, height: 4, borderRadius: 2 },
  phoneIcon: { marginTop: 18, marginBottom: 12 },
  pairButton: { height: 16, paddingHorizontal: 8, borderRadius: 8, alignItems: 'center', justifyContent: 'center' },
  link: { width: LINK, height: 10, justifyContent: 'center', marginHorizontal: 4 },
  dashes: { height: 0, borderTopWidth: 1.5, borderStyle: 'dashed' },
  pulse: { position: 'absolute', left: 0, width: 8, height: 8, borderRadius: 4 },
  screen: { flex: 1, alignItems: 'center', justifyContent: 'center', gap: 6 },
  qrWrap: { alignItems: 'center', justifyContent: 'center' },
  ring: { position: 'absolute', width: 38, height: 38, borderRadius: 10, borderWidth: 1.5 },
  stand: { alignSelf: 'center', width: 30, height: 4, borderRadius: 2, marginTop: 5 }
})
