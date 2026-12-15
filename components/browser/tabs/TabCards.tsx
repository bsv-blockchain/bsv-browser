/**
 * What the tabs screen draws for a tab or a group, as a grid card (thumbnail) or a list row
 * (favicon, title, host). Pure drawing: the screen wires presses, menus and dragging around them
 * (DraggableCell).
 */
import React from 'react'
import { Pressable, StyleSheet, Text, TouchableOpacity, View, type AccessibilityActionEvent } from 'react-native'
import { Ionicons } from '@expo/vector-icons'
import { Image } from 'expo-image'
import { observer } from 'mobx-react-lite'
import { useTranslation } from 'react-i18next'
import { useTheme } from '@bsv/expo-wallet-toolbox/core/theme/ThemeContext'
import { radii, spacing, typography } from '@bsv/expo-wallet-toolbox/core/theme/tokens'
import { PROFILE_COLORS } from '@bsv/expo-wallet-toolbox/core/profiles/profileColors'
import type { Tab } from '@/shared/types/browser'
import type { TabGroup, TabWalletStatus } from '@/utils/tabs/tabModel'
import { siteHost } from '@/utils/tabs/tabModel'
import { HomeTabPreview } from '@/components/browser/HomeHero'
import { SiteIcon } from '@/components/browser/SiteIcon'
import { WalletBadge, walletBadgeLabel } from './WalletBadge'
import { isHomeTab } from './tabActions'

type A11yAction = { name: string; label: string }

interface CommonProps {
  selecting: boolean
  selected: boolean
  onPress: () => void
  accessibilityLabel: string
  accessibilityActions: A11yAction[]
  onAccessibilityAction: (event: AccessibilityActionEvent) => void
}

/** The title a tab shows: its page's title, or "New tab" for the home page. */
export function tabTitle(tab: Tab, t: (key: string) => string): string {
  return isHomeTab(tab) ? t('new_tab') : tab.title || tab.url || t('new_tab')
}

/** A group's name, or its first site's when it has none. */
export function groupTitle(group: TabGroup, tabs: Tab[], t: (key: string) => string): string {
  if (group.name) return group.name
  const host = tabs.map(tab => siteHost(tab.url)).find(Boolean)
  return host || t('tabsv2_group_fallback')
}

export function groupCountLabel(n: number, t: (key: string, o?: Record<string, unknown>) => string): string {
  return n === 1 ? t('tabsv2_group_count_one') : t('tabsv2_group_count', { count: n })
}

function Check({ on }: { on: boolean }) {
  const { colors } = useTheme()
  return (
    <View
      style={[
        styles.check,
        on
          ? { backgroundColor: colors.textPrimary, borderColor: colors.textPrimary }
          : { backgroundColor: colors.chromeBackground, borderColor: colors.textSecondary }
      ]}
    >
      {on ? <Ionicons name="checkmark" size={15} color={colors.background} /> : null}
    </View>
  )
}

function Thumb({ tab, iconSize = 28 }: { tab: Tab; iconSize?: number }) {
  const { colors } = useTheme()
  if (isHomeTab(tab)) return <HomeTabPreview isPrivate={tab.isPrivate} />
  if (tab.thumbnailUri) {
    return (
      <Image
        source={{ uri: tab.thumbnailUri }}
        // The thumbnail file path is constant per tab ("<id>.jpg"), so a
        // recaptured snapshot overwrites it under the same URI. expo-image
        // caches by URI and would keep showing the first bitmap — disable
        // caching and key the view on the version so each capture reloads.
        cachePolicy="none"
        recyclingKey={`${tab.id}:${tab.thumbnailVersion ?? 0}`}
        style={{ flex: 1 }}
        contentFit="cover"
        transition={200}
      />
    )
  }
  return (
    <View style={styles.emptyTab}>
      <Ionicons name="globe-outline" size={iconSize} color={colors.textSecondary} />
    </View>
  )
}

/** The tab's page, small, for the top of its menu (as Safari lifts a tab with its preview). */
export function TabMenuPreview({ tab }: { tab: Tab }) {
  const { colors } = useTheme()
  return (
    <View style={[styles.menuPreview, { backgroundColor: colors.backgroundSecondary, borderColor: colors.separator }]}>
      <Thumb tab={tab} iconSize={20} />
    </View>
  )
}

// ── Grid ────────────────────────────────────────────────────────────────────────────────────

export const TabGridCard = observer(function TabGridCard({
  tab,
  active,
  width,
  height,
  wallet,
  onClose,
  selecting,
  selected,
  onPress,
  accessibilityLabel,
  accessibilityActions,
  onAccessibilityAction
}: CommonProps & {
  tab: Tab
  active: boolean
  width: number
  height: number
  wallet: TabWalletStatus
  onClose: () => void
}) {
  const { colors } = useTheme()
  const { t } = useTranslation()
  const ringed = selecting ? selected : active
  return (
    <Pressable
      style={[
        styles.card,
        {
          width,
          height,
          // only the current tab (or, when selecting, the chosen ones) gets a ring, in the text colour
          borderColor: ringed ? colors.textPrimary : 'transparent',
          backgroundColor: colors.backgroundSecondary
        }
      ]}
      onPress={onPress}
      accessibilityRole={selecting ? 'checkbox' : 'button'}
      accessibilityLabel={[accessibilityLabel, tab.pinned ? t('tabsv2_pinned_tab') : '', walletBadgeLabel(wallet, t)]
        .filter(Boolean)
        .join(', ')}
      accessibilityState={selecting ? { checked: selected } : { selected: active }}
      accessibilityActions={accessibilityActions}
      onAccessibilityAction={onAccessibilityAction}
    >
      {selecting ? (
        <View style={styles.cornerRight} pointerEvents="none">
          <Check on={selected} />
        </View>
      ) : (
        <TouchableOpacity
          style={[styles.closeButton, { backgroundColor: colors.fill }]}
          onPress={e => {
            e.stopPropagation()
            onClose()
          }}
          hitSlop={{ top: 11, bottom: 11, left: 11, right: 11 }}
          accessibilityRole="button"
          accessibilityLabel={t('a11y_close_tab')}
        >
          <Ionicons name="close" size={14} color={colors.textPrimary} />
        </TouchableOpacity>
      )}
      {wallet !== 'none' ? (
        <View style={styles.cornerLeft} importantForAccessibility="no-hide-descendants" accessibilityElementsHidden>
          <WalletBadge status={wallet} boxed />
        </View>
      ) : null}

      <View style={{ flex: 1, overflow: 'hidden' }}>
        <Thumb tab={tab} />
        <View style={[styles.titleBar, { backgroundColor: colors.chromeBackground }]}>
          {tab.pinned ? (
            <Ionicons name="pin" size={12} color={colors.textPrimary} style={{ marginRight: 4 }} />
          ) : null}
          {tab.isPrivate ? (
            <Ionicons name="eye-off-outline" size={12} color={colors.textPrimary} style={{ marginRight: 4 }} />
          ) : null}
          <Text numberOfLines={1} style={{ flex: 1, color: colors.textPrimary, fontSize: 12 }}>
            {isHomeTab(tab) ? t('new_tab') : tab.title || t('new_tab')}
          </Text>
        </View>
      </View>
    </Pressable>
  )
})

export const GroupGridCard = observer(function GroupGridCard({
  group,
  tabs,
  width,
  height,
  activeInside,
  selecting,
  selected,
  onPress,
  accessibilityLabel,
  accessibilityActions,
  onAccessibilityAction
}: CommonProps & {
  group: TabGroup
  tabs: Tab[]
  width: number
  height: number
  activeInside: boolean
}) {
  const { colors } = useTheme()
  const { t } = useTranslation()
  const color = PROFILE_COLORS[group.color]
  const shown = tabs.slice(0, 4)
  const ringed = selecting ? selected : activeInside
  return (
    <Pressable
      style={[
        styles.card,
        {
          width,
          height,
          borderColor: ringed ? colors.textPrimary : 'transparent',
          backgroundColor: colors.backgroundSecondary
        }
      ]}
      onPress={onPress}
      accessibilityRole={selecting ? 'checkbox' : 'button'}
      accessibilityLabel={accessibilityLabel}
      accessibilityState={selecting ? { checked: selected } : { selected: activeInside }}
      accessibilityActions={accessibilityActions}
      onAccessibilityAction={onAccessibilityAction}
    >
      {selecting ? (
        <View style={styles.cornerRight} pointerEvents="none">
          <Check on={selected} />
        </View>
      ) : null}
      {/* 2×2 collage of the first four tabs */}
      <View style={[styles.collage, { backgroundColor: colors.fillTertiary }]}>
        {[0, 1, 2, 3].map(i => (
          <View key={i} style={[styles.collageCell, { backgroundColor: colors.backgroundSecondary }]}>
            {shown[i] ? (
              shown[i].thumbnailUri && !isHomeTab(shown[i]) ? (
                <Thumb tab={shown[i]} iconSize={18} />
              ) : (
                <View style={styles.emptyTab}>
                  {isHomeTab(shown[i]) ? (
                    <Ionicons name="home-outline" size={18} color={colors.textSecondary} />
                  ) : (
                    <SiteIcon url={shown[i].url} size={28} />
                  )}
                </View>
              )
            ) : null}
          </View>
        ))}
      </View>
      <View style={[styles.groupBar, { backgroundColor: colors.chromeBackground }]}>
        <View style={[styles.dot, { backgroundColor: color }]} />
        <Text numberOfLines={1} style={[styles.groupName, { color: colors.textPrimary }]}>
          {groupTitle(group, tabs, t)}
        </Text>
        <Text style={[styles.groupCount, { color: colors.textSecondary }]}>{tabs.length}</Text>
      </View>
    </Pressable>
  )
})

// ── List ────────────────────────────────────────────────────────────────────────────────────

export const LIST_ROW_HEIGHT = 60
export const LIST_ROW_GAP = 4

export const TabListRow = observer(function TabListRow({
  tab,
  active,
  wallet,
  onClose,
  selecting,
  selected,
  onPress,
  accessibilityLabel,
  accessibilityActions,
  onAccessibilityAction
}: CommonProps & { tab: Tab; active: boolean; wallet: TabWalletStatus; onClose?: () => void }) {
  const { colors } = useTheme()
  const { t } = useTranslation()
  const host = siteHost(tab.url)
  return (
    <Pressable
      style={({ pressed }) => [
        styles.row,
        {
          backgroundColor: pressed ? colors.fillSecondary : colors.fillTertiary,
          borderColor: (selecting ? selected : active) ? colors.textPrimary : 'transparent'
        }
      ]}
      onPress={onPress}
      accessibilityRole={selecting ? 'checkbox' : 'button'}
      accessibilityLabel={[accessibilityLabel, tab.pinned ? t('tabsv2_pinned_tab') : '', walletBadgeLabel(wallet, t)]
        .filter(Boolean)
        .join(', ')}
      accessibilityState={selecting ? { checked: selected } : { selected: active }}
      accessibilityActions={accessibilityActions}
      onAccessibilityAction={onAccessibilityAction}
    >
      {selecting ? <Check on={selected} /> : null}
      {isHomeTab(tab) ? (
        <View style={[styles.rowIcon, { backgroundColor: colors.surfaceSunken }]}>
          <Ionicons name={tab.isPrivate ? 'eye-off-outline' : 'home-outline'} size={16} color={colors.textSecondary} />
        </View>
      ) : (
        <SiteIcon url={tab.url} size={32} />
      )}
      <View style={styles.rowText}>
        <Text numberOfLines={1} style={[styles.rowTitle, { color: colors.textPrimary }]}>
          {tabTitle(tab, t)}
        </Text>
        {host ? (
          <View style={styles.rowSubLine}>
            {tab.pinned ? <Ionicons name="pin" size={12} color={colors.textSecondary} /> : null}
            {tab.isPrivate ? <Ionicons name="eye-off-outline" size={12} color={colors.textSecondary} /> : null}
            <Text numberOfLines={1} style={[styles.rowSub, { color: colors.textSecondary }]}>
              {host}
            </Text>
          </View>
        ) : null}
      </View>
      <View importantForAccessibility="no-hide-descendants" accessibilityElementsHidden>
        <WalletBadge status={wallet} />
      </View>
      {!selecting && onClose ? (
        <TouchableOpacity
          style={styles.rowClose}
          onPress={e => {
            e.stopPropagation()
            onClose()
          }}
          accessibilityRole="button"
          accessibilityLabel={t('a11y_close_tab')}
        >
          <Ionicons name="close" size={18} color={colors.textSecondary} />
        </TouchableOpacity>
      ) : null}
    </Pressable>
  )
})

export const GroupListRow = observer(function GroupListRow({
  group,
  tabs,
  activeInside,
  selecting,
  selected,
  onPress,
  accessibilityLabel,
  accessibilityActions,
  onAccessibilityAction
}: CommonProps & { group: TabGroup; tabs: Tab[]; activeInside: boolean }) {
  const { colors } = useTheme()
  const { t } = useTranslation()
  return (
    <Pressable
      style={({ pressed }) => [
        styles.row,
        {
          backgroundColor: pressed ? colors.fillSecondary : colors.fillTertiary,
          borderColor: (selecting ? selected : activeInside) ? colors.textPrimary : 'transparent'
        }
      ]}
      onPress={onPress}
      accessibilityRole={selecting ? 'checkbox' : 'button'}
      accessibilityLabel={accessibilityLabel}
      accessibilityState={selecting ? { checked: selected } : { selected: activeInside }}
      accessibilityActions={accessibilityActions}
      onAccessibilityAction={onAccessibilityAction}
    >
      {selecting ? <Check on={selected} /> : null}
      <View style={[styles.rowIcon, { backgroundColor: PROFILE_COLORS[group.color] }]}>
        <Ionicons name="albums-outline" size={16} color="#FFFFFF" />
      </View>
      <View style={styles.rowText}>
        <Text numberOfLines={1} style={[styles.rowTitle, { color: colors.textPrimary }]}>
          {groupTitle(group, tabs, t)}
        </Text>
        <Text numberOfLines={1} style={[styles.rowSub, { color: colors.textSecondary }]}>
          {groupCountLabel(tabs.length, t)}
        </Text>
      </View>
      {!selecting ? (
        <Ionicons name="chevron-forward" size={18} color={colors.textTertiary} style={styles.rowChevron} />
      ) : null}
    </Pressable>
  )
})

const styles = StyleSheet.create({
  menuPreview: {
    width: 60,
    height: 80,
    borderRadius: 10,
    overflow: 'hidden',
    borderWidth: StyleSheet.hairlineWidth
  },
  card: {
    borderRadius: radii.md,
    borderWidth: 2.5,
    overflow: 'hidden'
  },
  closeButton: {
    position: 'absolute',
    top: 8,
    right: 8,
    width: 22,
    height: 22,
    borderRadius: 11,
    justifyContent: 'center',
    alignItems: 'center',
    zIndex: 10
  },
  cornerRight: { position: 'absolute', top: 8, right: 8, zIndex: 10 },
  cornerLeft: { position: 'absolute', top: 8, left: 8, zIndex: 10 },
  check: {
    width: 24,
    height: 24,
    borderRadius: 12,
    borderWidth: 1.5,
    alignItems: 'center',
    justifyContent: 'center'
  },
  emptyTab: { flex: 1, justifyContent: 'center', alignItems: 'center' },
  titleBar: {
    position: 'absolute',
    bottom: 0,
    left: 0,
    right: 0,
    flexDirection: 'row',
    alignItems: 'center',
    paddingVertical: 6,
    paddingHorizontal: spacing.sm
  },
  collage: {
    flex: 1,
    flexDirection: 'row',
    flexWrap: 'wrap',
    padding: 4,
    gap: 4,
    paddingBottom: 34
  },
  collageCell: {
    width: '48%',
    height: '48%',
    flexGrow: 1,
    borderRadius: radii.sm,
    overflow: 'hidden'
  },
  groupBar: {
    position: 'absolute',
    bottom: 0,
    left: 0,
    right: 0,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    paddingVertical: 7,
    paddingHorizontal: spacing.sm
  },
  dot: { width: 10, height: 10, borderRadius: 5 },
  groupName: { flex: 1, fontSize: 12, fontWeight: '600' },
  groupCount: { fontSize: 12 },
  row: {
    height: LIST_ROW_HEIGHT,
    marginVertical: LIST_ROW_GAP,
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.md,
    paddingLeft: spacing.md,
    borderRadius: radii.md,
    borderWidth: 2
  },
  rowIcon: { width: 32, height: 32, borderRadius: 8, alignItems: 'center', justifyContent: 'center' },
  rowText: { flex: 1, minWidth: 0 },
  rowTitle: { ...typography.subhead, fontWeight: '600' },
  rowSubLine: { flexDirection: 'row', alignItems: 'center', gap: 4 },
  rowSub: { ...typography.footnote, flexShrink: 1 },
  rowClose: { width: 44, height: 44, alignItems: 'center', justifyContent: 'center', marginRight: spacing.xs },
  rowChevron: { marginRight: spacing.md }
})
