/**
 * The pieces the Collectibles tab and a collection share, after desktop's Collectibles page: the
 * search field and sort chip, the counts, the collection and item cards (2 across on a phone),
 * their loading skeletons, and the inline notices (arrived, not yet delivered, partly read).
 */
import React from 'react'
import { I18nManager, Platform, StyleSheet, Text, TextInput, TouchableOpacity, View } from 'react-native'
import { Ionicons } from '@expo/vector-icons'
import { useTranslation } from 'react-i18next'
import { useTheme } from '@bsv/expo-wallet-toolbox/core/theme/ThemeContext'
import { radii, spacing, typography } from '@bsv/expo-wallet-toolbox/core/theme/tokens'
import PressableScale from '@bsv/expo-wallet-toolbox/ui/components/ui/PressableScale'
import { SkeletonBlock } from '@bsv/expo-wallet-toolbox/ui/components/ui/Skeleton'
import { showChoiceSheet } from '@bsv/expo-wallet-toolbox/ui/components/ui/ChoiceSheet'
import type { AppChain } from '@bsv/expo-wallet-toolbox/core/networks'
import {
  displayName,
  type Collectible,
  type Collection
} from '@bsv/expo-wallet-toolbox/core/collectibles/collectiblesModel'
import { CollectibleImage } from './CollectibleImage'

export const GRID_PADDING = spacing.lg
export const GRID_GAP = spacing.md

/** Names (often Latin) aligned with the page in a right-to-left language. */
export const nameAlign = { textAlign: I18nManager.isRTL ? 'right' : 'left' } as const

export function SearchField({ value, onChange, placeholder }: { value: string; onChange: (v: string) => void; placeholder: string }) {
  const { colors } = useTheme()
  const { t } = useTranslation()
  return (
    <View style={[styles.searchRow, { backgroundColor: colors.fill }]}>
      <Ionicons name="search" size={16} color={colors.textSecondary} />
      <TextInput
        value={value}
        onChangeText={onChange}
        placeholder={placeholder}
        placeholderTextColor={colors.textTertiary}
        autoCapitalize="none"
        autoCorrect={false}
        returnKeyType="search"
        accessibilityLabel={placeholder}
        style={[styles.searchInput, { color: colors.textPrimary }]}
      />
      {value.length > 0 && (
        <TouchableOpacity
          onPress={() => onChange('')}
          style={styles.clearBtn}
          hitSlop={8}
          accessibilityRole="button"
          accessibilityLabel={t('collect_clear_search')}
        >
          <Ionicons name="close-circle" size={18} color={colors.textTertiary} />
        </TouchableOpacity>
      )}
    </View>
  )
}

/** The sort chip: the current order, opening the choices in the system's action sheet. */
export function SortChip<T extends string>({ value, options, onChange }: { value: T; options: T[]; onChange: (v: T) => void }) {
  const { colors } = useTheme()
  const { t } = useTranslation()
  const label = t(`collect_sort_${value}`)
  const open = async () => {
    const choice = await showChoiceSheet({
      title: t('collect_sort_label', { sort: label }),
      options: options.map(option => ({ key: option, label: t(`collect_sort_${option}`) })),
      cancelKey: '__cancel',
      cancelLabel: t('collect_cancel')
    })
    if (choice !== '__cancel' && options.includes(choice as T)) onChange(choice as T)
  }
  return (
    <PressableScale
      onPress={() => void open()}
      haptic="tap"
      style={[styles.chip, { backgroundColor: colors.fill }]}
      accessibilityRole="button"
      accessibilityLabel={t('collect_sort_label', { sort: label })}
    >
      <Text style={[styles.chipLabel, { color: colors.textPrimary }]} numberOfLines={1}>
        {label}
      </Text>
      <Ionicons name="chevron-down" size={14} color={colors.textSecondary} />
    </PressableScale>
  )
}

/** At a glance: how many collections, how many items. */
export function Stats({ collections, items, locale }: { collections: number; items: number; locale: string }) {
  const { colors } = useTheme()
  const { t } = useTranslation()
  const format = (n: number) => n.toLocaleString(locale)
  return (
    <View style={styles.stats}>
      {(
        [
          [t('collect_stat_collections'), collections],
          [t('collect_stat_items'), items]
        ] as const
      ).map(([label, value]) => (
        <View key={label} accessible accessibilityLabel={`${label}: ${format(value)}`}>
          <Text style={[styles.statLabel, { color: colors.textSecondary }]}>{label}</Text>
          <Text style={[styles.statValue, { color: colors.textPrimary }]}>{format(value)}</Text>
        </View>
      ))}
    </View>
  )
}

export function CollectionCard({
  row,
  chain,
  width,
  locale,
  onPress
}: {
  row: Collection
  chain: AppChain
  width: number
  locale: string
  onPress: () => void
}) {
  const { colors } = useTheme()
  const { t } = useTranslation()
  const count = row.items.length
  return (
    <PressableScale
      onPress={onPress}
      haptic="tap"
      style={[styles.card, { width, backgroundColor: colors.surfaceRaised }]}
      accessibilityRole="button"
      accessibilityLabel={t('collect_collection_card', { name: row.name, count })}
    >
      <CollectibleImage item={row.cover} chain={chain} radius={radii.md} />
      <View style={styles.cardText}>
        <Text style={[styles.cardTitle, nameAlign, { color: colors.textPrimary }]} numberOfLines={1}>
          {row.name}
        </Text>
        <Text style={[styles.cardSub, nameAlign, { color: colors.textSecondary }]} numberOfLines={1}>
          {t('collect_items_count', { count, n: count.toLocaleString(locale) })}
        </Text>
      </View>
    </PressableScale>
  )
}

export function ItemCard({
  item,
  chain,
  width,
  locale,
  onPress
}: {
  item: Collectible
  chain: AppChain
  width: number
  locale: string
  onPress: () => void
}) {
  const { colors } = useTheme()
  const name = displayName(item)
  const number = item.number !== undefined ? `#${item.number.toLocaleString(locale)}` : ''
  return (
    <PressableScale
      onPress={onPress}
      haptic="tap"
      style={[styles.card, styles.itemCard, { width, backgroundColor: colors.surfaceRaised }]}
      accessibilityRole="button"
      accessibilityLabel={number ? `${name}, ${number}` : name}
    >
      <CollectibleImage item={item} chain={chain} radius={10} />
      <View style={styles.itemText}>
        <Text style={[styles.itemTitle, nameAlign, { color: colors.textPrimary }]} numberOfLines={1}>
          {name}
        </Text>
        {number ? (
          <Text style={[styles.itemNumber, nameAlign, { color: colors.textSecondary }]} numberOfLines={1}>
            {number}
          </Text>
        ) : null}
      </View>
    </PressableScale>
  )
}

/** Cards as they'll look while the wallet is read: a square picture, a name line, a count or number line. */
export function GridSkeleton({ items, width }: { items: boolean; width: number }) {
  const { colors } = useTheme()
  const { t } = useTranslation()
  const widths = ['72%', '58%', '80%', '64%', '50%', '76%'] as const
  return (
    <View style={styles.skeletonGrid} accessible accessibilityLabel={t('collect_loading')} accessibilityRole="progressbar">
      {Array.from({ length: items ? 8 : 6 }, (_, index) => (
        <View
          key={index}
          style={[styles.card, items && styles.itemCard, { width, backgroundColor: colors.surfaceRaised }]}
          importantForAccessibility="no-hide-descendants"
        >
          <SkeletonBlock width="100%" height={width - (items ? 16 : 20)} radius={items ? 10 : radii.md} />
          <View style={[styles.cardText, { gap: spacing.sm, paddingTop: spacing.md }]}>
            <SkeletonBlock width={widths[index % widths.length]} height={items ? 12 : 14} />
            <SkeletonBlock width={items ? 36 : 64} height={10} />
          </View>
        </View>
      ))}
    </View>
  )
}

/** An inline notice above the grid, with an optional action (Try again) or a close button. */
export function Notice({
  text,
  tone = 'info',
  action,
  onClose
}: {
  text: string
  tone?: 'info' | 'success' | 'warning'
  action?: { label: string; onPress: () => void; disabled?: boolean }
  onClose?: () => void
}) {
  const { colors } = useTheme()
  const { t } = useTranslation()
  const icon = tone === 'success' ? 'checkmark-circle' : tone === 'warning' ? 'time-outline' : 'information-circle-outline'
  const tint = tone === 'success' ? colors.successAmount : tone === 'warning' ? colors.warning : colors.textSecondary
  return (
    <View style={[styles.notice, { backgroundColor: colors.surfaceRaised }]} accessibilityLiveRegion="polite">
      <Ionicons name={icon} size={18} color={tint} style={styles.noticeIcon} />
      <Text style={[styles.noticeText, { color: colors.textPrimary }]}>{text}</Text>
      {action ? (
        <TouchableOpacity
          onPress={action.onPress}
          disabled={action.disabled}
          style={styles.noticeAction}
          accessibilityRole="button"
          hitSlop={6}
        >
          <Text style={[styles.noticeActionLabel, { color: colors.textPrimary, opacity: action.disabled ? 0.5 : 1 }]}>
            {action.label}
          </Text>
        </TouchableOpacity>
      ) : null}
      {onClose ? (
        <TouchableOpacity
          onPress={onClose}
          style={styles.noticeAction}
          accessibilityRole="button"
          accessibilityLabel={t('collect_close')}
          hitSlop={6}
        >
          <Ionicons name="close" size={18} color={colors.textSecondary} />
        </TouchableOpacity>
      ) : null}
    </View>
  )
}

export const monoFont = Platform.select({ ios: 'Menlo', default: 'monospace' })

const styles = StyleSheet.create({
  searchRow: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.sm,
    borderRadius: radii.md,
    paddingHorizontal: spacing.md,
    minHeight: 44
  },
  searchInput: { ...typography.body, flex: 1, paddingVertical: spacing.sm, paddingHorizontal: 0, textAlign: I18nManager.isRTL ? 'right' : 'left' },
  clearBtn: { width: 28, height: 28, alignItems: 'center', justifyContent: 'center' },
  chip: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    minHeight: 44,
    maxWidth: 150,
    paddingHorizontal: spacing.md,
    borderRadius: radii.pill
  },
  chipLabel: { ...typography.subhead, fontWeight: '500', flexShrink: 1 },
  stats: { flexDirection: 'row', gap: spacing.xxl },
  statLabel: { ...typography.caption1 },
  statValue: { ...typography.title2, fontVariant: ['tabular-nums'] },
  card: { borderRadius: radii.xl - 4, padding: 10, overflow: 'hidden' },
  itemCard: { padding: spacing.sm, borderRadius: radii.lg + 2 },
  cardText: { paddingHorizontal: 6, paddingTop: 10, paddingBottom: 4 },
  cardTitle: { ...typography.headline },
  cardSub: { ...typography.footnote, fontVariant: ['tabular-nums'] },
  itemText: { paddingHorizontal: 4, paddingTop: spacing.sm, paddingBottom: 2 },
  itemTitle: { ...typography.subhead, fontWeight: '600' },
  itemNumber: { ...typography.caption1, fontVariant: ['tabular-nums'] },
  skeletonGrid: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    gap: GRID_GAP,
    paddingHorizontal: GRID_PADDING
  },
  notice: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.sm,
    borderRadius: radii.lg,
    paddingVertical: spacing.sm,
    paddingLeft: spacing.md,
    paddingRight: spacing.xs,
    minHeight: 44
  },
  noticeIcon: { alignSelf: 'flex-start', marginTop: 2 },
  noticeText: { ...typography.footnote, flex: 1 },
  noticeAction: { minHeight: 44, minWidth: 44, paddingHorizontal: spacing.sm, alignItems: 'center', justifyContent: 'center' },
  noticeActionLabel: { ...typography.subhead, fontWeight: '600' }
})
