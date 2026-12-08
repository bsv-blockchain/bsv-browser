/**
 * The address bar's command palette (Raycast-style): as you type, one list in
 * sections: a quicklink search ("g bsv" → Google), matching actions
 * (New tab, Find in page, Settings…), your open tabs (switch instead of
 * opening a duplicate), then bookmarks and history. Before you type: a copied
 * link, favourites and recent sites.
 *
 * It fills the space between the status bar and the address bar on an opaque
 * surface. With the bar at the bottom the list is inverted, so the best match
 * sits nearest the bar (where the eyes and thumb are) and each section's header
 * stays above its rows. Dragging the list hides the keyboard for more room.
 */
import React, { memo, useCallback, useRef } from 'react'
import { FlatList, Keyboard, Platform, StyleSheet, Text, TouchableOpacity, View } from 'react-native'
import Animated, { FadeIn, FadeInDown, FadeOut, useReducedMotion } from 'react-native-reanimated'
import { Ionicons } from '@expo/vector-icons'
import { spacing, typography } from '@bsv/expo-wallet-toolbox/core/theme/tokens'
import { SiteIcon } from '@/components/browser/SiteIcon'
import { EmptyState } from '@/components/art/EmptyState'
import { QuicklinkArt } from '@/components/art/QuicklinkArt'
import { useTranslation } from 'react-i18next'
import { durations, springs } from '@bsv/expo-wallet-toolbox/core/theme/motion'

type IconName = React.ComponentProps<typeof Ionicons>['name']

export type PaletteItem =
  | { kind: 'header'; key: string; label: string }
  | {
      kind: 'action'
      key: string
      label: string
      icon: IconName
      run: () => void
      /** a second line (a contact's key, an app's site, an amount) */
      subtitle?: string
      /** a site whose icon leads the row instead of the glyph (an app) */
      iconUrl?: string
    }
  | { kind: 'tab'; key: string; title: string; url: string; tabId: number; isPrivate?: boolean }
  | { kind: 'quicklink'; key: string; label: string; url: string }
  | { kind: 'page'; key: string; title: string; url: string; bookmarked?: boolean }
  | { kind: 'more'; key: string; label: string; section: string }

type Colors = {
  background: string
  backgroundElevated: string
  separator: string
  textPrimary: string
  textSecondary: string
  info: string
}

type Props = {
  items: PaletteItem[]
  colors: Colors
  bottomOffset: number
  /** Android: the address bar's measured top (window y) while editing; 0 = not measured yet */
  barTopY?: number
  topInset: number
  /** the address bar sits at the top: results run downwards from it, not inverted */
  atTop: boolean
  onSelect: (url: string) => void
  onSelectTab: (tabId: number) => void
  onRunAction: (run: () => void) => void
  onShowAll: (section: string) => void
  /** a finger is on the results (a drag may hide the keyboard), or has lifted */
  onTouchChange: (touching: boolean) => void
  /** nothing typed and nothing to suggest (a fresh install): show how search works instead */
  emptyHint?: boolean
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
    if (item.kind === 'more') {
      return (
        <TouchableOpacity onPress={() => onPress(item)} style={styles.more} accessibilityRole="button">
          <Text style={[styles.moreText, { color: colors.info }]}>{item.label}</Text>
        </TouchableOpacity>
      )
    }
    const icon: IconName =
      item.kind === 'action'
        ? item.icon
        : item.kind === 'tab'
          ? item.isPrivate
            ? 'eye-off-outline'
            : 'browsers-outline'
          : item.kind === 'quicklink'
            ? 'search-outline'
            : item.bookmarked
              ? 'bookmark-outline'
              : 'time-outline'
    const title = item.kind === 'action' || item.kind === 'quicklink' ? item.label : item.title || item.url
    const subtitle = item.kind === 'tab' || item.kind === 'page' ? item.url : item.kind === 'action' ? item.subtitle || null : null
    return (
      <TouchableOpacity
        onPress={() => onPress(item)}
        style={styles.row}
        accessibilityRole="button"
        accessibilityLabel={subtitle ? `${title}, ${subtitle}` : title}
      >
        {item.kind === 'page' || item.kind === 'tab' ? (
          <SiteIcon url={item.url} size={28} radius={8} />
        ) : item.kind === 'action' && item.iconUrl ? (
          <SiteIcon url={item.iconUrl} size={28} radius={8} />
        ) : (
          <View style={styles.iconWrap}>
            <Ionicons name={icon} size={20} color={colors.textPrimary} />
          </View>
        )}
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

export function SuggestionsDropdown({
  items,
  colors,
  bottomOffset,
  barTopY = 0,
  topInset,
  atTop,
  onSelect,
  onSelectTab,
  onRunAction,
  onShowAll,
  onTouchChange,
  emptyHint
}: Props) {
  const reducedMotion = useReducedMotion()
  const { t } = useTranslation()
  // Android doesn't shrink the screen for the keyboard here, so lift the surface
  // above it ourselves (iOS already lays this out above the keyboard)
  const [androidKeyboard, setAndroidKeyboard] = React.useState(0)
  React.useEffect(() => {
    if (Platform.OS !== 'android') return
    const show = Keyboard.addListener('keyboardDidShow', e => setAndroidKeyboard(e.endCoordinates?.height ?? 0))
    const hide = Keyboard.addListener('keyboardDidHide', () => setAndroidKeyboard(0))
    return () => {
      show.remove()
      hide.remove()
    }
  }, [])
  const handlers = useRef({ onSelect, onSelectTab, onRunAction, onShowAll })
  handlers.current = { onSelect, onSelectTab, onRunAction, onShowAll }

  const onPress = useCallback((item: Exclude<PaletteItem, { kind: 'header' }>) => {
    const h = handlers.current
    if (item.kind === 'more') h.onShowAll(item.section)
    else if (item.kind === 'action') h.onRunAction(item.run)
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

  // Inverted (bar at the bottom): each section's rows come before its header in
  // the data, so on screen the header sits above rows whose best match is lowest.
  const data = React.useMemo(() => {
    if (atTop) return items
    const out: PaletteItem[] = []
    let header: PaletteItem | null = null
    let rows: PaletteItem[] = []
    const flush = () => {
      out.push(...rows)
      if (header) out.push(header)
      header = null
      rows = []
    }
    for (const item of items) {
      if (item.kind === 'header') {
        flush()
        header = item
      } else rows.push(item)
    }
    flush()
    return out
  }, [items, atTop])

  // Where the surface sits. With the bar at the bottom on Android it ends on
  // the bar's measured top: the reported keyboard height doesn't match where
  // the bar really is on every phone, which left a strip of the page showing.
  const frame = atTop
    ? { top: topInset + 60, bottom: androidKeyboard }
    : Platform.OS === 'android' && barTopY > topInset
      ? { top: topInset, height: barTopY - topInset }
      : { top: topInset, bottom: bottomOffset + 84 + androidKeyboard }

  if (items.length === 0 && emptyHint) {
    return (
      <Animated.View
        style={[
          styles.wrapper,
          styles.hint,
          { backgroundColor: colors.background },
          frame
        ]}
        entering={FadeIn.duration(durations.quick)}
        exiting={FadeOut.duration(durations.instant)}
      >
        <EmptyState compact art={<QuicklinkArt />} title={t('palette_empty_title')} body={t('palette_empty_body')} />
      </Animated.View>
    )
  }
  if (items.length === 0) return null

  const enteringAnim = reducedMotion
    ? FadeIn.duration(durations.instant)
    : FadeInDown.duration(durations.quick)
        .springify()
        .stiffness(springs.settle.stiffness)
        .damping(springs.settle.damping)

  return (
    <Animated.View
      style={[
        styles.wrapper,
        { backgroundColor: colors.background },
        frame
      ]}
      entering={enteringAnim}
      exiting={FadeOut.duration(durations.instant)}
      // the keyboard's blur can arrive before the scroll's drag event, so mark the touch itself
      onTouchStart={() => onTouchChange(true)}
      onTouchEnd={() => onTouchChange(false)}
      onTouchCancel={() => onTouchChange(false)}
    >
      <FlatList
        data={data}
        inverted={!atTop}
        renderItem={renderItem}
        keyExtractor={item => item.key}
        keyboardShouldPersistTaps="handled"
        keyboardDismissMode="on-drag"
        initialNumToRender={14}
        contentContainerStyle={styles.listContent}
      />
    </Animated.View>
  )
}

const styles = StyleSheet.create({
  wrapper: { position: 'absolute', left: 0, right: 0, zIndex: 19 },
  hint: { justifyContent: 'flex-end', paddingBottom: spacing.xl },
  listContent: { paddingHorizontal: spacing.sm, paddingVertical: spacing.sm },
  more: { minHeight: 40, justifyContent: 'center', paddingHorizontal: spacing.md },
  moreText: { ...typography.subhead, fontWeight: '600' },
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
  // a bare glyph in a favicon-sized slot, so titles line up with the site rows
  iconWrap: { width: 28, height: 28, alignItems: 'center', justifyContent: 'center' },
  text: { flex: 1 },
  title: { ...typography.subhead },
  url: { ...typography.caption1, marginTop: 1 }
})
