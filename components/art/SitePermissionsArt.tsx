/**
 * Site permissions, with none recorded: a site card, and the things a site can
 * ask for — Camera, Mic, Location — sliding in beside it one at a time, each
 * switch flipping from "Ask" to "Allow". That flip is exactly what this screen
 * lets you change later. Resting frame: all three chips, switches on.
 */
import React from 'react'
import { StyleSheet, View } from 'react-native'
import Animated from 'react-native-reanimated'
import { Ionicons } from '@expo/vector-icons'
import { useTranslation } from 'react-i18next'
import { ArtStage, ArtWord, Bar, GlassCard, GroundShadow, SoftGlow, tilt, useArtInk } from './Glass'
import { chipIn, floatY, knobOn, labelAfter, labelBefore, SLOW_MS, useLoop } from './motion'

const STAGGER = 380

export function SitePermissionsArt() {
  const c = useArtInk()
  const loop = useLoop()
  const { t } = useTranslation()
  const asks: { icon: React.ComponentProps<typeof Ionicons>['name']; word: string }[] = [
    { icon: 'camera-outline', word: t('permission_camera') },
    { icon: 'mic-outline', word: t('art_mic') },
    { icon: 'location-outline', word: t('permission_location') }
  ]

  return (
    <ArtStage width={270} height={176}>
      <SoftGlow frame={{ left: 40, top: 30, width: 190, height: 110 }} />
      <GroundShadow left={14} top={148} width={96} />
      <View style={styles.row}>
        {/* the site asking */}
        <Animated.View style={loop(floatY, { duration: SLOW_MS })}>
          <View style={tilt({ rx: 10, ry: 22, rz: -3 })}>
            <GlassCard width={78} height={108} glint glintDelay={2400}>
              <View style={styles.site}>
                <View style={[styles.shield, { backgroundColor: c.lineSoft }]}>
                  <Ionicons name="shield-checkmark-outline" size={20} color={c.ink} />
                </View>
                <Bar width={50} />
                <Bar width={34} soft />
              </View>
            </GlassCard>
          </View>
        </Animated.View>

        {/* what it asks for */}
        <View style={styles.chips}>
          {asks.map(({ icon, word }, i) => (
            <Animated.View key={icon} style={loop(chipIn, { delay: i * STAGGER })}>
              <GlassCard width={156} height={32} radius={16}>
                <View style={styles.chip}>
                  <Ionicons name={icon} size={13} color={c.ink} />
                  <ArtWord size={10} maxWidth={62} style={styles.word}>
                    {word}
                  </ArtWord>
                  {/* the decision, read from the switch: Ask → Allow (rests on Allow) */}
                  <View style={styles.state}>
                    <Animated.View
                      style={[styles.stateWord, { opacity: 0 }, loop(labelBefore, { delay: i * STAGGER })]}
                    >
                      <ArtWord size={8} soft maxWidth={34}>
                        {t('site_permissions_ask')}
                      </ArtWord>
                    </Animated.View>
                    <Animated.View style={[styles.stateWord, loop(labelAfter, { delay: i * STAGGER })]}>
                      <ArtWord size={8} weight="700" maxWidth={34}>
                        {t('allow')}
                      </ArtWord>
                    </Animated.View>
                  </View>
                  <View style={[styles.track, { backgroundColor: c.line }]}>
                    <Animated.View
                      style={[
                        styles.knob,
                        { backgroundColor: c.ink, transform: [{ translateX: 10 }] },
                        loop(knobOn, { delay: i * STAGGER })
                      ]}
                    />
                  </View>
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
  row: { flex: 1, flexDirection: 'row', alignItems: 'center', justifyContent: 'center', gap: 12 },
  site: { flex: 1, alignItems: 'center', justifyContent: 'center', gap: 8 },
  shield: { width: 38, height: 38, borderRadius: 19, alignItems: 'center', justifyContent: 'center', marginBottom: 4 },
  chips: { gap: 8 },
  chip: { flex: 1, flexDirection: 'row', alignItems: 'center', paddingHorizontal: 10, gap: 6 },
  word: { flexShrink: 1 },
  state: { marginLeft: 'auto', width: 34, height: 12, alignItems: 'flex-end', justifyContent: 'center' },
  stateWord: { position: 'absolute', right: 0 },
  track: { width: 22, height: 12, borderRadius: 6, padding: 1 },
  knob: { width: 10, height: 10, borderRadius: 5 }
})
