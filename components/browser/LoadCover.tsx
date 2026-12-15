import React, { useEffect, useState } from 'react'
import { Image, Platform, Pressable, StyleSheet, Text, View } from 'react-native'
import Animated, {
  Easing,
  FadeIn,
  FadeOut,
  cancelAnimation,
  useAnimatedStyle,
  useReducedMotion,
  useSharedValue,
  withRepeat,
  withTiming
} from 'react-native-reanimated'
import { observer } from 'mobx-react-lite'
import { useTranslation } from 'react-i18next'
import { Ionicons } from '@expo/vector-icons'
import { useTheme } from '@bsv/expo-wallet-toolbox/core/theme/ThemeContext'
import { radii, spacing, typography } from '@bsv/expo-wallet-toolbox/core/theme/tokens'
import tabStore from '@/stores/TabStore'
import loadCoverStore from '@/stores/loadCoverStore'
import { hostOf } from '@/utils/generalHelpers'
import { SiteIcon } from './SiteIcon'

/**
 * What shows over the page while the active tab loads (stores/loadCoverStore):
 *
 *  - hold: the page you were on stays, a little faded, until the new one paints
 *  - skeleton: the site's last snapshot (a tab's thumbnail of that site), faded and pulsing, or a
 *    page-shaped skeleton (header, hero, lines) with the site's icon and name; still under
 *    Reduce motion. A cold tab switch or a link from another app (tabStore.switchLoading) gets it too.
 *  - after 5 seconds: "Still loading <site>…" with Stop.
 *
 * It fades out at the new page's first paint. Positioned over the web view, below the chrome.
 */
const SLOW_MS = 5000

/** The newest snapshot of a site, from any tab (the tabs screen's thumbnails) */
function snapshotFor(url: string): string | null {
  const host = hostOf(url)
  if (!host) return null
  const own = tabStore.activeTab
  if (own?.thumbnailUri && own.thumbnailHost === host) return own.thumbnailUri
  return tabStore.tabs.find(t => t.thumbnailUri && t.thumbnailHost === host)?.thumbnailUri ?? null
}

function Pulse({ children, reduced }: { children: React.ReactNode; reduced: boolean }) {
  const glow = useSharedValue(0)
  useEffect(() => {
    if (reduced) return
    glow.value = withRepeat(withTiming(1, { duration: 900, easing: Easing.inOut(Easing.quad) }), -1, true)
    return () => cancelAnimation(glow)
  }, [glow, reduced])
  const style = useAnimatedStyle(() => ({ opacity: reduced ? 0.85 : 0.55 + glow.value * 0.45 }))
  return <Animated.View style={[StyleSheet.absoluteFill, style]}>{children}</Animated.View>
}

/** The site's last snapshot or a page-shaped skeleton, with its name: also the wait for the wallet */
export function Skeleton({ url, reduced }: { url: string; reduced: boolean }) {
  const { colors } = useTheme()
  const snapshot = snapshotFor(url)
  const block = { backgroundColor: colors.fill }
  return (
    <View style={[StyleSheet.absoluteFill, { backgroundColor: colors.background }]}>
      <Pulse reduced={reduced}>
        {snapshot ? (
          // the site as you last saw it, faded, until the real page paints over it
          <Image source={{ uri: snapshot }} style={styles.snapshot} resizeMode="cover" blurRadius={Platform.OS === 'android' ? 1 : 0} />
        ) : (
          <View style={styles.page}>
            <View style={[styles.bar, block]} />
            <View style={[styles.hero, block]} />
            <View style={[styles.line, block, { width: '92%' }]} />
            <View style={[styles.line, block, { width: '84%' }]} />
            <View style={[styles.line, block, { width: '60%' }]} />
            <View style={styles.cards}>
              <View style={[styles.card, block]} />
              <View style={[styles.card, block]} />
            </View>
            <View style={[styles.line, block, { width: '88%' }]} />
            <View style={[styles.line, block, { width: '70%' }]} />
          </View>
        )}
      </Pulse>
      {/* where you're going: the site's icon and name, on top of either */}
      <View style={styles.siteWrap} pointerEvents="none">
        <View style={[styles.site, { backgroundColor: colors.backgroundElevated }]}>
          <SiteIcon url={url} size={20} radius={5} />
          <Text style={[styles.siteName, { color: colors.textPrimary }]} numberOfLines={1}>
            {hostOf(url)}
          </Text>
        </View>
      </View>
    </View>
  )
}

export const LoadCover = observer(function LoadCover(props: {
  topInset: number
  bottomReservedHeight: number
  addressBarIsAtTop: boolean
  isFullscreen: boolean
  onStop: () => void
}) {
  const { t } = useTranslation()
  const { colors } = useTheme()
  const reduced = useReducedMotion()
  const active = tabStore.activeTab
  const own = loadCoverStore.tabId !== null && loadCoverStore.tabId === tabStore.activeTabId
  const skeleton = tabStore.switchLoading || (own && loadCoverStore.kind === 'skeleton')
  const hold = !skeleton && own && loadCoverStore.kind === 'hold'
  const url = (own ? loadCoverStore.url : '') || active?.url || ''
  const visible = skeleton || hold

  // "Still loading" after a while, counted from when this cover appeared
  const [slowFor, setSlowFor] = useState('')
  const key = visible ? `${tabStore.activeTabId}:${url}` : ''
  useEffect(() => {
    if (!key) return
    const timer = setTimeout(() => setSlowFor(key), SLOW_MS)
    return () => clearTimeout(timer)
  }, [key])
  const slow = !!key && slowFor === key

  if (!visible) return null
  const { topInset, bottomReservedHeight, addressBarIsAtTop, isFullscreen } = props
  return (
    <Animated.View
      key={key}
      entering={reduced ? undefined : FadeIn.duration(120)}
      exiting={reduced ? undefined : FadeOut.duration(180)}
      pointerEvents="box-none"
      style={[
        styles.cover,
        {
          top: isFullscreen ? 0 : topInset,
          bottom: Platform.OS === 'android' && !addressBarIsAtTop && !isFullscreen ? bottomReservedHeight : 0
        }
      ]}
    >
      {skeleton ? (
        <Skeleton url={url} reduced={reduced} />
      ) : (
        // the page you were on, faded: the next one is on its way
        <View pointerEvents="none" style={[StyleSheet.absoluteFill, { backgroundColor: colors.background, opacity: 0.4 }]} />
      )}
      {slow ? (
        <View style={styles.slowWrap} pointerEvents="box-none">
          <View style={[styles.slow, { backgroundColor: colors.backgroundElevated, borderColor: colors.separator }]}>
            <Text style={[styles.slowText, { color: colors.textSecondary }]} numberOfLines={1}>
              {t('page_still_loading', { host: hostOf(url) })}
            </Text>
            <Pressable
              onPress={props.onStop}
              hitSlop={8}
              style={({ pressed }) => [styles.stop, { backgroundColor: colors.fill, opacity: pressed ? 0.6 : 1 }]}
              accessibilityRole="button"
              accessibilityLabel={t('a11y_stop_loading')}
            >
              <Ionicons name="close" size={14} color={colors.textPrimary} />
              <Text style={[styles.stopText, { color: colors.textPrimary }]}>{t('page_stop')}</Text>
            </Pressable>
          </View>
        </View>
      ) : null}
    </Animated.View>
  )
})

const styles = StyleSheet.create({
  // above the warm-pool web views (1) and the homepage cover (2), as the old spinner was
  cover: { position: 'absolute', left: 0, right: 0, zIndex: 3 },
  snapshot: { width: '100%', height: '100%', opacity: 0.6 },
  page: { padding: spacing.lg, gap: spacing.md },
  bar: { height: 28, borderRadius: radii.sm, width: '45%' },
  hero: { height: 180, borderRadius: radii.lg, marginTop: spacing.sm },
  line: { height: 12, borderRadius: 6 },
  cards: { flexDirection: 'row', gap: spacing.md, marginVertical: spacing.sm },
  card: { flex: 1, height: 110, borderRadius: radii.md },
  siteWrap: { position: 'absolute', top: spacing.xl, left: 0, right: 0, alignItems: 'center' },
  site: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.sm,
    paddingHorizontal: spacing.md,
    paddingVertical: spacing.sm,
    borderRadius: radii.pill,
    maxWidth: '80%'
  },
  siteName: { ...typography.subhead, fontWeight: '600', flexShrink: 1 },
  slowWrap: { position: 'absolute', bottom: spacing.xl, left: 0, right: 0, alignItems: 'center' },
  slow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.md,
    paddingLeft: spacing.lg,
    paddingRight: spacing.sm,
    paddingVertical: spacing.sm,
    borderRadius: radii.pill,
    borderWidth: StyleSheet.hairlineWidth,
    maxWidth: '90%'
  },
  slowText: { ...typography.footnote, flexShrink: 1 },
  stop: { flexDirection: 'row', alignItems: 'center', gap: 4, paddingHorizontal: spacing.md, paddingVertical: 6, borderRadius: radii.pill },
  stopText: { ...typography.footnote, fontWeight: '600' }
})
