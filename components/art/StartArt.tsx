/**
 * The start page on first use: a glass grid of favourites filling in one tile
 * at a time, the last one landing with a pin — the "pin a site" the line
 * under it explains. Resting frame: the grid full, pin on.
 */
import React from 'react'
import { StyleSheet, View } from 'react-native'
import Animated from 'react-native-reanimated'
import { Ionicons } from '@expo/vector-icons'
import { useTranslation } from 'react-i18next'
import { ArtStage, ArtWord, GlassCard, GroundShadow, SoftGlow, tilt, useArtInk } from './Glass'
import { chipConfirm, popIn, stackArrive, useLoop, EASE_OUT } from './motion'

const TILES: { icon: React.ComponentProps<typeof Ionicons>['name']; word: string }[] = [
  { icon: 'newspaper-outline', word: 'art_news' },
  { icon: 'bag-handle-outline', word: 'art_shop' },
  { icon: 'document-text-outline', word: 'art_docs' },
  { icon: 'play-circle-outline', word: 'art_video' }
]

export function StartArt() {
  const c = useArtInk()
  const loop = useLoop()
  const { t } = useTranslation()
  return (
    <ArtStage width={250} height={170}>
      <SoftGlow frame={{ left: 45, top: 30, width: 160, height: 110 }} />
      <GroundShadow left={50} top={148} width={150} />
      <View style={styles.center}>
        <View style={tilt({ rx: 18, ry: -8, rz: -2 })}>
          <GlassCard width={176} height={112} glint glintDelay={2600}>
            <View style={styles.grid}>
              {TILES.map((tile, i) => (
                <Animated.View
                  key={tile.word}
                  style={[styles.tile, loop(stackArrive, { delay: i * 420, easing: EASE_OUT })]}
                >
                  <View style={[styles.icon, { backgroundColor: c.lineSoft, borderColor: c.glassRim }]}>
                    <Ionicons name={tile.icon} size={17} color={c.ink} />
                  </View>
                  <ArtWord size={8} soft maxWidth={38}>
                    {t(tile.word)}
                  </ArtWord>
                </Animated.View>
              ))}
            </View>
          </GlassCard>
        </View>
        {/* the pin, landing on the newest favourite */}
        <Animated.View style={[styles.pin, { backgroundColor: c.ink }, loop(popIn, { delay: 1500 })]}>
          <Ionicons name="pin" size={12} color={c.onInk} />
        </Animated.View>
        <Animated.View style={[styles.saved, loop(chipConfirm, { delay: 600 })]}>
          <View style={[styles.savedChip, { backgroundColor: c.glassFill, borderColor: c.glassRim }]}>
            <Ionicons name="star" size={10} color={c.ink} />
          </View>
        </Animated.View>
      </View>
    </ArtStage>
  )
}

const styles = StyleSheet.create({
  center: { flex: 1, alignItems: 'center', justifyContent: 'center' },
  grid: { flex: 1, flexDirection: 'row', alignItems: 'center', justifyContent: 'space-around', paddingHorizontal: 6 },
  tile: { alignItems: 'center', gap: 5 },
  icon: {
    width: 34,
    height: 34,
    borderRadius: 10,
    borderWidth: StyleSheet.hairlineWidth,
    alignItems: 'center',
    justifyContent: 'center'
  },
  pin: {
    position: 'absolute',
    right: 46,
    top: 34,
    width: 22,
    height: 22,
    borderRadius: 11,
    alignItems: 'center',
    justifyContent: 'center'
  },
  saved: { position: 'absolute', left: 44, bottom: 30 },
  savedChip: {
    width: 26,
    height: 26,
    borderRadius: 13,
    borderWidth: StyleSheet.hairlineWidth,
    alignItems: 'center',
    justifyContent: 'center'
  }
})
