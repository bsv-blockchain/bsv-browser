/**
 * The home page, shown for a new tab and in place of the default homepage
 * (Brave's new-tab page pattern): an ambient backdrop, the "Your browser /
 * wallet / identity" headline, a card of local numbers, pinned favourites, a
 * wallet set-up card in Web2 mode, recently closed tabs and suggested sites.
 * Private tabs get a plain page with the private-browsing note instead.
 * Long-press any tile or row for the same action menu as everywhere else.
 */
import { pinToast } from '@/utils/undoToasts'
import React from 'react'
import { Keyboard, ScrollView, StyleSheet, Text, TouchableOpacity, View } from 'react-native'
import { observer } from 'mobx-react-lite'
import { useTranslation } from 'react-i18next'
import { SiteIcon } from '@/components/browser/SiteIcon'
import { Ionicons } from '@expo/vector-icons'
import Animated, { FadeIn, useReducedMotion } from 'react-native-reanimated'
import { useTheme } from '@bsv/expo-wallet-toolbox/core/theme/ThemeContext'
import { radii, spacing, typography } from '@bsv/expo-wallet-toolbox/core/theme/tokens'
import bookmarkStore from '@/stores/BookmarkStore'
import tabStore from '@/stores/TabStore'
import { FEATURED_SITES } from '@/shared/featuredSites'
import { linkActions, showActionMenu } from '@/components/browser/ActionMenu'
import { hostOf } from '@/utils/generalHelpers'
import { router } from 'expo-router'
import { useBrowserMode } from '@/context/BrowserModeContext'
import type { HistoryEntry } from '@/shared/types/browser'
import { PrivateHome } from '@/components/browser/PrivateHome'
import { WalletBadge } from '@/components/art/StatusArt'
import { HomeBackdrop, HomeHeadline, HomeStats } from '@/components/browser/HomeHero'

const WEEK = 7 * 24 * 60 * 60 * 1000

function Tile({
  title,
  url,
  onOpen,
  onLongPress
}: {
  title: string
  url: string
  onOpen: () => void
  onLongPress: () => void
}) {
  const { colors } = useTheme()
  return (
    <TouchableOpacity
      style={styles.tile}
      onPress={onOpen}
      onLongPress={onLongPress}
      activeOpacity={0.6}
      accessibilityRole="button"
      accessibilityLabel={title || url}
    >
      <SiteIcon url={url} size={56} radius={radii.lg} style={styles.tileIcon} />
      <Text numberOfLines={1} style={[styles.tileLabel, { color: colors.textPrimary }]}>
        {title || hostOf(url)}
      </Text>
    </TouchableOpacity>
  )
}

function StartPageBase({
  topInset,
  bottomInset,
  onNavigate,
  history
}: {
  topInset: number
  bottomInset: number
  onNavigate: (url: string) => void
  history: HistoryEntry[]
}) {
  const { t } = useTranslation()
  const { colors } = useTheme()
  const reduced = useReducedMotion()
  const { isWeb2Mode } = useBrowserMode()
  const pinned = bookmarkStore.pinned
  const closed = tabStore.recentlyClosed.slice(0, 3)
  const isPrivate = !!tabStore.activeTab?.isPrivate

  const [openedAt] = React.useState(() => Date.now())
  // most visited sites over the last 30 days, not already pinned (Brave's top sites)
  const pinnedKey = bookmarkStore.pinned.map(b => hostOf(b.url)).join('|')
  const frequent = React.useMemo(() => {
    const since = openedAt - 30 * 24 * 60 * 60 * 1000
    const pinnedHosts = new Set(pinnedKey.split('|'))
    const byHost = new Map<string, { count: number; url: string; title: string }>()
    for (const h of history) {
      if (h.timestamp < since || !h.url.startsWith('http')) continue
      const host = hostOf(h.url)
      if (!host || pinnedHosts.has(host)) continue
      const entry = byHost.get(host)
      if (entry) entry.count++
      else byHost.set(host, { count: 1, url: h.url, title: h.title })
    }
    return [...byHost.values()]
      .filter(e => e.count >= 2)
      .sort((a, b) => b.count - a.count)
      .slice(0, 8)
  }, [history, openedAt, pinnedKey])

  const sitesThisWeek = React.useMemo(() => {
    const since = openedAt - WEEK
    const hosts = new Set<string>()
    for (const h of history) if (h.timestamp >= since) hosts.add(hostOf(h.url))
    hosts.delete('')
    return hosts.size
  }, [history, openedAt])
  const openTabs = tabStore.tabs.filter(tab => !tab.isPrivate).length

  const open = (url: string) => {
    Keyboard.dismiss()
    onNavigate(url)
  }

  const tileMenu = (title: string, url: string, isPinnedTile: boolean) =>
    showActionMenu({
      title: title || url,
      subtitle: url,
      actions: [
        { key: 'open', label: t('action_open'), icon: 'arrow-forward-outline', onPress: () => open(url) },
        {
          key: 'newtab',
          label: t('action_open_new_tab'),
          icon: 'add-circle-outline',
          onPress: () => tabStore.newTab(url)
        },
        {
          key: 'pin',
          label: isPinnedTile ? t('action_unpin') : t('action_pin'),
          icon: isPinnedTile ? 'pin' : 'pin-outline',
          onPress: () => {
            const now = bookmarkStore.togglePin(title || url, url)
            pinToast(now, () => bookmarkStore.togglePin(title || url, url))
          }
        },
        ...linkActions(url)
      ]
    })

  if (isPrivate) return <PrivateHome topInset={topInset} bottomInset={bottomInset} />

  return (
    <Animated.View
      entering={reduced ? undefined : FadeIn.duration(220)}
      // the grey canvas the flat cards sit on, as in Settings
      style={[StyleSheet.absoluteFill, { backgroundColor: colors.backgroundSecondary, zIndex: 2 }]}
    >
      {!isPrivate ? <HomeBackdrop /> : null}
      <ScrollView
        contentContainerStyle={{ paddingTop: topInset + spacing.xl, paddingBottom: bottomInset + spacing.xxxl }}
        keyboardShouldPersistTaps="handled"
        keyboardDismissMode="on-drag"
      >
        {!isPrivate ? (
          <>
            <HomeHeadline />
            <HomeStats sitesThisWeek={sitesThisWeek} bookmarks={bookmarkStore.bookmarks.length} tabs={openTabs} />
          </>
        ) : null}

        {/* Favourites */}
        <Text style={[styles.section, { color: colors.textSecondary }]} accessibilityRole="header">
          {t('favourites')}
        </Text>
        {pinned.length > 0 ? (
          <View style={styles.grid}>
            {pinned.map(b => (
              <Tile
                key={b.url}
                title={b.title}
                url={b.url}
                onOpen={() => open(b.url)}
                onLongPress={() => tileMenu(b.title, b.url, true)}
              />
            ))}
          </View>
        ) : (
          <View style={[styles.hint, { backgroundColor: colors.backgroundElevated }]}>
            <Ionicons name="pin-outline" size={18} color={colors.textSecondary} />
            <Text
              style={[styles.hintText, { color: colors.textSecondary }]}
              numberOfLines={1}
              adjustsFontSizeToFit
              minimumFontScale={0.85}
            >
              {t('favourites_hint')}
            </Text>
          </View>
        )}

        {/* Frequently visited */}
        {frequent.length > 0 ? (
          <>
            <Text style={[styles.section, { color: colors.textSecondary }]} accessibilityRole="header">
              {t('frequently_visited')}
            </Text>
            <View style={styles.grid}>
              {frequent.map(site => (
                <Tile
                  key={site.url}
                  title={site.title || hostOf(site.url)}
                  url={site.url}
                  onOpen={() => open(site.url)}
                  onLongPress={() => tileMenu(site.title, site.url, false)}
                />
              ))}
            </View>
          </>
        ) : null}

        {/* Web2 mode: the one step that unlocks payments and sign-in */}
        {isWeb2Mode && !isPrivate ? (
          <TouchableOpacity
            onPress={() => router.push('/wallet')}
            activeOpacity={0.8}
            style={[styles.walletCard, { backgroundColor: colors.backgroundElevated }]}
            accessibilityRole="button"
            accessibilityLabel={`${t('home_wallet_title')}. ${t('home_wallet_body')}`}
          >
            <WalletBadge size={46} />
            <View style={{ flex: 1 }}>
              <Text style={[styles.walletTitle, { color: colors.textPrimary }]}>{t('home_wallet_title')}</Text>
              <Text style={[styles.walletBody, { color: colors.textSecondary }]}>{t('home_wallet_body')}</Text>
            </View>
            <Ionicons name="chevron-forward" size={18} color={colors.textTertiary} />
          </TouchableOpacity>
        ) : null}

        {/* Recently closed */}
        {closed.length > 0 ? (
          <>
            <Text style={[styles.section, { color: colors.textSecondary }]} accessibilityRole="header">
              {t('recently_closed')}
            </Text>
            <View style={[styles.list, { backgroundColor: colors.backgroundElevated }]}>
              {closed.map((c, i) => (
                <TouchableOpacity
                  key={`${c.url}-${c.closedAt}`}
                  style={styles.row}
                  onPress={() => {
                    Keyboard.dismiss()
                    // reopen in place of this blank tab
                    const blankId = tabStore.activeTabId
                    if (tabStore.reopenClosedTab(i)) tabStore.closeTab(blankId)
                  }}
                  onLongPress={() => tileMenu(c.title, c.url, bookmarkStore.isPinned(c.url))}
                  accessibilityRole="button"
                  accessibilityHint={t('reopen_tab')}
                >
                  <SiteIcon url={c.url} size={28} radius={7} />
                  <View style={{ flex: 1 }}>
                    <Text numberOfLines={1} style={[styles.rowTitle, { color: colors.textPrimary }]}>
                      {c.title}
                    </Text>
                    <Text numberOfLines={1} style={[styles.rowUrl, { color: colors.textSecondary }]}>
                      {hostOf(c.url)}
                    </Text>
                  </View>
                  {/* inset under the text, as in the settings lists */}
                  {i < closed.length - 1 ? (
                    <View style={[styles.rowRule, { backgroundColor: colors.separator }]} />
                  ) : null}
                </TouchableOpacity>
              ))}
            </View>
          </>
        ) : null}

        {/* Suggested (curated in shared/featuredSites.ts; hidden while empty) */}
        {FEATURED_SITES.length > 0 ? (
          <>
            <Text style={[styles.section, { color: colors.textSecondary }]} accessibilityRole="header">
              {t('suggested_sites')}
            </Text>
            <View style={styles.grid}>
              {FEATURED_SITES.map(site => (
                <Tile
                  key={site.url}
                  title={site.title}
                  url={site.url}
                  onOpen={() => open(site.url)}
                  onLongPress={() => tileMenu(site.title, site.url, bookmarkStore.isPinned(site.url))}
                />
              ))}
            </View>
          </>
        ) : null}
      </ScrollView>
    </Animated.View>
  )
}

export const StartPage = observer(StartPageBase)

const styles = StyleSheet.create({
  section: {
    ...typography.sectionHeader,
    marginHorizontal: spacing.xl,
    marginTop: spacing.xxl,
    marginBottom: spacing.sm
  },
  grid: { flexDirection: 'row', flexWrap: 'wrap', paddingHorizontal: spacing.md },
  tile: { width: '25%', alignItems: 'center', marginBottom: spacing.lg },
  tileIcon: { marginBottom: spacing.xs },
  tileLabel: { ...typography.caption1, maxWidth: 76, textAlign: 'center' },
  hint: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.sm,
    marginHorizontal: spacing.lg,
    paddingVertical: spacing.md,
    paddingHorizontal: spacing.xl,
    borderRadius: radii.xl
  },
  hintText: { ...typography.footnote, flex: 1 },
  // flat cards on the canvas, as in Settings: no border, no shadow
  list: {
    marginHorizontal: spacing.lg,
    borderRadius: radii.xl,
    overflow: 'hidden'
  },
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.md,
    paddingVertical: spacing.md,
    paddingHorizontal: spacing.xl,
    minHeight: 54
  },
  rowRule: {
    position: 'absolute',
    left: spacing.xl + 28 + spacing.md,
    right: spacing.xl,
    bottom: 0,
    height: StyleSheet.hairlineWidth
  },
  rowTitle: { ...typography.subhead },
  rowUrl: { ...typography.caption1, marginTop: 1 },
  walletCard: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.md,
    marginHorizontal: spacing.lg,
    marginTop: spacing.xl,
    paddingVertical: spacing.md,
    paddingHorizontal: spacing.xl,
    borderRadius: radii.xl
  },
  walletTitle: { ...typography.headline },
  walletBody: { ...typography.footnote, marginTop: 2 }
})
