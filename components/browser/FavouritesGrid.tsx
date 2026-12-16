/**
 * The start page's favourites (pinned bookmarks), with Safari's and Chrome's editing: a + tile to
 * add a site, and Edit to drag favourites into order, remove them, or tap one to rename it.
 * In edit mode a short hold starts the drag, so the page still scrolls with a plain swipe.
 */
import React, { useState } from 'react'
import { StyleSheet, Text, TouchableOpacity, View, type LayoutChangeEvent } from 'react-native'
import { observer } from 'mobx-react-lite'
import { useTranslation } from 'react-i18next'
import { Ionicons } from '@expo/vector-icons'
import * as Haptics from 'expo-haptics'
import { Gesture, GestureDetector } from 'react-native-gesture-handler'
import Animated, {
  LinearTransition,
  runOnJS,
  useAnimatedStyle,
  useReducedMotion,
  useSharedValue,
  withSpring
} from 'react-native-reanimated'
import { useTheme } from '@bsv/expo-wallet-toolbox/core/theme/ThemeContext'
import { radii, spacing, typography } from '@bsv/expo-wallet-toolbox/core/theme/tokens'
import { showToast } from '@bsv/expo-wallet-toolbox/ui/components/ui/Toast'
import bookmarkStore from '@/stores/BookmarkStore'
import { useSheet } from '@/context/SheetContext'
import { SiteIcon } from '@/components/browser/SiteIcon'
import { hostOf } from '@/utils/generalHelpers'
import type { Bookmark } from '@/shared/types/browser'

const COLUMNS = 4
const ICON = 56

function FavouriteTile({
  bookmark,
  index,
  count,
  editing,
  cell,
  onOpen,
  onLongPress,
  onEdit,
  onRemove,
  onMove
}: {
  bookmark: Bookmark
  index: number
  count: number
  editing: boolean
  cell: { w: number; h: number }
  onOpen: () => void
  onLongPress: () => void
  onEdit: () => void
  onRemove: () => void
  onMove: (from: number, to: number) => void
}) {
  const { t } = useTranslation()
  const { colors } = useTheme()
  const reduced = useReducedMotion()
  const label = bookmark.title || hostOf(bookmark.url)
  const tx = useSharedValue(0)
  const ty = useSharedValue(0)
  const lifted = useSharedValue(0)

  const drop = (to: number) => {
    if (to !== index) {
      void Haptics.selectionAsync()
      onMove(index, to)
    }
  }
  const lift = () => void Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light)

  const pan = Gesture.Pan()
    .enabled(editing && cell.w > 0)
    .activateAfterLongPress(180)
    .onStart(() => {
      lifted.value = withSpring(1)
      runOnJS(lift)()
    })
    .onUpdate(e => {
      tx.value = e.translationX
      ty.value = e.translationY
    })
    .onEnd(e => {
      const col = Math.round(e.translationX / cell.w)
      const row = Math.round(e.translationY / cell.h)
      const to = Math.max(0, Math.min(count - 1, index + row * COLUMNS + col))
      tx.value = 0
      ty.value = 0
      lifted.value = withSpring(0)
      runOnJS(drop)(to)
    })
    .onFinalize(() => {
      tx.value = 0
      ty.value = 0
      lifted.value = withSpring(0)
    })

  const style = useAnimatedStyle(() => ({
    zIndex: lifted.value > 0 ? 10 : 0,
    transform: [{ translateX: tx.value }, { translateY: ty.value }, { scale: 1 + lifted.value * 0.08 }]
  }))

  return (
    <Animated.View style={[styles.tile, style]} layout={reduced ? undefined : LinearTransition.duration(200)}>
      <GestureDetector gesture={pan}>
        <TouchableOpacity
          style={styles.tileInner}
          onPress={editing ? onEdit : onOpen}
          onLongPress={editing ? undefined : onLongPress}
          activeOpacity={0.6}
          accessibilityRole="button"
          accessibilityLabel={label}
          accessibilityHint={editing ? t('favourites_edit_hint') : undefined}
        >
          <SiteIcon url={bookmark.url} size={ICON} radius={radii.lg} style={styles.tileIcon} />
          <Text numberOfLines={1} style={[styles.tileLabel, { color: colors.textPrimary }]}>
            {label}
          </Text>
        </TouchableOpacity>
      </GestureDetector>
      {editing ? (
        <TouchableOpacity
          onPress={onRemove}
          hitSlop={10}
          style={[styles.remove, { backgroundColor: colors.backgroundElevated, borderColor: colors.separator }]}
          accessibilityRole="button"
          accessibilityLabel={t('a11y_remove_favourite', { name: label })}
        >
          <Ionicons name="remove" size={14} color={colors.textPrimary} />
        </TouchableOpacity>
      ) : null}
    </Animated.View>
  )
}

function FavouritesGridBase({
  onOpen,
  onLongPress
}: {
  onOpen: (url: string) => void
  onLongPress: (bookmark: Bookmark) => void
}) {
  const { t } = useTranslation()
  const { colors } = useTheme()
  const sheet = useSheet()
  const [editing, setEditing] = useState(false)
  const [cell, setCell] = useState({ w: 0, h: 0 })
  const pinned = bookmarkStore.pinned

  const remove = (b: Bookmark, index: number) => {
    bookmarkStore.togglePin(b.title, b.url)
    showToast(t('unpinned_from_start'), {
      type: 'success',
      action: {
        label: t('undo'),
        onPress: () => {
          bookmarkStore.togglePin(b.title, b.url)
          bookmarkStore.movePinned(bookmarkStore.pinned.length - 1, index)
        }
      }
    })
    if (bookmarkStore.pinned.length === 0) setEditing(false)
  }

  const measure = (e: LayoutChangeEvent) => {
    const { width, height } = e.nativeEvent.layout
    // a row's pitch is the tile plus the space under it
    const h = height + spacing.lg
    if (width !== cell.w || h !== cell.h) setCell({ w: width, h })
  }

  return (
    <>
      <View style={styles.header}>
        <Text style={[styles.section, { color: colors.textSecondary }]} accessibilityRole="header">
          {t('favourites')}
        </Text>
        <TouchableOpacity
          onPress={() => setEditing(e => !e)}
          hitSlop={12}
          accessibilityRole="button"
          accessibilityState={{ selected: editing }}
        >
          <Text style={[styles.editButton, { color: colors.accent }]}>
            {editing ? t('done') : t('favourites_edit')}
          </Text>
        </TouchableOpacity>
      </View>
      {editing ? <Text style={[styles.hint, { color: colors.textSecondary }]}>{t('favourites_edit_hint')}</Text> : null}
      <View style={styles.grid}>
        {pinned.map((b, i) => (
          <FavouriteTile
            key={b.url}
            bookmark={b}
            index={i}
            count={pinned.length}
            editing={editing}
            cell={cell}
            onOpen={() => onOpen(b.url)}
            onLongPress={() => onLongPress(b)}
            onEdit={() => sheet.push('bookmark-edit', { url: b.url })}
            onRemove={() => remove(b, i)}
            onMove={bookmarkStore.movePinned}
          />
        ))}
        {/* the + tile; also the cell every tile's size is read from */}
        <Animated.View style={styles.tile} onLayout={measure} layout={LinearTransition.duration(200)}>
          <TouchableOpacity
            style={styles.tileInner}
            onPress={() => sheet.push('bookmark-edit', { url: '', addFavourite: true })}
            activeOpacity={0.6}
            accessibilityRole="button"
            accessibilityLabel={t('favourite_add')}
          >
            <View style={[styles.addIcon, { borderColor: colors.separator, backgroundColor: colors.fill }]}>
              <Ionicons name="add" size={26} color={colors.textSecondary} />
            </View>
            <Text numberOfLines={1} style={[styles.tileLabel, { color: colors.textSecondary }]}>
              {t('favourite_add_button')}
            </Text>
          </TouchableOpacity>
        </Animated.View>
      </View>
    </>
  )
}

export const FavouritesGrid = observer(FavouritesGridBase)

const styles = StyleSheet.create({
  header: {
    flexDirection: 'row',
    alignItems: 'baseline',
    justifyContent: 'space-between',
    marginHorizontal: spacing.xl,
    marginTop: spacing.xxl,
    marginBottom: spacing.sm
  },
  section: { ...typography.sectionHeader },
  editButton: { ...typography.subhead, fontWeight: '600' },
  hint: { ...typography.footnote, marginHorizontal: spacing.xl, marginTop: -spacing.xs, marginBottom: spacing.sm },
  grid: { flexDirection: 'row', flexWrap: 'wrap', paddingHorizontal: spacing.md },
  tile: { width: `${100 / COLUMNS}%`, alignItems: 'center', marginBottom: spacing.lg },
  tileInner: { alignItems: 'center', width: '100%' },
  tileIcon: { marginBottom: spacing.xs },
  tileLabel: { ...typography.caption1, maxWidth: 76, textAlign: 'center' },
  addIcon: {
    width: ICON,
    height: ICON,
    borderRadius: radii.lg,
    borderWidth: StyleSheet.hairlineWidth,
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: spacing.xs
  },
  remove: {
    position: 'absolute',
    top: -6,
    // the icon's top-left corner: the cell is wider than the icon
    left: '50%',
    marginLeft: -ICON / 2 - 8,
    width: 22,
    height: 22,
    borderRadius: 11,
    borderWidth: StyleSheet.hairlineWidth,
    alignItems: 'center',
    justifyContent: 'center'
  }
})
