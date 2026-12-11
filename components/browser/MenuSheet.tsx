/**
 * The ••• menu (Chrome iOS pattern), on a two-height sheet (DetentSheet):
 *
 *   [destinations, one row scrolling sideways: Wallet · Messages · Connections · Tabs ·
 *    Recently closed · Bookmarks · History · Downloads · Settings · Edit]   ← the last tile peeks
 *   [identity card: your wallet identity, or Set up your wallet in Web2 mode]
 *   [Reload · New tab · New private tab · Scan QR code]   ← all visible at half height
 *   [this page, under its header (a tap: Site settings) with what protects it: Share · Copy link ·
 *    Bookmark · Pin · Add to Home screen · Find · Reader · Translate · Print or save as PDF ·
 *    Text size · Desktop site · Dark web pages · Site settings]                ← below the fold
 *   [Report a problem]
 *   [Set as default browser, until it is]                 ← Android
 *
 * Destinations are places (tiles); everything else is something you do (rows,
 * label left, icon or control right). The page group only appears on a web
 * page. Edit swaps the content for a list where destinations can be hidden and
 * reordered (stores/menuPrefsStore). Badges come from real state only: a dot on
 * Connections while a desktop session is live.
 */
import { ThemedSwitch } from '@bsv/expo-wallet-toolbox/ui/components/ui/ThemedSwitch'
import React, { useState } from 'react'
import { Platform, ScrollView, StyleSheet, Text, TouchableOpacity, View } from 'react-native'
import { observer } from 'mobx-react-lite'
import { useTranslation } from 'react-i18next'
import { Ionicons } from '@expo/vector-icons'
import Svg, { Defs, LinearGradient, Rect, Stop } from 'react-native-svg'
import { useTheme } from '@bsv/expo-wallet-toolbox/core/theme/ThemeContext'
import { radii, spacing, typography } from '@bsv/expo-wallet-toolbox/core/theme/tokens'
import { Button } from '@bsv/expo-wallet-toolbox/ui/components/ui/Button'
import { GroupedSection } from '@bsv/expo-wallet-toolbox/ui/components/ui/GroupedList'
import { ListRow } from '@bsv/expo-wallet-toolbox/ui/components/ui/ListRow'
import UserAvatar from '@bsv/expo-wallet-toolbox/ui/components/wallet/UserAvatar'
import { useProfiles } from '@bsv/expo-wallet-toolbox/core/profiles/profileStore'
import { profileLabel } from '@bsv/expo-wallet-toolbox/core/profiles/profileLabel'
import { useWalletConnection } from '@bsv/expo-wallet-toolbox/core/context/WalletConnectionContext'
import { useWalletSummary } from '@bsv/expo-wallet-toolbox/core/walletSummary'
import bookmarkStore from '@/stores/BookmarkStore'
import menuPrefsStore, { type MenuDestination } from '@/stores/menuPrefsStore'
import { isDefaultHomepage } from '@/shared/constants'
import tabStore from '@/stores/TabStore'
import browserPrefsStore from '@/stores/browserPrefsStore'
import contentBlockingStore from '@/stores/contentBlockingStore'
import { canBlockContent } from '@/modules/key-commands'
import { showActionMenu } from '@/components/browser/ActionMenu'
import { useMessages } from '@/components/wallet/messages/messagesStore'
import { PlugIcon } from '@/components/browser/PlugIcon'
import { hostOf } from '@/utils/generalHelpers'
import { DetentSheet } from './DetentSheet'
import { WalletBadge } from '@/components/art/StatusArt'
import { isTranslated } from '@/utils/translate'
import { SiteIcon } from './SiteIcon'

type IconName = React.ComponentProps<typeof Ionicons>['name']

export interface MenuSheetProps {
  visible: boolean
  onClose: () => void
  /** Web3 mode: there is a wallet, so Connections and the identity card apply */
  showConnections: boolean
  textSize: number
  onTextSizeStep: (direction: 1 | -1) => void
  onNewTab: () => void
  onNewPrivateTab: () => void
  onTabs: () => void
  onBookmarks: () => void
  onHistory: () => void
  onDownloads: () => void
  onWallet: () => void
  onConnections: () => void
  onSettings: () => void
  onShare: () => void
  onCopyLink: () => void
  onToggleBookmark: () => void
  onTogglePin: () => void
  onFindInPage: () => void
  onReader: () => void
  onTranslate: () => void
  onToggleDesktopMode: () => void
  onSiteSettings: () => void
  onReload: () => void
  onReportProblem: () => void
  onMessages: () => void
  onScan: () => void
  /** Android, where the launcher takes pinned shortcuts */
  onAddToHome?: () => void
  /** Android: Print / Save as PDF */
  onPrint?: () => void
  /** Android, until the app is the default browser */
  onSetDefaultBrowser?: () => void
}

const DEST_ICONS: Record<MenuDestination, IconName> = {
  bookmarks: 'star-outline',
  history: 'time-outline',
  downloads: 'download-outline',
  tabs: 'browsers-outline',
  recent: 'arrow-undo-outline',
  wallet: 'wallet-outline',
  messages: 'chatbubble-outline',
  connections: 'link-outline',
  settings: 'settings-outline'
}

const shortKey = (key?: string) => (key && key.length > 14 ? `${key.slice(0, 6)}…${key.slice(-6)}` : (key ?? ''))

/** The Tabs tile draws the toolbar's own Tabs button, count and all, so the two read as one thing */
const TabCountGlyph = observer(function TabCountGlyph() {
  const { colors } = useTheme()
  const count = tabStore.tabs.length
  return (
    <View style={[styles.tabsBox, { borderColor: colors.textPrimary }]}>
      <Text style={[styles.tabsCount, { color: colors.textPrimary }]} allowFontScaling={false}>
        {count > 99 ? '∞' : count}
      </Text>
    </View>
  )
})

function Tile({
  icon,
  glyph,
  label,
  onPress,
  badge,
  badgeLabel,
  badgeColor
}: {
  icon: IconName
  /** drawn instead of the icon */
  glyph?: React.ReactNode
  label: string
  onPress: () => void
  badge?: boolean
  badgeLabel?: string
  badgeColor?: string
}) {
  const { colors } = useTheme()
  return (
    <TouchableOpacity
      style={styles.tile}
      onPress={onPress}
      activeOpacity={0.6}
      accessibilityRole="button"
      accessibilityLabel={badge && badgeLabel ? `${label}, ${badgeLabel}` : label}
    >
      <View style={[styles.tileIcon, { backgroundColor: colors.backgroundElevated }]}>
        {glyph ?? <Ionicons name={icon} size={28} color={colors.textPrimary} />}
        {badge ? (
          <View
            style={[styles.badge, { backgroundColor: badgeColor ?? colors.success, borderColor: colors.sheetBase }]}
          />
        ) : null}
      </View>
      <Text style={[styles.tileLabel, { color: colors.textPrimary }]} numberOfLines={2}>
        {label}
      </Text>
    </TouchableOpacity>
  )
}

/** A plain action row, Chrome style: label left, icon right. */
function ActionRow({
  label,
  icon,
  onPress,
  isLast
}: {
  label: string
  icon: IconName
  onPress: () => void
  isLast?: boolean
}) {
  const { colors } = useTheme()
  return (
    <ListRow
      label={label}
      showChevron={false}
      onPress={onPress}
      isLast={isLast}
      trailing={<Ionicons name={icon} size={20} color={colors.textPrimary} />}
    />
  )
}

function MenuSheetBase(props: MenuSheetProps) {
  const { t } = useTranslation()
  const { colors } = useTheme()
  const [editing, setEditing] = useState(false)
  // whatever closes the menu (backdrop, Done, the address bar taking focus), it reopens on the menu itself
  const [wasVisible, setWasVisible] = useState(props.visible)
  if (props.visible !== wasVisible) {
    setWasVisible(props.visible)
    if (!props.visible) setEditing(false)
  }
  const profiles = useProfiles()
  const connection = useWalletConnection()
  const tab = tabStore.activeTab
  // the native home page stands in for the default homepage: no page actions for it
  const onPage = !!tab && tab.url.startsWith('http') && !isDefaultHomepage(tab.url)
  const host = onPage ? hostOf(tab!.url) : ''
  const bookmarked = onPage && !!bookmarkStore.bookmarks.find(b => b.url === tab!.url)
  const pinned = onPage && bookmarkStore.isPinned(tab!.url)
  const insecure = onPage && tab!.url.startsWith('http:')

  const profile = profiles.profiles.find(p => p.index === profiles.active)
  const identityName = profileLabel(profile ?? { index: profiles.active }, t)
  const live = connection.status === 'connected'
  // the wallet screen's last figures, for this profile only
  const summaryRaw = useWalletSummary()
  const summary = summaryRaw && summaryRaw.profile === profiles.active ? summaryRaw : null
  const pending = props.showConnections ? (summary?.pendingCount ?? 0) : 0
  const unread = useMessages().snapshot.unread
  // What protects this page, under its header: Brave's Shields / DuckDuckGo's dashboard, in a line
  const protection = [
    t('page_secure'),
    canBlockContent && contentBlockingStore.isBlockedOn(host)
      ? t('page_trackers_blocked')
      : browserPrefsStore.prefs.dangerousSiteWarnings
        ? t('page_warnings_on')
        : null
  ]
    .filter(Boolean)
    .join(' · ')

  /** Recently closed: the last few, newest first; picking one reopens it with its history */
  const showRecent = () =>
    showActionMenu({
      title: t('recently_closed'),
      actions: tabStore.recentlyClosed.slice(0, 8).map((c, i) => ({
        key: `${c.url}-${c.closedAt}`,
        label: c.title || hostOf(c.url),
        icon: 'arrow-undo-outline' as const,
        onPress: () => tabStore.reopenClosedTab(i)
      }))
    })

  // close first, then act, so a sheet or screen the action opens starts cleanly
  const run = (fn: () => void) => () => {
    props.onClose()
    setTimeout(fn, 200)
  }

  const close = () => {
    setEditing(false)
    props.onClose()
  }

  const destinationAction: Record<MenuDestination, () => void> = {
    bookmarks: props.onBookmarks,
    history: props.onHistory,
    downloads: props.onDownloads,
    tabs: props.onTabs,
    recent: showRecent,
    wallet: props.onWallet,
    messages: props.onMessages,
    connections: props.onConnections,
    settings: props.onSettings
  }
  const destinationLabel: Record<MenuDestination, string> = {
    bookmarks: t('bookmarks'),
    history: t('history'),
    downloads: t('downloads'),
    tabs: t('tabs'),
    recent: t('recently_closed'),
    wallet: t('wallet'),
    messages: t('nav_messages'),
    connections: t('connections'),
    settings: t('settings')
  }
  const available = (d: MenuDestination) =>
    d === 'connections' || d === 'messages'
      ? props.showConnections
      : d === 'recent'
        ? tabStore.recentlyClosed.length > 0
        : true
  const destinations = menuPrefsStore.order.filter(d => available(d) && !menuPrefsStore.isHidden(d))

  /* ------------------------------ edit view ------------------------------ */
  const editable = menuPrefsStore.order.filter(available)
  const editView = (
    <>
      <View style={styles.editHead}>
        <Text style={[styles.editHint, { color: colors.textSecondary }]}>{t('menu_edit_hint')}</Text>
      </View>
      <GroupedSection>
        {editable.map((d, i) => (
          <ListRow
            key={d}
            label={destinationLabel[d]}
            // ListRow draws Ionicons / MaterialCommunityIcons: the nearest plug for Connections
            icon={d === 'connections' ? 'power-plug-outline' : DEST_ICONS[d]}
            iconFamily={d === 'connections' ? 'material-community' : 'ionicons'}
            showChevron={false}
            isLast={i === editable.length - 1}
            trailing={
              <View style={styles.editControls}>
                <TouchableOpacity
                  onPress={() => menuPrefsStore.move(d, -1)}
                  disabled={i === 0}
                  style={[styles.moveButton, { opacity: i === 0 ? 0.3 : 1 }]}
                  accessibilityRole="button"
                  accessibilityLabel={`${t('a11y_move_up')}: ${destinationLabel[d]}`}
                >
                  <Ionicons name="chevron-up" size={18} color={colors.textPrimary} />
                </TouchableOpacity>
                <TouchableOpacity
                  onPress={() => menuPrefsStore.move(d, 1)}
                  disabled={i === editable.length - 1}
                  style={[styles.moveButton, { opacity: i === editable.length - 1 ? 0.3 : 1 }]}
                  accessibilityRole="button"
                  accessibilityLabel={`${t('a11y_move_down')}: ${destinationLabel[d]}`}
                >
                  <Ionicons name="chevron-down" size={18} color={colors.textPrimary} />
                </TouchableOpacity>
                <ThemedSwitch
                  value={!menuPrefsStore.isHidden(d)}
                  onValueChange={show => menuPrefsStore.setHidden(d, !show)}
                  accessibilityLabel={`${t('menu_show')}: ${destinationLabel[d]}`}
                />
              </View>
            }
          />
        ))}
      </GroupedSection>
      <GroupedSection>
        <ListRow
          label={t('menu_reset')}
          icon="refresh-outline"
          showChevron={false}
          onPress={() => menuPrefsStore.reset()}
          isLast
        />
      </GroupedSection>
      <Button label={t('done')} onPress={() => setEditing(false)} style={styles.editDone} />
    </>
  )

  /* ------------------------------ the menu ------------------------------ */
  return (
    <DetentSheet
      visible={props.visible}
      onClose={close}
      title={editing ? t('menu_edit_title') : t('menu_title')}
      expandRequest={editing}
    >
      {editing ? (
        editView
      ) : (
        <>
          {/* -------- Where to go: one row, scrolling sideways -------- */}
          <View>
            <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.tiles}>
              {destinations.map(d => (
                <Tile
                  key={d}
                  icon={DEST_ICONS[d]}
                  glyph={
                    d === 'tabs' ? (
                      <TabCountGlyph />
                    ) : d === 'connections' ? (
                      <PlugIcon size={28} strokeWidth={2} color={colors.textPrimary} />
                    ) : undefined
                  }
                  label={destinationLabel[d]}
                  onPress={run(destinationAction[d])}
                  badge={(d === 'connections' && live) || (d === 'wallet' && pending > 0) || (d === 'messages' && unread > 0)}
                  badgeLabel={
                    d === 'wallet'
                      ? t('menu_badge_pending', { count: pending })
                      : d === 'messages'
                        ? t('msg_badge_unread', { count: unread })
                        : t('menu_badge_connected')
                  }
                  badgeColor={d === 'wallet' ? colors.warning : d === 'messages' ? colors.accent : undefined}
                />
              ))}
              <Tile icon="create-outline" label={t('menu_edit')} onPress={() => setEditing(true)} />
            </ScrollView>
            {/* fade at the right edge: there is more to scroll to */}
            <View style={styles.fade} pointerEvents="none">
              <Svg width={28} height="100%">
                <Defs>
                  <LinearGradient id="menu-fade" x1="0" y1="0" x2="1" y2="0">
                    <Stop offset="0" stopColor={colors.sheetBase} stopOpacity={0} />
                    <Stop offset="1" stopColor={colors.sheetBase} stopOpacity={1} />
                  </LinearGradient>
                </Defs>
                <Rect width={28} height="100%" fill="url(#menu-fade)" />
              </Svg>
            </View>
          </View>

          <View style={[styles.divider, { backgroundColor: colors.separator }]} />

          {/* -------- Who you are -------- */}
          <TouchableOpacity
            onPress={run(props.onWallet)}
            activeOpacity={0.7}
            style={[styles.identity, { backgroundColor: colors.backgroundElevated }]}
            accessibilityRole="button"
            accessibilityLabel={
              props.showConnections
                ? `${identityName}, ${t('wallet')}`
                : `${t('home_wallet_title')}. ${t('home_wallet_body')}`
            }
          >
            {props.showConnections ? <UserAvatar size={52} /> : <WalletBadge size={52} />}
            <View style={{ flex: 1 }}>
              <Text style={[styles.identityName, { color: colors.textPrimary }]} numberOfLines={1}>
                {props.showConnections ? identityName : t('home_wallet_title')}
              </Text>
              <Text style={[styles.identitySub, { color: colors.textSecondary }]} numberOfLines={1}>
                {props.showConnections
                  ? (summary?.balanceText ?? (profile?.identityKey ? shortKey(profile.identityKey) : t('wallet')))
                  : t('home_wallet_body')}
              </Text>
            </View>
            <Ionicons name="chevron-forward" size={18} color={colors.textTertiary} />
          </TouchableOpacity>

          {/* -------- The everyday actions: visible at half height -------- */}
          <GroupedSection>
            {onPage ? <ActionRow label={t('a11y_reload')} icon="refresh" onPress={run(props.onReload)} /> : null}
            <ActionRow label={t('new_tab')} icon="add-circle-outline" onPress={run(props.onNewTab)} />
            <ActionRow label={t('new_private_tab')} icon="eye-off-outline" onPress={run(props.onNewPrivateTab)} />
            {/* any code: a website opens in a tab, a payment goes to Pay */}
            <ActionRow label={t('scan_qr')} icon="scan-outline" onPress={run(props.onScan)} isLast />
          </GroupedSection>

          {/* -------- This page -------- */}
          {onPage ? (
            <>
              {/* The page, and what protects it: a tap opens its Site settings */}
              <TouchableOpacity
                style={styles.pageHeader}
                onPress={run(props.onSiteSettings)}
                activeOpacity={0.6}
                accessibilityRole="button"
                accessibilityLabel={`${tab!.title || host}. ${insecure ? t('perm_not_secure_title') : protection}. ${t('site_settings')}`}
              >
                <SiteIcon url={tab!.url} size={32} radius={9} />
                <View style={{ flex: 1 }}>
                  <Text
                    style={[styles.pageTitle, { color: colors.textPrimary }]}
                    numberOfLines={1}
                    accessibilityRole="header"
                  >
                    {tab!.title || host}
                  </Text>
                  <View style={styles.hostRow}>
                    <Ionicons
                      name={tab!.isPrivate ? 'eye-off-outline' : insecure ? 'warning-outline' : 'lock-closed'}
                      size={11}
                      color={insecure ? colors.warning : colors.textSecondary}
                    />
                    <Text
                      style={[styles.host, { color: insecure ? colors.warning : colors.textSecondary }]}
                      numberOfLines={1}
                    >
                      {tab!.isPrivate
                        ? `${t('private_tab')} · ${host}`
                        : insecure
                          ? `${t('perm_not_secure_title')} · ${host}`
                          : host}
                    </Text>
                  </View>
                  {!insecure && !tab!.isPrivate ? (
                    <View style={styles.hostRow}>
                      <Ionicons name="shield-checkmark-outline" size={11} color={colors.success} />
                      <Text style={[styles.host, { color: colors.textSecondary }]} numberOfLines={1}>
                        {protection}
                      </Text>
                    </View>
                  ) : null}
                </View>
                <Ionicons name="chevron-forward" size={16} color={colors.textTertiary} />
              </TouchableOpacity>
              <GroupedSection>
                <ActionRow label={t('share')} icon="share-outline" onPress={run(props.onShare)} />
                <ActionRow label={t('action_copy_link')} icon="link-outline" onPress={run(props.onCopyLink)} />
                <ActionRow
                  label={bookmarked ? t('unbookmark') : t('bookmark')}
                  icon={bookmarked ? 'star' : 'star-outline'}
                  onPress={run(props.onToggleBookmark)}
                />
                <ActionRow
                  label={pinned ? t('action_unpin') : t('action_pin')}
                  icon={pinned ? 'pin' : 'pin-outline'}
                  onPress={run(props.onTogglePin)}
                />
                {props.onAddToHome ? (
                  <ActionRow label={t('add_to_home_screen')} icon="add-circle-outline" onPress={run(props.onAddToHome)} />
                ) : null}
                <ActionRow label={t('find_in_page')} icon="search-outline" onPress={run(props.onFindInPage)} />
                <ActionRow label={t('reader_view')} icon="reader-outline" onPress={run(props.onReader)} />
                <ActionRow
                  label={isTranslated(tab!.url) ? t('translate_show_original') : t('translate_page')}
                  icon="language-outline"
                  onPress={run(props.onTranslate)}
                  isLast={!props.onPrint}
                />
                {props.onPrint ? (
                  <ActionRow label={t('print_page')} icon="print-outline" onPress={run(props.onPrint)} isLast />
                ) : null}
              </GroupedSection>

              <GroupedSection>
                {/* text size adjusts in place: the sheet stays open */}
                <ListRow
                  label={t('text_size')}
                  showChevron={false}
                  trailing={
                    <View style={styles.stepper}>
                      <TouchableOpacity
                        onPress={() => props.onTextSizeStep(-1)}
                        style={[styles.stepButton, { backgroundColor: colors.fill }]}
                        accessibilityRole="button"
                        accessibilityLabel={t('text_smaller')}
                      >
                        <Text style={[styles.stepSmall, { color: colors.textPrimary }]}>A</Text>
                      </TouchableOpacity>
                      <Text
                        style={[styles.stepValue, { color: colors.textPrimary }]}
                        accessibilityLabel={`${t('text_size')}, ${props.textSize}%`}
                        accessibilityLiveRegion="polite"
                      >
                        {props.textSize}%
                      </Text>
                      <TouchableOpacity
                        onPress={() => props.onTextSizeStep(1)}
                        style={[styles.stepButton, { backgroundColor: colors.fill }]}
                        accessibilityRole="button"
                        accessibilityLabel={t('text_larger')}
                      >
                        <Text style={[styles.stepLarge, { color: colors.textPrimary }]}>A</Text>
                      </TouchableOpacity>
                    </View>
                  }
                />
                <ListRow
                  label={t('a11y_desktop_site')}
                  showChevron={false}
                  trailing={
                    <ThemedSwitch
                      value={!!tab!.isDesktopMode}
                      onValueChange={props.onToggleDesktopMode}
                      accessibilityLabel={t('a11y_desktop_site')}
                    />
                  }
                />
                {/* Android's own page darkening; it shows while the app is dark */}
                {Platform.OS === 'android' ? (
                  <ListRow
                    label={t('dark_pages')}
                    showChevron={false}
                    trailing={
                      <ThemedSwitch
                        value={browserPrefsStore.prefs.darkPages}
                        onValueChange={v => browserPrefsStore.set('darkPages', v)}
                        accessibilityLabel={t('dark_pages')}
                      />
                    }
                  />
                ) : null}
                <ActionRow
                  label={t('site_settings')}
                  icon="options-outline"
                  onPress={run(props.onSiteSettings)}
                  isLast
                />
              </GroupedSection>

              <GroupedSection>
                <ActionRow
                  label={t('report_page_problem')}
                  icon="flag-outline"
                  onPress={run(props.onReportProblem)}
                  isLast
                />
              </GroupedSection>
            </>
          ) : null}

          {/* Until this is the default browser: links from other apps (and their payments) open here */}
          {props.onSetDefaultBrowser ? (
            <GroupedSection>
              <ListRow
                label={t('default_browser_title')}
                subtitle={t('default_browser_subtitle')}
                icon="globe-outline"
                onPress={run(props.onSetDefaultBrowser)}
                isLast
              />
            </GroupedSection>
          ) : null}
        </>
      )}
    </DetentSheet>
  )
}

export const MenuSheet = observer(MenuSheetBase)

const styles = StyleSheet.create({
  tiles: { paddingHorizontal: spacing.md, paddingTop: spacing.xs, paddingBottom: spacing.md, gap: spacing.xs },
  tile: { width: 84, alignItems: 'center' },
  // a plain square of card colour on the grey sheet: the glyph is the only ink
  tileIcon: {
    width: 68,
    height: 68,
    borderRadius: 20,
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: spacing.xs
  },
  tileLabel: { ...typography.footnote, textAlign: 'center' },
  // the toolbar's Tabs button (BrowserToolbar), sized up for the tile
  tabsBox: {
    minWidth: 27,
    height: 27,
    borderWidth: 2,
    borderRadius: 7,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: 4
  },
  tabsCount: { fontSize: 14, fontWeight: '700' },
  badge: { position: 'absolute', top: 6, right: 6, width: 12, height: 12, borderRadius: 6, borderWidth: 2 },
  fade: { position: 'absolute', right: 0, top: 0, bottom: 0, width: 28 },
  divider: { height: StyleSheet.hairlineWidth, marginBottom: spacing.lg },
  identity: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.md,
    marginHorizontal: spacing.lg,
    marginBottom: spacing.xxl,
    paddingVertical: spacing.md,
    paddingHorizontal: spacing.xl,
    borderRadius: radii.xl
  },
  identityName: { ...typography.title3, fontWeight: '700' },
  identitySub: { ...typography.subhead, marginTop: 2 },
  pageHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.md,
    paddingHorizontal: spacing.xl,
    paddingTop: spacing.lg,
    paddingBottom: spacing.sm
  },
  pageTitle: { ...typography.subhead, fontWeight: '600' },
  hostRow: { flexDirection: 'row', alignItems: 'center', gap: 4, marginTop: 1 },
  host: { ...typography.caption1, flexShrink: 1 },
  stepper: { flexDirection: 'row', alignItems: 'center', gap: spacing.sm },
  stepButton: {
    width: 36,
    height: 32,
    borderRadius: radii.sm,
    alignItems: 'center',
    justifyContent: 'center'
  },
  stepSmall: { fontSize: 13, fontWeight: '600' },
  stepLarge: { fontSize: 19, fontWeight: '600' },
  stepValue: {
    ...typography.footnote,
    fontWeight: '600',
    minWidth: 42,
    textAlign: 'center',
    fontVariant: ['tabular-nums']
  },
  editHead: { paddingHorizontal: spacing.xl, paddingBottom: spacing.md },
  editHint: { ...typography.subhead },
  editControls: { flexDirection: 'row', alignItems: 'center', gap: 2 },
  moveButton: { width: 34, height: 34, alignItems: 'center', justifyContent: 'center' },
  editDone: { marginHorizontal: spacing.lg, marginTop: spacing.md }
})
