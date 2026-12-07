import React, { memo, useCallback, useRef, useState } from 'react'
import { FlatList, Pressable, Text, TouchableOpacity, View, StyleSheet, useWindowDimensions } from 'react-native'
import { Image as ExpoImage } from 'expo-image'
import ReanimatedSwipeable, { SwipeDirection } from 'react-native-gesture-handler/ReanimatedSwipeable'
import { Ionicons } from '@expo/vector-icons'
import { observer } from 'mobx-react-lite'
import { useTranslation } from 'react-i18next'
import { haptics } from '@bsv/expo-wallet-toolbox/core/hooks/useHaptics'
import { showAlert } from '@bsv/expo-wallet-toolbox/ui/components/ui/AlertCard'
import { showToast } from '@bsv/expo-wallet-toolbox/ui/components/ui/Toast'
import i18n from '@/context/i18n/browserTranslations'
import { linkActions, showActionMenu } from '@/components/browser/ActionMenu'
import { EmptyState } from '@/components/art/EmptyState'
import { BookmarksArt } from '@/components/art/BookmarksArt'
import { useTheme } from '@bsv/expo-wallet-toolbox/core/theme/ThemeContext'
import { spacing, typography, radii } from '@bsv/expo-wallet-toolbox/core/theme/tokens'
import bookmarkStore from '@/stores/BookmarkStore'
import { isValidUrl } from '@/utils/generalHelpers'
import type { Bookmark } from '@/shared/types/browser'

// Favicons rendered with expo-image use a shared memory+disk cache, so the
// same icon across all bookmark rows is decoded once and reused. Raw RN
// `<Image>` re-decodes per render and per-row, which spiked the main thread
// when the bookmark sheet opened over a live WebView.
const BOOKMARK_ROW_HEIGHT = 60
// Text-driven part of the row (title 17 + url 14 line heights). Scaled by the
// system font scale so rows grow with Dynamic Type instead of clipping
// (WCAG 1.4.4) while getItemLayout still gets an exact, deterministic height.
const BOOKMARK_ROW_TEXT_HEIGHT = 31
const rowHeightFor = (fontScale: number) =>
  BOOKMARK_ROW_HEIGHT - BOOKMARK_ROW_TEXT_HEIGHT + Math.ceil(BOOKMARK_ROW_TEXT_HEIGHT * Math.max(1, fontScale))

/* -------------------------------------------------------------------------- */
/*  Memoised row                                                              */
/* -------------------------------------------------------------------------- */

const BookmarkRow = memo(
  ({
    item,
    isFirst,
    isLast,
    rowHeight,
    onSelect,
    onDelete,
    onLongPress
  }: {
    item: Bookmark
    isFirst: boolean
    isLast: boolean
    rowHeight: number
    onSelect: (url: string) => void
    onDelete: (url: string) => void
    onLongPress: (item: Bookmark) => void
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

    let faviconUrl: string
    try {
      faviconUrl = new URL(item.url).origin + '/favicon.ico'
    } catch {
      faviconUrl = `${item.url.replace(/\/$/, '')}/favicon.ico`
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
          style={[styles.bookmarkItem, itemStyle, { height: rowHeight }]}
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
          <ExpoImage
            source={{ uri: faviconUrl }}
            style={[styles.favicon, { backgroundColor: colors.fillTertiary }]}
            cachePolicy="memory-disk"
            contentFit="contain"
            transition={0}
          />

          <View style={styles.bookmarkText}>
            <Text numberOfLines={1} style={[styles.bookmarkTitle, { color: colors.textPrimary }]}>
              {item.title || item.url}
            </Text>
            <Text numberOfLines={1} style={[styles.bookmarkUrl, { color: colors.textSecondary }]}>
              {item.url}
            </Text>
          </View>
        </Pressable>
      </ReanimatedSwipeable>
    )
  }
)

/* -------------------------------------------------------------------------- */
/*  List                                                                      */
/* -------------------------------------------------------------------------- */

interface Props {
  onSelect: (url: string) => void
  hideTitle?: boolean
  /** the page open behind the sheet, offered as the first bookmark */
  currentPage?: { title: string; url: string }
  onBookmarkPage?: (title: string, url: string) => void
  onOpenInNewTab?: (url: string) => void
}

const FOOTER = <View style={{ height: 80 }} />

const BookmarkListBase = ({ onSelect, hideTitle = false, currentPage, onBookmarkPage, onOpenInNewTab }: Props) => {
  const { t } = useTranslation()
  const { colors } = useTheme()
  const { fontScale } = useWindowDimensions()
  const rowHeight = rowHeightFor(fontScale)

  // Local snapshot taken once when the component mounts (i.e. when the sheet
  // opens). All mutations (delete / clear) update this local copy directly so
  // the FlatList never receives a new data reference from the parent and
  // therefore never resets its scroll position.
  const [bookmarks, setBookmarks] = useState<Bookmark[]>(() =>
    bookmarkStore.bookmarks.filter(b => b.url && isValidUrl(b.url))
  )

  // Keep callback ref so the FlatList's renderItem never changes identity.
  const onSelectRef = useRef(onSelect)
  onSelectRef.current = onSelect
  const stableSelect = useCallback((url: string) => onSelectRef.current(url), [])

  // Delete straight away and offer Undo, instead of asking first.
  const handleDelete = useCallback((url: string) => {
    const removed = bookmarkStore.bookmarks.find(b => b.url === url)
    setBookmarks(prev => prev.filter(b => b.url !== url))
    bookmarkStore.removeBookmark(url)
    if (!removed) return
    showToast(i18n.t('bookmark_deleted'), {
      action: {
        label: i18n.t('undo'),
        onPress: () => {
          bookmarkStore.restoreBookmark(removed)
          setBookmarks(bookmarkStore.bookmarks.filter(b => b.url && isValidUrl(b.url)))
        }
      }
    })
  }, [])

  const handleLongPress = useCallback(
    (item: Bookmark) => {
      const tr = i18n.t.bind(i18n)
      const pinned = bookmarkStore.isPinned(item.url)
      showActionMenu({
        title: item.title || item.url,
        subtitle: item.url,
        actions: [
          {
            key: 'open',
            label: tr('action_open'),
            icon: 'arrow-forward-outline',
            onPress: () => stableSelect(item.url)
          },
          ...(onOpenInNewTab
            ? [
                {
                  key: 'newtab',
                  label: tr('action_open_new_tab'),
                  icon: 'add-circle-outline' as const,
                  onPress: () => onOpenInNewTab(item.url)
                }
              ]
            : []),
          {
            key: 'pin',
            label: pinned ? tr('action_unpin') : tr('action_pin'),
            icon: pinned ? 'pin' : 'pin-outline',
            onPress: () => {
              const now = bookmarkStore.togglePin(item.title || item.url, item.url)
              haptics.confirm()
              showToast(now ? tr('pinned_to_start') : tr('unpinned_from_start'), { type: 'success' })
            }
          },
          ...linkActions(item.url),
          {
            key: 'delete',
            label: tr('delete'),
            icon: 'trash-outline',
            destructive: true,
            onPress: () => handleDelete(item.url)
          }
        ]
      })
    },
    [stableSelect, handleDelete, onOpenInNewTab]
  )

  // Clearing every bookmark can't be undone, so ask first.
  const handleClearAll = useCallback(async () => {
    const choice = await showAlert({
      title: t('clear_bookmarks_title'),
      message: t('clear_bookmarks_body'),
      buttons: [
        { text: t('cancel'), style: 'cancel', key: 'cancel' },
        { text: t('clear_all'), style: 'destructive', key: 'clear' }
      ]
    })
    if (choice !== 'clear') return
    setBookmarks([])
    bookmarkStore.clearBookmarks()
  }, [t])

  const renderItem = useCallback(
    ({ item, index }: { item: Bookmark; index: number }) => (
      <BookmarkRow
        item={item}
        isFirst={index === 0}
        isLast={index === bookmarks.length - 1}
        rowHeight={rowHeight}
        onSelect={stableSelect}
        onDelete={handleDelete}
        onLongPress={handleLongPress}
      />
    ),
    [bookmarks.length, rowHeight, stableSelect, handleDelete, handleLongPress]
  )

  const keyExtractor = useCallback((item: Bookmark) => item.url, [])

  return (
    <View style={styles.container}>
      {!hideTitle && (
        <Text style={[styles.sectionTitle, { color: colors.textSecondary }]} accessibilityRole="header">
          {t('bookmarks') || 'Bookmarks'}
        </Text>
      )}
      {bookmarks.length === 0 ? (
        <EmptyState
          art={<BookmarksArt />}
          title={t('no_bookmarks_yet')}
          body={t('bookmarks_empty_body')}
          action={
            currentPage && onBookmarkPage
              ? {
                  label: t('bookmark_this_page'),
                  onPress: () => {
                    haptics.confirm()
                    onBookmarkPage(currentPage.title, currentPage.url)
                    // the list is a snapshot taken on open: re-read it so the new bookmark shows
                    setBookmarks(bookmarkStore.bookmarks.filter(b => b.url && isValidUrl(b.url)))
                  }
                }
              : undefined
          }
        />
      ) : (
        <>
          <TouchableOpacity
            style={[styles.clearBtn, { backgroundColor: colors.backgroundElevated }]}
            onPress={handleClearAll}
            accessibilityRole="button"
          >
            <Ionicons name="trash-outline" size={18} color={colors.error} />
            <Text style={[styles.clearBtnText, { color: colors.error }]}>{t('clear_all')}</Text>
          </TouchableOpacity>
          <FlatList
            style={styles.listContainer}
            data={bookmarks}
            keyExtractor={keyExtractor}
            renderItem={renderItem}
            ListFooterComponent={FOOTER}
            initialNumToRender={10}
            maxToRenderPerBatch={8}
            windowSize={5}
            removeClippedSubviews
            getItemLayout={(_, index) => ({
              length: rowHeight,
              offset: rowHeight * index,
              index
            })}
          />
        </>
      )}
    </View>
  )
}

export const BookmarkList = observer(BookmarkListBase)

const styles = StyleSheet.create({
  container: {
    flex: 1,
    flexDirection: 'column'
  },
  listContainer: {
    flex: 1
  },
  sectionTitle: { ...typography.sectionHeader, marginBottom: spacing.sm, paddingHorizontal: spacing.xs },
  bookmarkItem: {
    flexDirection: 'row',
    alignItems: 'center',
    padding: 12,
    gap: spacing.md
  },
  favicon: {
    width: 28,
    height: 28,
    borderRadius: radii.sm
  },
  bookmarkText: {
    flex: 1
  },
  bookmarkTitle: {
    fontSize: 15
  },
  bookmarkUrl: {
    fontSize: 12
  },
  swipeDelete: {
    justifyContent: 'center',
    alignItems: 'center',
    width: 60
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
  }
})
