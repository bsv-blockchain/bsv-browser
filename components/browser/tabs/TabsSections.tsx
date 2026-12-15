/**
 * The tabs screen's smaller parts: the pinned sites row, the "Group tabs by site" chip, the
 * Inactive tabs section, Recently closed and a group's header (name, colour, options).
 */
import React, { useState } from 'react'
import { Pressable, ScrollView, StyleSheet, Text, TextInput, TouchableOpacity, View } from 'react-native'
import { Ionicons } from '@expo/vector-icons'
import { observer } from 'mobx-react-lite'
import { useTranslation } from 'react-i18next'
import { useTheme } from '@bsv/expo-wallet-toolbox/core/theme/ThemeContext'
import { radii, spacing, typography } from '@bsv/expo-wallet-toolbox/core/theme/tokens'
import {
  PROFILE_COLOR_IDS,
  PROFILE_COLORS,
  type ProfileColorId
} from '@bsv/expo-wallet-toolbox/core/profiles/profileColors'
import Sheet from '@bsv/expo-wallet-toolbox/ui/components/ui/Sheet'
import { IconButton } from '@bsv/expo-wallet-toolbox/ui/components/ui/IconButton'
import { haptics } from '@bsv/expo-wallet-toolbox/core/hooks/useHaptics'
import bookmarkStore from '@/stores/BookmarkStore'
import tabStore from '@/stores/TabStore'
import type { Bookmark, Tab } from '@/shared/types/browser'
import type { TabGroup, TabWalletStatus } from '@/utils/tabs/tabModel'
import { siteHost } from '@/utils/tabs/tabModel'
import { SiteIcon } from '@/components/browser/SiteIcon'
import { EmptyState } from '@/components/art/EmptyState'
import { HistoryArt } from '@/components/art/HistoryArt'
import { TabListRow, tabTitle } from './TabCards'

// ── Pinned sites ────────────────────────────────────────────────────────────────────────────

/** Pinned sites (the start page's favourites) as a row of icons: tap to go to its tab, or open it. */
export const PinnedRow = observer(function PinnedRow({ onOpen }: { onOpen: (pin: Bookmark) => void }) {
  const { colors } = useTheme()
  const { t } = useTranslation()
  const pins = bookmarkStore.pinned
  if (pins.length === 0) return null
  return (
    <View accessibilityRole="list" accessibilityLabel={t('tabsv2_pinned')}>
      <ScrollView
        horizontal
        showsHorizontalScrollIndicator={false}
        contentContainerStyle={styles.pinned}
        keyboardShouldPersistTaps="handled"
      >
        {pins.map(pin => (
          <TouchableOpacity
            key={pin.url}
            style={styles.pin}
            onPress={() => onOpen(pin)}
            accessibilityRole="button"
            accessibilityLabel={pin.title || siteHost(pin.url) || pin.url}
          >
            <SiteIcon url={pin.url} size={36} />
            <Text numberOfLines={1} style={[styles.pinLabel, { color: colors.textSecondary }]}>
              {pin.title || siteHost(pin.url)}
            </Text>
          </TouchableOpacity>
        ))}
      </ScrollView>
    </View>
  )
})

// ── Group by site chip ──────────────────────────────────────────────────────────────────────

export function TidyChip({
  host,
  count,
  onGroup,
  onDismiss
}: {
  host: string
  count: number
  onGroup: () => void
  onDismiss: () => void
}) {
  const { colors } = useTheme()
  const { t } = useTranslation()
  return (
    <View style={[styles.chip, { backgroundColor: colors.fillTertiary }]}>
      <TouchableOpacity
        style={styles.chipMain}
        onPress={onGroup}
        accessibilityRole="button"
        accessibilityLabel={t('tabsv2_tidy_chip', { count, site: host })}
      >
        <Ionicons name="albums-outline" size={16} color={colors.textPrimary} />
        <Text numberOfLines={1} style={[styles.chipText, { color: colors.textPrimary }]}>
          {t('tabsv2_tidy_chip', { count, site: host })}
        </Text>
      </TouchableOpacity>
      <TouchableOpacity
        style={styles.chipClose}
        onPress={onDismiss}
        accessibilityRole="button"
        accessibilityLabel={t('dismiss')}
      >
        <Ionicons name="close" size={16} color={colors.textSecondary} />
      </TouchableOpacity>
    </View>
  )
}

// ── Inactive tabs ───────────────────────────────────────────────────────────────────────────

export const InactiveSection = observer(function InactiveSection({
  tabs,
  days,
  statusOf,
  onOpen,
  onClose,
  onCloseAll
}: {
  tabs: Tab[]
  days: number
  statusOf: (url: string) => TabWalletStatus
  onOpen: (tab: Tab) => void
  onClose: (tab: Tab) => void
  onCloseAll: () => void
}) {
  const { colors } = useTheme()
  const { t } = useTranslation()
  const [open, setOpen] = useState(false)
  if (tabs.length === 0) return null
  return (
    <View style={[styles.inactive, { backgroundColor: colors.fillTertiary }]}>
      <Pressable
        style={styles.inactiveHead}
        onPress={() => {
          haptics.tap()
          setOpen(o => !o)
        }}
        accessibilityRole="button"
        accessibilityState={{ expanded: open }}
        accessibilityLabel={`${t('tabsv2_inactive_title', { count: tabs.length })}, ${t('tabsv2_inactive_body', { count: days })}`}
      >
        <Ionicons name="archive-outline" size={20} color={colors.textPrimary} />
        <View style={{ flex: 1 }}>
          <Text style={[styles.inactiveTitle, { color: colors.textPrimary }]}>
            {t('tabsv2_inactive_title', { count: tabs.length })}
          </Text>
          <Text style={[styles.inactiveBody, { color: colors.textSecondary }]}>
            {t('tabsv2_inactive_body', { count: days })}
          </Text>
        </View>
        <Ionicons name={open ? 'chevron-up' : 'chevron-down'} size={18} color={colors.textSecondary} />
      </Pressable>
      {open ? (
        <View style={styles.inactiveList}>
          {tabs.map(tab => (
            <TabListRow
              key={tab.id}
              tab={tab}
              active={false}
              wallet={statusOf(tab.url)}
              selecting={false}
              selected={false}
              onPress={() => onOpen(tab)}
              onClose={() => onClose(tab)}
              accessibilityLabel={tabTitle(tab, t)}
              accessibilityActions={[{ name: 'close', label: t('a11y_close_tab') }]}
              onAccessibilityAction={e => {
                if (e.nativeEvent.actionName === 'close') onClose(tab)
              }}
            />
          ))}
          <TouchableOpacity
            style={styles.inactiveCloseAll}
            onPress={onCloseAll}
            accessibilityRole="button"
            accessibilityLabel={t('tabsv2_close_all_inactive')}
          >
            <Text style={[styles.inactiveCloseAllText, { color: colors.error }]}>{t('tabsv2_close_all_inactive')}</Text>
          </TouchableOpacity>
        </View>
      ) : null}
    </View>
  )
})

// ── Recently closed ─────────────────────────────────────────────────────────────────────────

export const RecentlyClosedSheet = observer(function RecentlyClosedSheet({
  visible,
  onClose,
  onReopened
}: {
  visible: boolean
  onClose: () => void
  onReopened: () => void
}) {
  const { colors } = useTheme()
  const { t } = useTranslation()
  const closed = tabStore.recentlyClosed
  return (
    <Sheet visible={visible} onClose={onClose} title={t('recently_closed')} fitContent>
      <View style={styles.recent}>
        {closed.length === 0 ? (
          <EmptyState compact art={<HistoryArt />} title={t('recently_closed')} body={t('tabsv2_recent_empty')} />
        ) : (
          <>
            {closed.map((entry, i) => (
              <Pressable
                key={`${entry.url}:${entry.closedAt}`}
                style={({ pressed }) => [styles.recentRow, pressed && { backgroundColor: colors.fillTertiary }]}
                onPress={() => {
                  haptics.tap()
                  tabStore.reopenClosedTab(i)
                  onClose()
                  onReopened()
                }}
                accessibilityRole="button"
                accessibilityLabel={`${t('tabsv2_reopen')}, ${entry.title || entry.url}`}
              >
                <SiteIcon url={entry.url} size={32} />
                <View style={{ flex: 1, minWidth: 0 }}>
                  <Text numberOfLines={1} style={[styles.recentTitle, { color: colors.textPrimary }]}>
                    {entry.title || entry.url}
                  </Text>
                  <Text numberOfLines={1} style={[styles.recentHost, { color: colors.textSecondary }]}>
                    {siteHost(entry.url) || entry.url}
                  </Text>
                </View>
                <Ionicons name="arrow-undo-outline" size={18} color={colors.textSecondary} />
              </Pressable>
            ))}
            <TouchableOpacity
              style={styles.recentClear}
              onPress={() => tabStore.forgetClosedTabs()}
              accessibilityRole="button"
              accessibilityLabel={t('tabsv2_recent_clear')}
            >
              <Text style={[styles.recentClearText, { color: colors.accent }]}>{t('tabsv2_recent_clear')}</Text>
            </TouchableOpacity>
          </>
        )}
      </View>
    </Sheet>
  )
})

// ── A group's header ────────────────────────────────────────────────────────────────────────

export const GroupHeader = observer(function GroupHeader({
  group,
  count,
  fallbackName,
  onBack,
  onOptions
}: {
  group: TabGroup
  count: string
  fallbackName: string
  onBack: () => void
  onOptions: () => void
}) {
  const { colors } = useTheme()
  const { t } = useTranslation()
  const [name, setName] = useState(group.name)
  const commit = () => {
    if (name.trim() !== group.name) tabStore.renameGroup(group.id, name)
  }
  return (
    <View style={styles.groupHeader}>
      <View style={styles.groupTop}>
        <IconButton
          name="chevron-back"
          onPress={() => {
            commit()
            onBack()
          }}
          size={24}
          color={colors.textPrimary}
          accessibilityLabel={t('tabsv2_back_to_tabs')}
        />
        <View style={[styles.groupNameField, { backgroundColor: colors.fillTertiary }]}>
          <View style={[styles.groupDot, { backgroundColor: PROFILE_COLORS[group.color] }]} />
          <TextInput
            value={name}
            onChangeText={setName}
            onBlur={commit}
            onSubmitEditing={commit}
            placeholder={fallbackName || t('tabsv2_group_name')}
            placeholderTextColor={colors.textSecondary}
            style={[styles.groupNameInput, { color: colors.textPrimary }]}
            returnKeyType="done"
            maxLength={60}
            accessibilityLabel={t('tabsv2_group_name')}
          />
          <Text style={[styles.groupCountText, { color: colors.textSecondary }]}>{count}</Text>
        </View>
        <IconButton
          name="ellipsis-horizontal-circle-outline"
          onPress={() => {
            commit()
            onOptions()
          }}
          size={24}
          color={colors.textPrimary}
          accessibilityLabel={t('tabsv2_group_options')}
        />
      </View>
      <View style={styles.swatches} accessibilityRole="radiogroup" accessibilityLabel={t('tabsv2_group_color')}>
        {PROFILE_COLOR_IDS.map((id: ProfileColorId) => {
          const on = id === group.color
          return (
            <TouchableOpacity
              key={id}
              style={styles.swatchHit}
              onPress={() => {
                haptics.tap()
                tabStore.setGroupColor(group.id, id)
              }}
              accessibilityRole="radio"
              accessibilityState={{ checked: on }}
              accessibilityLabel={t(`profx_color_${id}`)}
            >
              <View
                style={[
                  styles.swatch,
                  { backgroundColor: PROFILE_COLORS[id] },
                  on && { borderWidth: 2.5, borderColor: colors.textPrimary }
                ]}
              />
            </TouchableOpacity>
          )
        })}
      </View>
    </View>
  )
})

const styles = StyleSheet.create({
  pinned: { paddingHorizontal: spacing.md, gap: spacing.xs, paddingBottom: spacing.sm },
  pin: { width: 64, minHeight: 64, alignItems: 'center', gap: 4, paddingTop: 2 },
  pinLabel: { ...typography.caption2, maxWidth: 60, textAlign: 'center' },
  chip: {
    flexDirection: 'row',
    alignItems: 'center',
    marginHorizontal: spacing.md,
    marginBottom: spacing.sm,
    borderRadius: radii.pill,
    minHeight: 44
  },
  chipMain: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.sm,
    paddingLeft: spacing.lg,
    minHeight: 44
  },
  chipText: { ...typography.subhead, flexShrink: 1 },
  chipClose: { width: 44, height: 44, alignItems: 'center', justifyContent: 'center' },
  inactive: { marginHorizontal: spacing.md, marginBottom: spacing.sm, borderRadius: radii.lg, overflow: 'hidden' },
  inactiveHead: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.md,
    paddingHorizontal: spacing.lg,
    minHeight: 56
  },
  inactiveTitle: { ...typography.subhead, fontWeight: '600' },
  inactiveBody: { ...typography.footnote },
  inactiveList: { paddingHorizontal: spacing.sm, paddingBottom: spacing.xs },
  inactiveCloseAll: { minHeight: 44, alignItems: 'center', justifyContent: 'center' },
  inactiveCloseAllText: { ...typography.subhead, fontWeight: '600' },
  recent: { paddingHorizontal: spacing.lg, paddingBottom: spacing.xl },
  recentRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.md,
    minHeight: 56,
    paddingHorizontal: spacing.sm,
    borderRadius: radii.md
  },
  recentTitle: { ...typography.subhead, fontWeight: '600' },
  recentHost: { ...typography.footnote },
  recentClear: { minHeight: 44, alignItems: 'center', justifyContent: 'center', marginTop: spacing.sm },
  recentClearText: { ...typography.subhead, fontWeight: '600' },
  groupHeader: { gap: spacing.sm },
  groupTop: { flexDirection: 'row', alignItems: 'center', gap: spacing.xs },
  groupNameField: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.sm,
    paddingHorizontal: spacing.md,
    minHeight: 44,
    borderRadius: radii.md
  },
  groupDot: { width: 12, height: 12, borderRadius: 6 },
  groupNameInput: { flex: 1, ...typography.headline, paddingVertical: 8 },
  groupCountText: { ...typography.footnote },
  swatches: { flexDirection: 'row', justifyContent: 'space-between', paddingHorizontal: spacing.xs },
  swatchHit: { width: 44, height: 44, alignItems: 'center', justifyContent: 'center' },
  swatch: { width: 26, height: 26, borderRadius: 13 }
})
