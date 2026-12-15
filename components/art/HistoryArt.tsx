/**
 * History, with nothing in it yet: pages arrive one after another, each with
 * the browser's address pill naming the site, while a timeline rail beside
 * them fills and marks each visit under "Today". Under Reduce Motion it holds
 * the finished frame: three visits on the rail, three pages stacked.
 */
import React from 'react'
import { StyleSheet, View } from 'react-native'
import Animated from 'react-native-reanimated'
import { useTranslation } from 'react-i18next'
import { AddressPill, ArtChip, ArtStage, Bar, GlassCard, GroundShadow, SoftGlow, tilt, useArtInk } from './Glass'
import { EASE_OUT, LOOP_MS, popIn, railFill, stackArrive, useLoop } from './motion'

const W = 128
const H = 82
/** each visit's offset into the beat */
const STAGGER = 620

export function HistoryArt() {
  const c = useArtInk()
  const loop = useLoop()
  const { t } = useTranslation()
  const sites = [t('art_docs'), t('art_shop'), t('art_news')]

  return (
    <ArtStage width={250} height={176}>
      <SoftGlow frame={{ left: 60, top: 30, width: 150, height: 110 }} />
      <GroundShadow left={92} top={150} width={130} />

      {/* the timeline */}
      <View style={styles.rail}>
        <ArtChip word={t('art_today')} height={20} style={styles.today} />
        <View style={[styles.track, { backgroundColor: c.lineSoft }]}>
          <Animated.View
            style={[
              styles.fill,
              { backgroundColor: c.line, transformOrigin: 'top' },
              loop(railFill, { duration: LOOP_MS })
            ]}
          />
        </View>
        {sites.map((site, i) => (
          <Animated.View
            key={site + i}
            style={[styles.visit, { top: 40 + i * 30, backgroundColor: c.ink }, loop(popIn, { delay: i * STAGGER })]}
          />
        ))}
      </View>

      {/* the pages, newest on top */}
      <View style={styles.stack}>
        <View style={tilt({ rx: 14, ry: -16, rz: -4 })}>
          {sites.map((site, i) => (
            <Animated.View
              key={site + i}
              style={[
                styles.page,
                { left: i * 8, top: i * 14 },
                loop(stackArrive, { delay: i * STAGGER, easing: EASE_OUT })
              ]}
            >
              <GlassCard width={W} height={H} glint={i === 2} glintDelay={1800}>
                <View style={styles.pageBody}>
                  <AddressPill word={site} />
                  <Bar width={92} />
                  <Bar width={64} soft />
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
  rail: { position: 'absolute', left: 18, top: 12, width: 60, height: 150, alignItems: 'center' },
  today: { position: 'absolute', top: 0 },
  track: { position: 'absolute', top: 30, width: 2, height: 104, borderRadius: 1, overflow: 'hidden' },
  fill: { width: 2, height: 104 },
  visit: { position: 'absolute', width: 8, height: 8, borderRadius: 4 },
  stack: { position: 'absolute', left: 84, top: 22, width: W + 20, height: H + 34 },
  page: { position: 'absolute' },
  pageBody: { padding: 10, gap: 8 }
})
