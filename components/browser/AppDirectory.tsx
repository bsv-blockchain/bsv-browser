/**
 * The start page's app directory, after desktop's Apps → Discover (pages/Dashboard/AppsHub.tsx):
 * a store you browse from the new tab. Category chips (All, the bigger categories, More for the
 * rest), a sort menu (Featured, Newest, A–Z, remembered), a New shelf of the last month's
 * listings, then one card per app with Get (or Open once the app has wallet access) at its end.
 * A card opens the app's page (the 'app-detail' sheet); Get / Open loads it in this tab.
 *
 * The directory is the overlay's (utils/apps/appDirectory.ts), loaded once per session. While it
 * can't be reached, the curated sites (shared/featuredSites.ts) stand in, with Try again.
 */
import React, { useEffect, useMemo, useState } from 'react'
import { ActivityIndicator, ScrollView, StyleSheet, Text, TouchableOpacity, View } from 'react-native'
import { observer } from 'mobx-react-lite'
import { useTranslation } from 'react-i18next'
import { Ionicons } from '@expo/vector-icons'
import { Image as ExpoImage } from 'expo-image'
import AsyncStorage from '@react-native-async-storage/async-storage'
import { useTheme } from '@bsv/expo-wallet-toolbox/core/theme/ThemeContext'
import { hitTargets, radii, spacing, typography } from '@bsv/expo-wallet-toolbox/core/theme/tokens'
import { useWallet } from '@bsv/expo-wallet-toolbox/core/context/WalletContext'
import { AppTrustBadge } from '@bsv/expo-wallet-toolbox/ui/components/ui/AppTrustBadge'
import { SiteIcon } from '@/components/browser/SiteIcon'
import { showActionMenu } from '@/components/browser/ActionMenu'
import { useSheet } from '@/context/SheetContext'
import { FEATURED_SITES } from '@/shared/featuredSites'
import { catalogNetworkOf, useAppDirectory } from '@/utils/apps/appDirectory'
import {
  ALL_CATEGORIES,
  appCategories,
  bare,
  categoryLabel,
  describes,
  directoryView,
  effectiveCategory,
  isDiscoverSort,
  isNew,
  launchableUrl,
  newestApps,
  splitCategories,
  subtitleOf,
  type AppCard,
  type DiscoverSort,
  DISCOVER_SORTS
} from '@/utils/apps/appsModel'
import { grantedHosts } from '@/utils/siteSecurity'

const SORT_KEY = 'apps_directory_sort_v1'
/** The sort last chosen (or read back), for the next new tab */
let lastSort: DiscoverSort | null = null
/** Cards shown before "Show all": the start page is a page of its own, not only the directory. */
const FIRST_PAGE = 12

/** The listing's icon (https), or the site's own icon when it has none or it fails. */
export function AppIcon({ app, size }: { app: Pick<AppCard, 'icon' | 'domain' | 'url'>; size: number }) {
  const { colors } = useTheme()
  const [broken, setBroken] = useState(false)
  const radius = Math.round(size * 0.24)
  if (!app.icon || broken) return <SiteIcon url={launchableUrl(app) ?? `https://${bare(app.domain)}`} size={size} radius={radius} />
  return (
    <View
      style={{ width: size, height: size, borderRadius: radius, overflow: 'hidden', backgroundColor: colors.surfaceSunken }}
      accessibilityElementsHidden
      importantForAccessibility="no-hide-descendants"
    >
      <ExpoImage
        source={{ uri: app.icon }}
        style={StyleSheet.absoluteFill}
        contentFit="cover"
        cachePolicy="memory-disk"
        transition={120}
        onError={() => setBroken(true)}
      />
    </View>
  )
}

/** Sites the wallet holds access for (desktop's "Connected"), read once the wallet is open. */
function useConnectedHosts(): Set<string> {
  const { managers, adminOriginator } = useWallet()
  const wallet = managers?.permissionsManager
  const [hosts, setHosts] = useState<Set<string>>(new Set())
  useEffect(() => {
    if (!wallet || !adminOriginator) return
    let alive = true
    void grantedHosts({ wallet, adminOriginator } as Parameters<typeof grantedHosts>[0]).then(found => {
      if (alive && found) setHosts(new Set([...found].map(host => host.replace(/^www\./, ''))))
    })
    return () => {
      alive = false
    }
  }, [wallet, adminOriginator])
  return hosts
}

export const isConnectedTo = (hosts: Set<string>, app: Pick<AppCard, 'domain' | 'url'>) => {
  const url = launchableUrl(app)
  const host = url ? new URL(url).hostname.toLowerCase().replace(/^www\./, '') : ''
  return !!host && (hosts.has(host) || hosts.has(bare(app.domain).replace(/^www\./, '')))
}

function Chip({ label, count, on, onPress, trailing }: { label: string; count?: number; on: boolean; onPress: () => void; trailing?: React.ReactNode }) {
  const { colors } = useTheme()
  return (
    <TouchableOpacity
      onPress={onPress}
      activeOpacity={0.7}
      style={[styles.chip, { backgroundColor: on ? colors.fill : colors.fillTertiary }]}
      accessibilityRole="button"
      accessibilityState={{ selected: on }}
      accessibilityLabel={count === undefined ? label : `${label}, ${count}`}
    >
      <Text style={[styles.chipText, { color: on ? colors.textPrimary : colors.textSecondary, fontWeight: on ? '600' : '500' }]}>{label}</Text>
      {count !== undefined ? <Text style={[styles.chipCount, { color: colors.textSecondary }]}>{count}</Text> : null}
      {trailing}
    </TouchableOpacity>
  )
}

function AppDirectoryBase({ onOpen }: { onOpen: (url: string) => void }) {
  const { t, i18n } = useTranslation()
  const { colors } = useTheme()
  const sheet = useSheet()
  const { selectedNetwork } = useWallet()
  const network = catalogNetworkOf(selectedNetwork)
  const directory = useAppDirectory(network)
  const connected = useConnectedHosts()

  // the last choice, saved and kept in memory, so a new tab opens on it straight away
  const [sort, setSortState] = useState<DiscoverSort>(lastSort ?? 'featured')
  useEffect(() => {
    if (lastSort) return
    AsyncStorage.getItem(SORT_KEY)
      .then(saved => {
        if (isDiscoverSort(saved)) {
          lastSort = saved
          setSortState(saved)
        }
      })
      .catch(() => {})
  }, [])
  const setSort = (next: DiscoverSort) => {
    lastSort = next
    setSortState(next)
    AsyncStorage.setItem(SORT_KEY, next).catch(() => {})
  }
  const [category, setCategory] = useState(ALL_CATEGORIES)
  const [showAll, setShowAll] = useState(false)

  const categories = useMemo(() => appCategories(directory.cards), [directory.cards])
  const active = effectiveCategory(category, categories)
  const { shown, more } = splitCategories(categories)
  const fromMore = more.find(entry => entry.key === active)
  const apps = useMemo(
    () => directoryView(directory.cards, { category: active, sort, locale: i18n.language }),
    [directory.cards, active, sort, i18n.language]
  )
  const newest = useMemo(() => newestApps(directory.cards), [directory.cards])
  const visible = showAll ? apps : apps.slice(0, FIRST_PAGE)

  const openDetails = (app: AppCard) => sheet.push('app-detail', { app, connected: isConnectedTo(connected, app) })
  const launch = (app: AppCard) => {
    const url = launchableUrl(app)
    if (url) onOpen(url)
  }

  const chooseSort = () =>
    showActionMenu({
      title: t(`apps_sort_${sort}`),
      actions: DISCOVER_SORTS.map(option => ({
        key: option,
        label: t(`apps_sort_${option}`),
        icon: option === sort ? 'checkmark' : option === 'newest' ? 'time-outline' : option === 'name' ? 'text-outline' : 'star-outline',
        onPress: () => setSort(option)
      }))
    })
  const chooseMore = () =>
    showActionMenu({
      title: t('apps_v2_categories'),
      actions: more.map(entry => ({
        key: entry.key,
        label: `${entry.label} (${entry.count})`,
        icon: entry.key === active ? 'checkmark' : 'pricetag-outline',
        onPress: () => setCategory(entry.key)
      }))
    })

  // Nothing from the overlay (yet, or at all): the curated sites, when there are any, and a way to try again.
  if (!directory.cards.length) {
    if (!directory.settled || directory.loading) {
      return (
        <>
          <Text style={[styles.section, { color: colors.textSecondary }]} accessibilityRole="header">
            {t('a11y_page_apps')}
          </Text>
          <View style={styles.loading}>
            <ActivityIndicator color={colors.textSecondary} accessibilityLabel={t('a11y_page_apps')} />
          </View>
        </>
      )
    }
    return (
      <>
        <Text style={[styles.section, { color: colors.textSecondary }]} accessibilityRole="header">
          {FEATURED_SITES.length ? t('suggested_sites') : t('a11y_page_apps')}
        </Text>
        {FEATURED_SITES.length ? (
          <View style={[styles.list, { backgroundColor: colors.backgroundElevated }]}>
            {FEATURED_SITES.map((site, i) => (
              <TouchableOpacity
                key={site.url}
                style={styles.row}
                onPress={() => onOpen(site.url)}
                accessibilityRole="button"
                accessibilityLabel={site.title}
              >
                <SiteIcon url={site.url} size={40} radius={10} />
                <View style={styles.rowBody}>
                  <Text style={[styles.name, { color: colors.textPrimary }]} numberOfLines={1}>
                    {site.title}
                  </Text>
                  {site.description ? (
                    <Text style={[styles.subtitle, { color: colors.textSecondary }]} numberOfLines={2}>
                      {site.description}
                    </Text>
                  ) : null}
                </View>
                {i < FEATURED_SITES.length - 1 ? <View style={[styles.rule, { backgroundColor: colors.separator }]} /> : null}
              </TouchableOpacity>
            ))}
          </View>
        ) : null}
        {/* failed, or nothing came back and there are no suggested sites: never a bare heading */}
        {directory.failed || !FEATURED_SITES.length ? (
          <TouchableOpacity
            onPress={directory.reload}
            style={[styles.retry, { backgroundColor: colors.backgroundElevated }]}
            accessibilityRole="button"
            accessibilityLabel={`${t('apps_load_failed')}. ${t('try_again')}`}
          >
            <Ionicons name="cloud-offline-outline" size={18} color={colors.textSecondary} />
            <Text style={[styles.retryText, { color: colors.textSecondary }]} numberOfLines={2}>
              {t('apps_load_failed')}
            </Text>
            <Text style={[styles.retryAction, { color: colors.info }]}>{t('try_again')}</Text>
          </TouchableOpacity>
        ) : null}
      </>
    )
  }

  return (
    <>
      <View style={styles.headerRow}>
        <Text style={[styles.section, styles.sectionInRow, { color: colors.textSecondary }]} accessibilityRole="header">
          {t('a11y_page_apps')}
        </Text>
        <TouchableOpacity
          onPress={chooseSort}
          hitSlop={8}
          // plain text and a chevron: a menu, not one of the category chips below
          style={styles.sortChip}
          accessibilityRole="button"
          accessibilityLabel={t(`apps_sort_${sort}`)}
        >
          <Text style={[styles.sortText, { color: colors.textPrimary }]}>{t(`apps_sort_${sort}`)}</Text>
          <Ionicons name="chevron-down" size={14} color={colors.textSecondary} />
        </TouchableOpacity>
      </View>

      {/* Categories: one row that scrolls, never wraps (Raycast Store) */}
      {categories.length >= 2 ? (
        <ScrollView
          horizontal
          showsHorizontalScrollIndicator={false}
          contentContainerStyle={styles.chips}
          accessibilityLabel={t('apps_v2_categories')}
        >
          <Chip label={t('apps_v2_category_all')} count={directory.cards.length} on={active === ALL_CATEGORIES} onPress={() => setCategory(ALL_CATEGORIES)} />
          {shown.map(entry => (
            <Chip key={entry.key} label={entry.label} count={entry.count} on={active === entry.key} onPress={() => setCategory(entry.key)} />
          ))}
          {fromMore ? (
            <Chip label={fromMore.label} count={fromMore.count} on onPress={chooseMore} />
          ) : more.length ? (
            <Chip
              label={t('apps_v2_category_more')}
              count={more.length}
              on={false}
              onPress={chooseMore}
              trailing={<Ionicons name="chevron-down" size={13} color={colors.textSecondary} />}
            />
          ) : null}
        </ScrollView>
      ) : null}

      {/* The New shelf: the latest listings in one row, as the stores lead with */}
      {active === ALL_CATEGORIES && newest.length > 1 ? (
        <>
          <Text style={[styles.shelfTitle, { color: colors.textPrimary }]} accessibilityRole="header">
            {t('apps_new_shelf')}
          </Text>
          <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.shelf} snapToInterval={232} decelerationRate="fast">
            {newest.map(app => (
              <TouchableOpacity
                key={app.domain}
                onPress={() => openDetails(app)}
                activeOpacity={0.8}
                style={[styles.shelfCard, { backgroundColor: colors.backgroundElevated }]}
                accessibilityRole="button"
                accessibilityLabel={`${app.name}. ${subtitleOf(app) || app.domain}`}
              >
                <View style={[styles.shelfArt, { backgroundColor: colors.fillTertiary }]}>
                  {app.banner ? (
                    <ExpoImage source={{ uri: app.banner }} style={StyleSheet.absoluteFill} contentFit="cover" cachePolicy="memory-disk" />
                  ) : (
                    <AppIcon app={app} size={44} />
                  )}
                </View>
                <View style={styles.shelfText}>
                  <Text style={[styles.shelfName, { color: colors.textPrimary }]} numberOfLines={1}>
                    {app.name}
                  </Text>
                  <Text style={[styles.subtitle, { color: colors.textSecondary }]} numberOfLines={1}>
                    {subtitleOf(app) || app.domain}
                  </Text>
                </View>
              </TouchableOpacity>
            ))}
          </ScrollView>
        </>
      ) : null}

      {/* One card per app: icon, name (Verified), a one-line subtitle, chips, and Get / Open */}
      <View style={[styles.list, { backgroundColor: colors.backgroundElevated }]}>
        {visible.map((app, i) => {
          const isConnected = isConnectedTo(connected, app)
          const subtitle = describes(app) ? subtitleOf(app) : app.domain
          const fresh = isNew(app)
          return (
            <TouchableOpacity
              key={`${app.domain}-${i}`}
              style={styles.row}
              onPress={() => openDetails(app)}
              activeOpacity={0.6}
              accessibilityRole="button"
              accessibilityLabel={[app.name, subtitle, fresh ? t('apps_new') : '', isConnected ? t('apps_v2_connected_badge') : ''].filter(Boolean).join(', ')}
            >
              <AppIcon app={app} size={48} />
              <View style={styles.rowBody}>
                <View style={styles.nameRow}>
                  <Text style={[styles.name, { color: colors.textPrimary }]} numberOfLines={1}>
                    {app.name}
                  </Text>
                  <AppTrustBadge originator={app.domain} appName={app.name} listing={{ domain: app.domain, url: app.url, publisher: app.publisher }} />
                </View>
                <Text style={[styles.subtitle, { color: colors.textSecondary }]} numberOfLines={2}>
                  {subtitle}
                </Text>
                {fresh || app.category ? (
                  <View style={styles.tags}>
                    {fresh ? (
                      <Text style={[styles.newPill, { color: colors.background, backgroundColor: colors.textPrimary }]}>{t('apps_new')}</Text>
                    ) : null}
                    {app.category ? (
                      <Text style={[styles.pill, { color: colors.textSecondary, backgroundColor: colors.fillTertiary }]} numberOfLines={1}>
                        {categoryLabel(app.category)}
                      </Text>
                    ) : null}
                  </View>
                ) : null}
              </View>
              <TouchableOpacity
                onPress={() => launch(app)}
                hitSlop={{ top: 8, bottom: 8, left: 6, right: 6 }}
                style={[styles.get, { backgroundColor: isConnected ? colors.textPrimary : colors.fillSecondary }]}
                accessibilityRole="button"
                accessibilityLabel={`${isConnected ? t('apps_menu_open') : t('apps_get')}, ${app.name}`}
                accessibilityHint={isConnected ? undefined : t('apps_get_hint')}
              >
                <Text style={[styles.getText, { color: isConnected ? colors.background : colors.textPrimary }]}>
                  {isConnected ? t('apps_menu_open') : t('apps_get')}
                </Text>
              </TouchableOpacity>
              {i < visible.length - 1 ? <View style={[styles.rule, styles.ruleWide, { backgroundColor: colors.separator }]} /> : null}
            </TouchableOpacity>
          )
        })}
      </View>
      {!showAll && apps.length > FIRST_PAGE ? (
        <TouchableOpacity onPress={() => setShowAll(true)} style={styles.more} accessibilityRole="button">
          <Text style={[styles.moreText, { color: colors.info }]}>{t('palette_show_all', { count: apps.length })}</Text>
        </TouchableOpacity>
      ) : null}
      {directory.failed ? (
        <TouchableOpacity onPress={directory.reload} style={styles.more} accessibilityRole="button">
          <Text style={[styles.moreText, { color: colors.info }]}>{`${t('apps_load_failed')} · ${t('try_again')}`}</Text>
        </TouchableOpacity>
      ) : null}
    </>
  )
}

export const AppDirectory = observer(AppDirectoryBase)

const styles = StyleSheet.create({
  section: {
    ...typography.sectionHeader,
    marginHorizontal: spacing.xl,
    marginTop: spacing.xxl,
    marginBottom: spacing.sm
  },
  headerRow: { flexDirection: 'row', alignItems: 'flex-end', justifyContent: 'space-between', marginTop: spacing.xxl, marginBottom: spacing.sm, marginRight: spacing.lg },
  sectionInRow: { marginTop: 0, marginBottom: 0 },
  sortChip: { flexDirection: 'row', alignItems: 'center', gap: 4, height: 30 },
  sortText: { ...typography.subhead, fontWeight: '600' },
  chips: { gap: spacing.sm, paddingHorizontal: spacing.lg, paddingBottom: spacing.md },
  chip: { flexDirection: 'row', alignItems: 'center', gap: 6, height: 34, paddingHorizontal: spacing.md, borderRadius: radii.pill },
  chipText: { ...typography.subhead },
  chipCount: { ...typography.footnote, fontVariant: ['tabular-nums'] },
  shelfTitle: { ...typography.headline, marginHorizontal: spacing.xl, marginTop: spacing.xs, marginBottom: spacing.sm },
  shelf: { gap: spacing.md, paddingHorizontal: spacing.lg, paddingBottom: spacing.lg },
  shelfCard: { width: 220, borderRadius: radii.xl, overflow: 'hidden' },
  shelfArt: { height: 92, alignItems: 'center', justifyContent: 'center', overflow: 'hidden' },
  shelfText: { padding: spacing.md },
  shelfName: { ...typography.subhead, fontWeight: '600' },
  list: { marginHorizontal: spacing.lg, borderRadius: radii.xl, overflow: 'hidden' },
  // the icon's top lines up with the app's name, however long the description under it
  row: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: spacing.md,
    paddingVertical: spacing.md,
    paddingHorizontal: spacing.lg,
    minHeight: 72
  },
  rowBody: { flex: 1, minWidth: 0 },
  nameRow: { flexDirection: 'row', alignItems: 'center', gap: spacing.xs },
  name: { ...typography.headline, flexShrink: 1 },
  subtitle: { ...typography.footnote, marginTop: 2 },
  tags: { flexDirection: 'row', gap: spacing.xs, marginTop: spacing.xs },
  pill: { ...typography.caption2, paddingHorizontal: spacing.sm, paddingVertical: 1, borderRadius: radii.pill, overflow: 'hidden' },
  newPill: { ...typography.caption2, fontWeight: '700', paddingHorizontal: spacing.sm, paddingVertical: 1, borderRadius: radii.pill, overflow: 'hidden' },
  // centred on the 48pt icon beside it
  get: {
    marginTop: 8,
    minWidth: 64,
    height: 32,
    paddingHorizontal: spacing.md,
    borderRadius: radii.pill,
    alignItems: 'center',
    justifyContent: 'center'
  },
  getText: { ...typography.subhead, fontWeight: '700' },
  rule: { position: 'absolute', left: spacing.lg + 40 + spacing.md, right: spacing.lg, bottom: 0, height: StyleSheet.hairlineWidth },
  ruleWide: { left: spacing.lg + 48 + spacing.md },
  more: { alignSelf: 'center', minHeight: hitTargets.minimum, justifyContent: 'center', paddingHorizontal: spacing.lg, marginTop: spacing.xs },
  moreText: { ...typography.subhead, fontWeight: '600' },
  loading: { height: 96, alignItems: 'center', justifyContent: 'center' },
  retry: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.sm,
    marginHorizontal: spacing.lg,
    marginTop: spacing.sm,
    paddingVertical: spacing.md,
    paddingHorizontal: spacing.xl,
    borderRadius: radii.xl,
    minHeight: hitTargets.minimum
  },
  retryText: { ...typography.footnote, flex: 1 },
  retryAction: { ...typography.footnote, fontWeight: '600' }
})
