/**
 * Connected apps, with none yet (desktop's ConnectedAppsArt): a browser window
 * shows a site with a "Connect" button; a tap lands on it, a dot travels the
 * dashed link to the wallet card beside it, and a "Connected" chip confirms
 * over the link. Resting frame: the site and the wallet joined, the chip showing.
 */
import React from 'react'
import { StyleSheet, View } from 'react-native'
import Animated from 'react-native-reanimated'
import { Ionicons } from '@expo/vector-icons'
import { useTranslation } from 'react-i18next'
import { type ArtProps, ArtChip, ArtStage, ArtWord, Bar, GlassCard, GroundShadow, SoftGlow, tilt, useArtInk } from './Glass'
import { chipConfirm, floatY, SLOW_MS, tap, travel, useLoop } from './motion'

const LINK = 40
const travelAcross = travel(LINK - 8)

export function ConnectedAppsArt({ scale }: ArtProps = {}) {
  const c = useArtInk()
  const loop = useLoop()
  const { t } = useTranslation()

  return (
    <ArtStage width={260} height={176} scale={scale}>
      <SoftGlow frame={{ left: 30, top: 40, width: 200, height: 100 }} />
      <GroundShadow left={12} top={150} width={116} />
      <GroundShadow left={178} top={150} width={80} />

      {/* the confirmation, over the link */}
      <Animated.View style={[styles.confirm, loop(chipConfirm, { delay: 400 })]}>
        <ArtChip word={t('art_connected')} icon="checkmark" solid height={22} />
      </Animated.View>

      <View style={styles.row}>
        {/* the site, in a browser window */}
        <Animated.View style={loop(floatY, { duration: SLOW_MS })}>
          <View style={tilt({ rx: 10, ry: 18, rz: -3 })}>
            <GlassCard width={124} height={92} radius={10} glint glintDelay={2000}>
              <View style={styles.lights}>
                {[0, 1, 2].map(i => (
                  <View key={i} style={[styles.light, { backgroundColor: c.line }]} />
                ))}
              </View>
              {/* the site's address pill */}
              <View style={[styles.address, { backgroundColor: c.lineSoft }]}>
                <Ionicons name="globe-outline" size={10} color={c.ink} style={{ opacity: 0.6 }} />
                <Bar width={50} height={4} />
              </View>
              <View style={styles.page}>
                <Bar width={78} height={5} soft />
                <View style={[styles.connect, { backgroundColor: c.ink }]}>
                  <ArtWord size={8} weight="700" maxWidth={70} style={{ color: c.onInk }}>
                    {t('art_connect')}
                  </ArtWord>
                  {/* the fingertip (hidden at rest) */}
                  <Animated.View style={[styles.finger, { borderColor: c.ink }, loop(tap)]} />
                </View>
              </View>
            </GlassCard>
          </View>
        </Animated.View>

        {/* the link between them */}
        <View style={styles.link}>
          <View style={[styles.dashes, { borderColor: c.line }]} />
          <Animated.View style={[styles.pulse, { backgroundColor: c.ink }, loop(travelAcross, { delay: 1200 })]} />
        </View>

        {/* the wallet */}
        <Animated.View style={loop(floatY, { duration: SLOW_MS, delay: 500 })}>
          <View style={tilt({ rx: 10, ry: -18, rz: 3 })}>
            <GlassCard width={72} height={84} radius={14}>
              <View style={styles.wallet}>
                <View style={[styles.walletMark, { backgroundColor: c.ink }]}>
                  <Ionicons name="wallet-outline" size={18} color={c.onInk} />
                </View>
                <ArtWord size={9} weight="700" maxWidth={60}>
                  {t('art_wallet')}
                </ArtWord>
              </View>
            </GlassCard>
          </View>
        </Animated.View>
      </View>
    </ArtStage>
  )
}

const styles = StyleSheet.create({
  confirm: { position: 'absolute', top: 14, left: 0, right: 0, alignItems: 'center', zIndex: 2 },
  row: { position: 'absolute', left: 0, right: 0, top: 0, bottom: 0, paddingTop: 14, flexDirection: 'row', alignItems: 'center', justifyContent: 'center' },
  lights: { flexDirection: 'row', alignItems: 'center', gap: 3, paddingHorizontal: 8, paddingTop: 7 },
  light: { width: 5, height: 5, borderRadius: 2.5 },
  address: {
    marginHorizontal: 8,
    marginTop: 6,
    height: 16,
    borderRadius: 8,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    paddingHorizontal: 6
  },
  page: { paddingHorizontal: 10, paddingTop: 9, gap: 6 },
  connect: { alignSelf: 'flex-start', height: 18, paddingHorizontal: 9, borderRadius: 9, justifyContent: 'center' },
  finger: {
    position: 'absolute',
    left: '50%',
    top: '50%',
    width: 26,
    height: 26,
    marginLeft: -13,
    marginTop: -13,
    borderRadius: 13,
    borderWidth: 1.5,
    opacity: 0
  },
  link: { width: LINK, height: 10, marginHorizontal: 6, justifyContent: 'center' },
  dashes: { height: 0, borderTopWidth: 1.5, borderStyle: 'dashed' },
  pulse: { position: 'absolute', left: 0, top: 1, width: 8, height: 8, borderRadius: 4 },
  wallet: { flex: 1, alignItems: 'center', justifyContent: 'center', gap: 7 },
  walletMark: { width: 32, height: 32, borderRadius: 10, alignItems: 'center', justifyContent: 'center' }
})
