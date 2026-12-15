/**
 * The recovery phrase as a card of word slots, for the Back up wallet keys
 * screen when it can't show them: slots that are still empty (no wallet on
 * this device yet), or words hidden behind a lock (the wallet is locked).
 * Same look and motion as the other pictures in this folder.
 */
import React from 'react'
import { StyleSheet, View } from 'react-native'
import Animated, { css } from 'react-native-reanimated'
import { useTranslation } from 'react-i18next'
import { ArtChip, ArtStage, Bar, GlassCard, SoftGlow, tilt, useArtInk } from './Glass'
import { EASE_OUT, SLOW_MS, popIn, useLoop } from './motion'

const blink = css.keyframes({
  '0%': { opacity: 0.28 },
  '45%': { opacity: 0.28 },
  '50%': { opacity: 0.85 },
  '95%': { opacity: 0.85 },
  '100%': { opacity: 0.28 }
})

const WIDTHS = [34, 28, 38, 30, 36, 26, 32, 38, 28, 34, 30, 36]

export function KeysArt({ state }: { state: 'none' | 'locked' }) {
  const c = useArtInk()
  const loop = useLoop()
  const { t } = useTranslation()
  const empty = state === 'none'
  return (
    <ArtStage width={250} height={168}>
      <SoftGlow frame={{ left: 50, top: 22, width: 150, height: 120 }} />
      <View style={styles.center}>
        <View style={tilt({ rx: 10, ry: -8, rz: -2 })}>
          <GlassCard width={150} height={112}>
            <View style={styles.grid}>
              {WIDTHS.map((w, i) =>
                empty ? (
                  // dashed outlines: places for words that don't exist yet; the
                  // first one blinks like a cursor waiting for its word
                  <Animated.View
                    key={i}
                    style={[
                      styles.slot,
                      { width: w, borderColor: c.ink, opacity: 0.28 },
                      i === 0 && loop(blink, { duration: 1400 })
                    ]}
                  />
                ) : (
                  // words there, but greyed behind the lock
                  <Bar key={i} width={w} />
                )
              )}
            </View>
          </GlassCard>
        </View>
        <Animated.View style={[styles.chip, loop(popIn, { duration: SLOW_MS, easing: EASE_OUT, delay: 900 })]}>
          <ArtChip
            word={empty ? t('art_no_keys') : t('art_locked')}
            icon={empty ? 'wallet-outline' : 'lock-closed'}
            height={22}
          />
        </Animated.View>
      </View>
    </ArtStage>
  )
}

const styles = StyleSheet.create({
  center: { flex: 1, alignItems: 'center', justifyContent: 'center' },
  grid: {
    flex: 1,
    flexDirection: 'row',
    flexWrap: 'wrap',
    alignContent: 'center',
    gap: 9,
    paddingHorizontal: 14,
    justifyContent: 'center'
  },
  slot: { height: 10, borderRadius: 5, borderWidth: 1.2, borderStyle: 'dashed' },
  chip: { position: 'absolute', right: 34, bottom: 22 }
})
