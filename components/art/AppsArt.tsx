/**
 * The app directory, with nothing listed yet (desktop's AppsArt): a glass
 * directory whose app tiles arrive one by one into their grid, then the first
 * one is picked out and an "Open" chip pops in beside it.
 * Resting frame: the full grid of tiles, the first one solid, the chip showing.
 */
import React from 'react'
import { StyleSheet, View } from 'react-native'
import Animated from 'react-native-reanimated'
import { Ionicons } from '@expo/vector-icons'
import { useTranslation } from 'react-i18next'
import { type ArtProps, ArtChip, ArtStage, Bar, GlassCard, GroundShadow, SoftGlow, tilt, useArtInk } from './Glass'
import { chipConfirm, EASE_OUT, floatY, SLOW_MS, stackArrive, useLoop } from './motion'

const TILES = [
  'bag-outline',
  'game-controller-outline',
  'chatbubble-outline',
  'musical-notes-outline',
  'image-outline',
  'document-text-outline'
] as const

export function AppsArt({ scale }: ArtProps = {}) {
  const c = useArtInk()
  const loop = useLoop()
  const { t } = useTranslation()
  return (
    <ArtStage width={250} height={176} scale={scale}>
      <SoftGlow frame={{ left: 50, top: 28, width: 150, height: 116 }} />
      <GroundShadow left={58} top={152} width={136} />
      <View style={styles.center}>
        <Animated.View style={loop(floatY, { duration: SLOW_MS })}>
          <View style={tilt({ rx: 16, ry: 12, rz: 3 })}>
            <GlassCard width={164} height={124} glint glintDelay={2600}>
              <View style={styles.inner}>
                <Bar width={54} height={5} soft />
                {/* the tiles, arriving in turn */}
                <View style={styles.grid}>
                  {TILES.map((icon, i) => (
                    <Animated.View
                      key={icon}
                      style={[
                        styles.tile,
                        { backgroundColor: i === 0 ? c.ink : c.lineSoft },
                        loop(stackArrive, { delay: i * 160, easing: EASE_OUT })
                      ]}
                    >
                      <Ionicons
                        name={icon}
                        size={17}
                        color={i === 0 ? c.onInk : c.ink}
                        style={{ opacity: i === 0 ? 1 : 0.5 }}
                      />
                    </Animated.View>
                  ))}
                </View>
              </View>
            </GlassCard>
          </View>
        </Animated.View>
        {/* the first app, picked out */}
        <Animated.View style={[styles.chip, loop(chipConfirm)]}>
          <ArtChip word={t('art_open')} icon="open-outline" solid height={22} />
        </Animated.View>
      </View>
    </ArtStage>
  )
}

const styles = StyleSheet.create({
  center: { flex: 1, alignItems: 'center', justifyContent: 'center' },
  inner: { paddingHorizontal: 14, paddingTop: 12 },
  grid: { marginTop: 10, width: 36 * 3 + 12 * 2, flexDirection: 'row', flexWrap: 'wrap', columnGap: 12, rowGap: 10 },
  tile: { width: 36, height: 36, borderRadius: 10, alignItems: 'center', justifyContent: 'center' },
  chip: { position: 'absolute', left: 22, top: 26, zIndex: 2 }
})
