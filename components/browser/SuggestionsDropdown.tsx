/**
 * The address bar's command palette (Raycast-style): as you type, one list in
 * sections — a quicklink search ("g bitcoin" → Google), matching actions
 * (New tab, Find in page, Settings…), your open tabs (switch instead of
 * opening a duplicate), then bookmarks and history.
 */
import React, { memo, useCallback, useRef } from 'react'
import { FlatList, StyleSheet, Text, TouchableOpacity, View } from 'react-native'
import Animated, { FadeIn, FadeInDown, FadeOut, useReducedMotion } from 'react-native-reanimated'
import { Ionicons } from '@expo/vector-icons'
import { spacing, radii, typography } from '@bsv/expo-wallet-toolbox/core/theme/tokens'
import { durations, springs } from '@bsv/expo-wallet-toolbox/core/theme/motion'

type IconName = React.ComponentProps<typeof Ionicons>['name']

export type PaletteItem =
  | { kind: 'header'; key: string; label: string }
  | { kind: 'action'; key: string; label: string; icon: IconName; run: () => void }
  | { kind: 'tab'; key: string; title: string; url: string; tabId: number; isPrivate?: boolean }
  | { kind: 'quicklink'; key: string; label: string; url: string }
  | { kind: 'page'; key: string; title: string; url: string; bookmarked?: boolean }

type Colors = { backgroundElevated: string; separator: string; textPrimary: string; textSecondary: string }

type Props = {
  items: PaletteItem[]
  colors: Colors
  bottomOffset: number
  onSelect: (url: string) => void
  onSelectTab: (tabId: number) => void
  onRunAction: (run: () => void) => void
}

const ROW_HEIGHT = 52

const Row = memo(
  ({
    item,
    colors,
    onPress
  }: {
    item: Exclude<PaletteItem, { kind: 'header' }>
    colors: Colors
    onPress: (item: Exclude<PaletteItem, { kind: 'header' }>) => void
  }) => {
    const icon: IconName =
      item.kind === 'action'
        ? item.icon
        : item.kind === 'tab'
          ? item.isPrivate
            ? 'eye-off-outline'
            : 'copy-outline'
          : item.kind === 'quicklink'
            ? 'search-outline'
            : item.bookmarked
              ? 'bookmark-outline'
              : 'time-outline'
    const title = item.kind === 'action' || item.kind === 'quicklink' ? item.label : item.title || item.url
    const subtitle = item.kind === 'tab' || item.kind === 'page' ? item.url : null
    return (
      <TouchableOpacity
        onPress={() => onPress(item)}
        style={styles.row}
        accessibilityRole="button"
        accessibilityLabel={subtitle ? `${title}, ${subtitle}` : title}
      >
        <View style={[styles.iconWrap, { backgroundColor: colors.separator }]}>
          <Ionicons name={icon} size={15} color={colors.textPrimary} />
        </View>
        <View style={styles.text}>
          <Text numberOfLines={1} style={[styles.title, { color: colors.textPrimary }]}>
            {title}
          </Text>
          {subtitle ? (
            <Text numberOfLines={1} style={[styles.url, { color: colors.textSecondary }]}>
              {subtitle}
            </Text>
          ) : null}
        </View>
        {item.kind === 'tab' ? <Ionicons name="arrow-forward" size={14} color={colors.textSecondary} /> : null}
      </TouchableOpacity>
    )
  }
)

export function SuggestionsDropdown({ items, colors, bottomOffset, onSelect, onSelectTab, onRunAction }: Props) {
  const reducedMotion = useReducedMotion()
  const handlers = useRef({ onSelect, onSelectTab, onRunAction })
  handlers.current = { onSelect, onSelectTab, onRunAction }

  const onPress = useCallback((item: Exclude<PaletteItem, { kind: 'header' }>) => {
    const h = handlers.current
    if (item.kind === 'action') h.onRunAction(item.run)
    else if (item.kind === 'tab') h.onSelectTab(item.tabId)
    else h.onSelect(item.url)
  }, [])

  const renderItem = useCallback(
    ({ item }: { item: PaletteItem }) =>
      item.kind === 'header' ? (
        <Text style={[styles.header, { color: colors.textSecondary }]} accessibilityRole="header">
          {item.label}
        </Text>
      ) : (
        <Row item={item} colors={colors} onPress={onPress} />
      ),
    [colors, onPress]
  )

  if (items.length === 0) return null

  const enteringAnim = reducedMotion
    ? FadeIn.duration(durations.instant)
    : FadeInDown.duration(durations.quick)
        .springify()
        .stiffness(springs.settle.stiffness)
        .damping(springs.settle.damping)

  return (
    <Animated.View
      style={[styles.wrapper, { bottom: bottomOffset + 60 }]}
      pointerEvents="box-none"
      entering={enteringAnim}
      exiting={FadeOut.duration(durations.instant)}
    >
      <View style={[styles.panel, { backgroundColor: colors.backgroundElevated, borderColor: colors.separator }]}>
        <FlatList
          data={items}
          renderItem={renderItem}
          keyExtractor={item => item.key}
          keyboardShouldPersistTaps="handled"
          initialNumToRender={10}
        />
      </View>
    </Animated.View>
  )
}

const styles = StyleSheet.create({
  wrapper: { position: 'absolute', left: 0, right: 0, zIndex: 19, paddingHorizontal: spacing.md },
  panel: {
    borderRadius: radii.lg,
    borderWidth: StyleSheet.hairlineWidth,
    overflow: 'hidden',
    maxHeight: ROW_HEIGHT * 7,
    paddingVertical: spacing.xs
  },
  header: {
    ...typography.sectionHeader,
    paddingHorizontal: spacing.md,
    paddingTop: spacing.md,
    paddingBottom: spacing.xs
  },
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.md,
    paddingHorizontal: spacing.md,
    minHeight: ROW_HEIGHT
  },
  iconWrap: { width: 28, height: 28, borderRadius: 8, alignItems: 'center', justifyContent: 'center' },
  text: { flex: 1 },
  title: { ...typography.subhead },
  url: { ...typography.caption1, marginTop: 1 }
})
