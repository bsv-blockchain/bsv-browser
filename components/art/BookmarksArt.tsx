/**
 * Bookmarks, with none saved — acting out the line under it: the ••• menu
 * opens beside a page, a tap lands on its Bookmark row, the ribbon drops onto
 * the page and a "Saved" chip confirms. Under Reduce Motion it holds the
 * result: the page with its ribbon.
 */
import React from 'react'
import { StyleSheet, View } from 'react-native'
import Animated from 'react-native-reanimated'
import { Ionicons } from '@expo/vector-icons'
import { useTranslation } from 'react-i18next'
import {
  AddressPill,
  ArtChip,
  ArtStage,
  ArtWord,
  Bar,
  GlassCard,
  GroundShadow,
  SoftGlow,
  tilt,
  useArtInk
} from './Glass'
import { afterMenu, chipConfirm, menuOpen, rowPick, tap, useLoop } from './motion'

export function BookmarksArt() {
  const c = useArtInk()
  const loop = useLoop()
  const { t } = useTranslation()

  return (
    <ArtStage width={250} height={176}>
      <SoftGlow frame={{ left: 40, top: 26, width: 170, height: 120 }} />
      <GroundShadow left={34} top={150} width={130} />

      {/* the page being kept */}
      <View style={[styles.pageWrap, tilt({ rx: 12, ry: 16, rz: 3 })]}>
        <GlassCard width={124} height={124} glint glintDelay={2600}>
          <View style={styles.page}>
            <AddressPill word={t('art_shop')} />
            <View style={[styles.hero, { backgroundColor: c.lineSoft }]}>
              <Ionicons name="image-outline" size={18} color={c.ink} style={{ opacity: 0.35 }} />
            </View>
            <Bar width={86} />
            <Bar width={60} soft />
          </View>
          {/* the ribbon, landing once Bookmark is tapped (its resting frame) */}
          <Animated.View style={[styles.ribbon, loop(afterMenu)]}>
            <View style={[styles.ribbonBody, { backgroundColor: c.ink }]} />
            <View style={[styles.ribbonNotch, { borderBottomColor: c.glassOpaque }]} />
          </Animated.View>
        </GlassCard>
      </View>

      {/* the ••• menu, open just long enough to choose Bookmark; hidden at rest */}
      <Animated.View style={[styles.menu, { opacity: 0 }, loop(menuOpen)]}>
        <GlassCard width={112} height={88} radius={12}>
          <View style={styles.menuBody}>
            <View style={styles.menuRow}>
              <Ionicons name="share-outline" size={11} color={c.ink} style={{ opacity: 0.5 }} />
              <Bar width={44} height={4} soft />
            </View>
            <View style={styles.menuRow}>
              <Animated.View style={[styles.rowLit, { backgroundColor: c.lineSoft }, loop(rowPick)]} />
              <Ionicons name="bookmark-outline" size={11} color={c.ink} />
              <ArtWord size={10} maxWidth={72}>
                {t('bookmark')}
              </ArtWord>
            </View>
            <View style={styles.menuRow}>
              <Ionicons name="search-outline" size={11} color={c.ink} style={{ opacity: 0.5 }} />
              <Bar width={38} height={4} soft />
            </View>
          </View>
          {/* the fingertip */}
          <Animated.View style={[styles.tap, { borderColor: c.ink }, loop(tap)]} />
        </GlassCard>
      </Animated.View>

      {/* the confirmation */}
      <Animated.View style={[styles.saved, loop(chipConfirm)]}>
        <ArtChip word={t('art_saved')} icon="checkmark" solid />
      </Animated.View>
    </ArtStage>
  )
}

const styles = StyleSheet.create({
  pageWrap: { position: 'absolute', left: 34, top: 20 },
  page: { padding: 10, gap: 8 },
  hero: { height: 40, borderRadius: 8, alignItems: 'center', justifyContent: 'center' },
  ribbon: { position: 'absolute', top: -2, right: 12, width: 16, height: 30, alignItems: 'center' },
  ribbonBody: { width: 16, height: 30, borderTopLeftRadius: 2, borderTopRightRadius: 2 },
  ribbonNotch: {
    position: 'absolute',
    bottom: 0,
    width: 0,
    height: 0,
    borderLeftWidth: 8,
    borderRightWidth: 8,
    borderBottomWidth: 7,
    borderLeftColor: 'transparent',
    borderRightColor: 'transparent'
  },
  menu: { position: 'absolute', right: 14, top: 58 },
  menuBody: { paddingVertical: 8, paddingHorizontal: 6, gap: 4 },
  menuRow: { flexDirection: 'row', alignItems: 'center', gap: 6, height: 20, paddingHorizontal: 6 },
  rowLit: { position: 'absolute', left: 0, right: 0, top: 0, bottom: 0, borderRadius: 6 },
  tap: { position: 'absolute', left: 34, top: 30, width: 22, height: 22, borderRadius: 11, borderWidth: 2 },
  saved: { position: 'absolute', left: 64, top: 6 }
})
