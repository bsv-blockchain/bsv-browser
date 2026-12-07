import React, { memo, useCallback, useRef, useState } from 'react'
import { FlatList, Pressable, Text, TouchableOpacity, View, StyleSheet, useWindowDimensions } from 'react-native'
import ReanimatedSwipeable, { SwipeDirection } from 'react-native-gesture-handler/ReanimatedSwipeable'
import { Ionicons } from '@expo/vector-icons'
import { useTranslation } from 'react-i18next'
import { haptics } from '@bsv/expo-wallet-toolbox/core/hooks/useHaptics'
import { showAlert } from '@bsv/expo-wallet-toolbox/ui/components/ui/AlertCard'
import { showToast } from '@bsv/expo-wallet-toolbox/ui/components/ui/Toast'
import i18n from '@/context/i18n/browserTranslations'
import bookmarkStore from '@/stores/BookmarkStore'
import { linkActions, showActionMenu } from '@/components/browser/ActionMenu'
import { EmptyState } from '@/components/art/EmptyState'
import { HistoryArt } from '@/components/art/HistoryArt'
import { useTheme } from '@bsv/expo-wallet-toolbox/core/theme/ThemeContext'
import { spacing, typography, radii } from '@bsv/expo-wallet-toolbox/core/theme/tokens'

export interface HistoryEntry {
  title: string
  url: string
  timestamp: number
}

interface Props {
  history: HistoryEntry[]
  onSelect: (url: string) => void
  /** may resolve to the removed entries, which makes the deletion undoable */
  onDelete: (url: string) => Promise<HistoryEntry[] | void> | void
  /** puts removed entries back (Undo) */
  onRestore?: (entries: HistoryEntry[]) => void
  onOpenInNewTab?: (url: string) => void
  onClear?: () => void
  hideTitle?: boolean
  /** when given, an empty history shows its empty state with this action */
  onOpenHomepage?: () => void
}

/* -------------------------------------------------------------------------- */
/*  Memoised row — prevents FlatList from re-laying-out every cell on render  */
/* -------------------------------------------------------------------------- */

const HistoryRow = memo(
  ({
    item,
    isFirst,
    isLast,
    rowHeight,
    onSelect,
    onDelete,
    onLongPress
  }: {
    item: HistoryEntry
    isFirst: boolean
    isLast: boolean
    rowHeight: number
    onSelect: (url: string) => void
    onDelete: (url: string) => void
    onLongPress: (item: HistoryEntry) => void
  }) => {
    const { colors } = useTheme()
    const { t } = useTranslation()

    const itemStyle: any = { backgroundColor: colors.backgroundElevated }
    const deleteStyle: any = {}
    if (isFirst) {
      itemStyle.borderTopLeftRadius = radii.md
      itemStyle.borderTopRightRadius = radii.md
      deleteStyle.borderTopRightRadius = radii.md
    }
    if (isLast) {
      itemStyle.borderBottomLeftRadius = radii.md
      itemStyle.borderBottomRightRadius = radii.md
      deleteStyle.borderBottomRightRadius = radii.md
    }

    return (
      <ReanimatedSwipeable
        overshootRight={false}
        renderRightActions={() => (
          <View style={[styles.swipeDelete, deleteStyle, { backgroundColor: colors.error, height: rowHeight }]}>
            <Ionicons name="trash-outline" size={20} color="#fff" />
          </View>
        )}
        onSwipeableOpen={direction => {
          if (direction === SwipeDirection.LEFT) {
            haptics.warning()
            onDelete(item.url)
          }
        }}
      >
        <Pressable
          style={[styles.historyItem, itemStyle, { height: rowHeight }]}
          onPress={() => onSelect(item.url)}
          onLongPress={() => onLongPress(item)}
          // Swipe-to-delete has no on-screen equivalent; screen-reader users
          // get it as a custom action (swipe up/down on iOS, actions menu on Android).
          accessibilityRole="button"
          accessibilityActions={[
            { name: 'delete', label: t('delete') },
            { name: 'more', label: t('a11y_more_options') }
          ]}
          onAccessibilityAction={event => {
            if (event.nativeEvent.actionName === 'delete') {
              haptics.warning()
              onDelete(item.url)
            } else if (event.nativeEvent.actionName === 'more') {
              onLongPress(item)
            }
          }}
        >
          <Text numberOfLines={1} style={{ color: colors.textPrimary, fontSize: 15 }}>
            {item.title}
          </Text>
          <Text numberOfLines={1} style={{ color: colors.textSecondary, fontSize: 12 }}>
            {item.url}
          </Text>
        </Pressable>
      </ReanimatedSwipeable>
    )
  }
)

/* -------------------------------------------------------------------------- */
/*  List                                                                      */
/* -------------------------------------------------------------------------- */

const FOOTER = <View style={{ height: 80 }} />

// Fixed row height enables FlatList.getItemLayout — list never measures cells.
// Matches the rendered height of `historyItem` below (padding 12+12 + title 17 + url 14).
const HISTORY_ROW_HEIGHT = 60
// Text-driven part of the row, scaled with the system font size so rows grow
// with Dynamic Type instead of clipping (WCAG 1.4.4) while keeping an exact
// height for getItemLayout.
const HISTORY_ROW_TEXT_HEIGHT = 31
const rowHeightFor = (fontScale: number) =>
  HISTORY_ROW_HEIGHT - HISTORY_ROW_TEXT_HEIGHT + Math.ceil(HISTORY_ROW_TEXT_HEIGHT * Math.max(1, fontScale))

const HistoryListInner = ({
  history,
  onSelect,
  onDelete,
  onRestore,
  onOpenInNewTab,
  onClear,
  hideTitle = false,
  onOpenHomepage
}: Props) => {
  const { t } = useTranslation()
  const { colors } = useTheme()
  const { fontScale } = useWindowDimensions()
  const rowHeight = rowHeightFor(fontScale)

  // Local snapshot taken once when the component mounts (i.e. when the sheet
  // opens). All mutations (delete / clear) update this local copy directly so
  // the FlatList never receives a new data reference from the parent and
  // therefore never resets its scroll position.  The next time the sheet opens
  // the component remounts and picks up the latest history from props.
  const [items, setItems] = useState<HistoryEntry[]>(history)

  // Keep callback refs so the FlatList's renderItem never changes identity.
  const onSelectRef = useRef(onSelect)
  onSelectRef.current = onSelect
  const onDeleteRef = useRef(onDelete)
  onDeleteRef.current = onDelete

  const stableSelect = useCallback((url: string) => onSelectRef.current(url), [])
  const stableDelete = useCallback((url: string) => onDeleteRef.current(url), [])

  // Delete straight away and offer Undo, instead of asking first.
  const handleDelete = useCallback(
    (url: string) => {
      let removedHere: HistoryEntry[] = []
      setItems(prev => {
        removedHere = prev.filter(i => i.url === url)
        return prev.filter(i => i.url !== url)
      })
      const result = stableDelete(url)
      if (!onRestore) return
      Promise.resolve(result).then(removed => {
        const entries = removed && removed.length ? removed : removedHere
        if (entries.length === 0) return
        showToast(i18n.t('history_entry_deleted'), {
          action: {
            label: i18n.t('undo'),
            onPress: () => {
              setItems(prev => [...prev, ...entries].sort((a, b) => b.timestamp - a.timestamp))
              onRestore(entries)
            }
          }
        })
      })
    },
    [stableDelete, onRestore]
  )

  const handleLongPress = useCallback(
    (item: HistoryEntry) => {
      const t = i18n.t.bind(i18n)
      showActionMenu({
        title: item.title || item.url,
        subtitle: item.url,
        actions: [
          {
            key: 'open',
            label: t('action_open'),
            icon: 'arrow-forward-outline',
            onPress: () => stableSelect(item.url)
          },
          ...(onOpenInNewTab
            ? [
                {
                  key: 'newtab',
                  label: t('action_open_new_tab'),
                  icon: 'add-circle-outline' as const,
                  onPress: () => onOpenInNewTab(item.url)
                }
              ]
            : []),
          {
            key: 'bookmark',
            label: t('bookmark'),
            icon: 'bookmark-outline',
            onPress: () => {
              bookmarkStore.addBookmark(item.title || item.url, item.url)
              showToast(t('art_saved'), { type: 'success' })
            }
          },
          ...linkActions(item.url),
          {
            key: 'delete',
            label: t('delete'),
            icon: 'trash-outline',
            destructive: true,
            onPress: () => handleDelete(item.url)
          }
        ]
      })
    },
    [stableSelect, handleDelete, onOpenInNewTab]
  )

  // Clearing all history can't be undone, so ask first.
  const handleClear = useCallback(async () => {
    const choice = await showAlert({
      title: t('clear_history_title'),
      message: t('clear_history_body'),
      buttons: [
        { text: t('cancel'), style: 'cancel', key: 'cancel' },
        { text: t('clear_all'), style: 'destructive', key: 'clear' }
      ]
    })
    if (choice !== 'clear') return
    setItems([])
    onClear?.()
  }, [onClear, t])

  const renderItem = useCallback(
    ({ item, index }: { item: HistoryEntry; index: number }) => (
      <HistoryRow
        item={item}
        isFirst={index === 0}
        isLast={index === items.length - 1}
        rowHeight={rowHeight}
        onSelect={stableSelect}
        onDelete={handleDelete}
        onLongPress={handleLongPress}
      />
    ),
    [items.length, rowHeight, stableSelect, handleDelete, handleLongPress]
  )

  const keyExtractor = useCallback((i: HistoryEntry) => i.url + i.timestamp, [])

  // The full History page with nothing in it (or everything just cleared).
  // Inside the Bookmarks & history sheet the list is only drawn when it has
  // rows, and that sheet has its own empty state.
  if (items.length === 0 && onClear) {
    return (
      <EmptyState
        art={<HistoryArt />}
        title={t('history_empty_title')}
        body={t('history_empty_body')}
        action={onOpenHomepage ? { label: t('open_homepage'), onPress: onOpenHomepage } : undefined}
      />
    )
  }

  return (
    <View style={styles.container}>
      {!hideTitle && (
        <Text style={[styles.sectionTitle, { color: colors.textSecondary }]} accessibilityRole="header">
          {t('history')}
        </Text>
      )}
      {onClear && items.length > 0 && (
        <TouchableOpacity
          style={[styles.clearBtn, { backgroundColor: colors.backgroundElevated }]}
          onPress={handleClear}
          accessibilityRole="button"
        >
          <Ionicons name="trash-outline" size={18} color={colors.error} />
          <Text style={[styles.clearBtnText, { color: colors.error }]}>{t('clear_all')}</Text>
        </TouchableOpacity>
      )}
      <FlatList
        style={styles.listContainer}
        contentContainerStyle={styles.listContent}
        data={items}
        keyExtractor={keyExtractor}
        renderItem={renderItem}
        ListFooterComponent={FOOTER}
        initialNumToRender={12}
        maxToRenderPerBatch={8}
        windowSize={5}
        removeClippedSubviews
        getItemLayout={(_, index) => ({ length: rowHeight, offset: rowHeight * index, index })}
      />
    </View>
  )
}

export const HistoryList = memo(HistoryListInner)

const styles = StyleSheet.create({
  container: {
    flex: 1,
    flexDirection: 'column'
  },
  listContainer: {
    flex: 1
  },
  listContent: {},
  sectionTitle: { ...typography.sectionHeader, marginBottom: spacing.sm, paddingHorizontal: spacing.xs },
  historyItem: {
    padding: 12,
    justifyContent: 'center'
  },
  clearBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: 16,
    paddingVertical: 12,
    borderRadius: radii.pill,
    // Red ink on a card-coloured button rather than white-on-red: white on the
    // system red is ~3.5:1, under the 4.5:1 AA minimum; red on the card passes.
    marginBottom: spacing.md,
    marginHorizontal: spacing.xs,
    gap: 8
  },
  clearBtnText: {
    fontSize: 16,
    fontWeight: '600'
  },
  swipeDelete: {
    justifyContent: 'center',
    alignItems: 'center',
    width: 60
  }
})
