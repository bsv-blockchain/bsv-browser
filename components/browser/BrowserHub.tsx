/**
 * Bookmarks & history, as one hub (Safari / Chrome pattern): a segmented
 * control switches between the two, each with search, Select-to-delete and
 * the long-press action menu. History is grouped by day and can be cleared by
 * time range; bookmarks can be edited and grouped into folders.
 */
import { pinToast } from '@/utils/undoToasts'
import React, { useEffect, useMemo, useState } from 'react'
import { SectionList, StyleSheet, Text, TextInput, TouchableOpacity, View } from 'react-native'
import { observer } from 'mobx-react-lite'
import { useTranslation } from 'react-i18next'
import { Ionicons } from '@expo/vector-icons'
import { useTheme } from '@bsv/expo-wallet-toolbox/core/theme/ThemeContext'
import { radii, spacing, typography } from '@bsv/expo-wallet-toolbox/core/theme/tokens'
import { haptics } from '@bsv/expo-wallet-toolbox/core/hooks/useHaptics'
import { showToast } from '@bsv/expo-wallet-toolbox/ui/components/ui/Toast'
import bookmarkStore from '@/stores/BookmarkStore'
import type { Bookmark, HistoryEntry } from '@/shared/types/browser'
import { linkActions, showActionMenu } from '@/components/browser/ActionMenu'
import { SwipeToDelete } from '@/components/browser/SwipeToDelete'
import { EmptyState } from '@/components/art/EmptyState'
import { BookmarksArt } from '@/components/art/BookmarksArt'
import { HistoryArt } from '@/components/art/HistoryArt'
import { NoMatchArt } from '@/components/art/NoMatchArt'
import { SiteIcon } from '@/components/browser/SiteIcon'
import { hostOf } from '@/utils/generalHelpers'
import { matchesSearch } from '@/utils/searchMatch'
import { exportBookmarks, importBookmarks } from '@/utils/bookmarkTransfer'

export type HubTab = 'bookmarks' | 'history'

interface Props {
  initialTab: HubTab
  history: HistoryEntry[]
  homepageUrl: string
  currentPage?: { title: string; url: string }
  onNavigate: (url: string) => void
  onOpenInNewTab: (url: string) => void
  onAddBookmark: (title: string, url: string) => void
  onEditBookmark: (url: string) => void
  removeHistoryEntries: (keys: Set<string>) => Promise<HistoryEntry[]>
  restoreHistoryEntries: (entries: HistoryEntry[]) => Promise<void>
  clearHistorySince: (since: number) => Promise<void>
}

const historyKey = (h: HistoryEntry) => `${h.url}|${h.timestamp}`
const DAY = 24 * 60 * 60 * 1000

function startOfDay(ms: number) {
  const d = new Date(ms)
  d.setHours(0, 0, 0, 0)
  return d.getTime()
}

function Favicon({ url }: { url: string }) {
  return <SiteIcon url={url} size={28} radius={7} />
}

function BrowserHubBase(props: Props) {
  const { t, i18n } = useTranslation()
  const { colors } = useTheme()
  const [tab, setTab] = useState<HubTab>(props.initialTab)
  const [query, setQuery] = useState('')
  const [selecting, setSelecting] = useState(false)
  const [selected, setSelected] = useState<Set<string>>(new Set())
  // filter a beat after typing stops, so long histories don't regroup on every keystroke;
  // clearing the field restores the full list at once
  const [debounced, setDebounced] = useState('')
  useEffect(() => {
    const id = setTimeout(() => setDebounced(query.trim()), 150)
    return () => clearTimeout(id)
  }, [query])
  const q = query.trim() ? debounced : ''

  const switchTab = (next: HubTab) => {
    setTab(next)
    setSelecting(false)
    setSelected(new Set())
  }

  const toggle = (key: string) =>
    setSelected(prev => {
      const next = new Set(prev)
      if (next.has(key)) next.delete(key)
      else next.add(key)
      return next
    })

  /* ------------------------------ bookmarks ------------------------------ */
  const bookmarkSections = useMemo(() => {
    const list = bookmarkStore.bookmarks.filter(b => matchesSearch(b, q))
    const top = list.filter(b => !b.folder)
    const byFolder = bookmarkStore.folders
      .map(f => ({ title: f, data: list.filter(b => b.folder === f) }))
      .filter(s => s.data.length)
    return [...(top.length ? [{ title: '', data: top }] : []), ...byFolder]
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [q, bookmarkStore.bookmarks])

  const bookmarkMenu = (b: Bookmark) => {
    const pinned = bookmarkStore.isPinned(b.url)
    showActionMenu({
      title: b.title || b.url,
      subtitle: b.url,
      actions: [
        { key: 'open', label: t('action_open'), icon: 'arrow-forward-outline', onPress: () => props.onNavigate(b.url) },
        {
          key: 'newtab',
          label: t('action_open_new_tab'),
          icon: 'add-circle-outline',
          onPress: () => props.onOpenInNewTab(b.url)
        },
        { key: 'edit', label: t('action_edit'), icon: 'create-outline', onPress: () => props.onEditBookmark(b.url) },
        {
          key: 'pin',
          label: pinned ? t('action_unpin') : t('action_pin'),
          icon: pinned ? 'pin' : 'pin-outline',
          onPress: () => {
            const now = bookmarkStore.togglePin(b.title || b.url, b.url)
            pinToast(now, () => bookmarkStore.togglePin(b.title || b.url, b.url))
          }
        },
        ...linkActions(b.url),
        {
          key: 'delete',
          label: t('delete'),
          icon: 'trash-outline',
          destructive: true,
          onPress: () => deleteBookmarks([b.url])
        }
      ]
    })
  }

  const deleteBookmarks = (urls: string[]) => {
    const removed = bookmarkStore.removeBookmarks(urls)
    if (!removed.length) return
    haptics.warning()
    showToast(removed.length === 1 ? t('bookmark_deleted') : t('items_deleted', { count: removed.length }), {
      action: { label: t('undo'), onPress: () => bookmarkStore.restoreBookmarks(removed) }
    })
  }

  const transferMenu = () =>
    showActionMenu({
      title: t('bookmarks_transfer_title'),
      actions: [
        {
          key: 'import',
          label: t('bookmarks_import'),
          icon: 'download-outline',
          onPress: () => void importBookmarks()
        },
        ...(bookmarkStore.bookmarks.length
          ? [
              {
                key: 'export',
                label: t('bookmarks_export'),
                icon: 'share-outline' as const,
                onPress: () => void exportBookmarks()
              }
            ]
          : [])
      ]
    })

  /* ------------------------------- history ------------------------------- */
  // the moment the hub opened: the day groupings don't need to tick while it's up
  const [now] = useState(() => Date.now())
  const historySections = useMemo(() => {
    const today = startOfDay(now)
    const groups: { title: string; data: HistoryEntry[] }[] = []
    const push = (title: string, e: HistoryEntry) => {
      const last = groups[groups.length - 1]
      if (last && last.title === title) last.data.push(e)
      else groups.push({ title, data: [e] })
    }
    const fmt = new Intl.DateTimeFormat(i18n.language, { weekday: 'long', day: 'numeric', month: 'long' })
    for (const e of props.history) {
      if (!matchesSearch(e, q)) continue
      const day = startOfDay(e.timestamp)
      const title =
        day === today
          ? t('history_today')
          : day === today - DAY
            ? t('history_yesterday')
            : fmt.format(new Date(e.timestamp))
      push(title, e)
    }
    return groups
  }, [props.history, q, t, i18n.language, now])

  const timeFmt = useMemo(
    () => new Intl.DateTimeFormat(i18n.language, { hour: 'numeric', minute: '2-digit' }),
    [i18n.language]
  )

  const historyMenu = (e: HistoryEntry) =>
    showActionMenu({
      title: e.title || e.url,
      subtitle: e.url,
      actions: [
        { key: 'open', label: t('action_open'), icon: 'arrow-forward-outline', onPress: () => props.onNavigate(e.url) },
        {
          key: 'newtab',
          label: t('action_open_new_tab'),
          icon: 'add-circle-outline',
          onPress: () => props.onOpenInNewTab(e.url)
        },
        {
          key: 'bookmark',
          label: t('bookmark'),
          icon: 'bookmark-outline',
          onPress: () => {
            props.onAddBookmark(e.title || e.url, e.url)
            showToast(t('art_saved'), { type: 'success' })
          }
        },
        ...linkActions(e.url),
        {
          key: 'delete',
          label: t('delete'),
          icon: 'trash-outline',
          destructive: true,
          onPress: () => deleteHistory(new Set([historyKey(e)]))
        }
      ]
    })

  const deleteHistory = async (keys: Set<string>) => {
    const removed = await props.removeHistoryEntries(keys)
    if (!removed.length) return
    haptics.warning()
    showToast(removed.length === 1 ? t('history_entry_deleted') : t('items_deleted', { count: removed.length }), {
      action: { label: t('undo'), onPress: () => props.restoreHistoryEntries(removed) }
    })
  }

  const clearByRange = () => {
    const now = Date.now()
    const run = (since: number, label: string) => async () => {
      await props.clearHistorySince(since)
      showToast(t('history_cleared', { range: label }), { type: 'success' })
    }
    showActionMenu({
      title: t('history_clear_title'),
      actions: [
        {
          key: 'hour',
          label: t('range_last_hour'),
          icon: 'time-outline',
          onPress: run(now - 60 * 60 * 1000, t('range_last_hour'))
        },
        {
          key: 'today',
          label: t('range_today'),
          icon: 'today-outline',
          onPress: run(startOfDay(now), t('range_today'))
        },
        {
          key: 'week',
          label: t('range_last_7_days'),
          icon: 'calendar-outline',
          onPress: run(now - 7 * DAY, t('range_last_7_days'))
        },
        {
          key: 'all',
          label: t('range_all_time'),
          icon: 'trash-outline',
          destructive: true,
          onPress: run(0, t('range_all_time'))
        }
      ]
    })
  }

  /* -------------------------------- render ------------------------------- */
  const isBookmarks = tab === 'bookmarks'
  const sections: { title: string; data: (Bookmark | HistoryEntry)[] }[] = isBookmarks
    ? bookmarkSections
    : historySections
  const total = isBookmarks ? bookmarkStore.bookmarks.length : props.history.length

  const renderRow = ({
    item,
    index,
    section
  }: {
    item: Bookmark | HistoryEntry
    index: number
    section: { data: readonly unknown[] }
  }) => {
    const key = isBookmarks ? item.url : historyKey(item as HistoryEntry)
    const isSelected = selected.has(key)
    const first = index === 0
    const last = index === section.data.length - 1
    // each section is one flat card, as in Settings: rounded at its ends, rules inset under the text
    return (
      <View
        style={[
          styles.cardSlice,
          first && styles.cardTop,
          last && styles.cardBottom,
          { backgroundColor: colors.backgroundElevated }
        ]}
      >
        <SwipeToDelete
          enabled={!selecting}
          onDelete={() => (isBookmarks ? deleteBookmarks([item.url]) : void deleteHistory(new Set([key])))}
        >
          <TouchableOpacity
            style={[styles.row, { backgroundColor: colors.backgroundElevated }]}
            onPress={() => (selecting ? toggle(key) : props.onNavigate(item.url))}
            onLongPress={() => (isBookmarks ? bookmarkMenu(item as Bookmark) : historyMenu(item as HistoryEntry))}
            accessibilityRole={selecting ? 'checkbox' : 'button'}
            accessibilityState={selecting ? { checked: isSelected } : undefined}
            accessibilityActions={[{ name: 'more', label: t('a11y_more_options') }]}
            onAccessibilityAction={() =>
              isBookmarks ? bookmarkMenu(item as Bookmark) : historyMenu(item as HistoryEntry)
            }
          >
            {selecting ? (
              <Ionicons
                name={isSelected ? 'checkmark-circle' : 'ellipse-outline'}
                size={22}
                color={isSelected ? colors.textPrimary : colors.textTertiary}
              />
            ) : null}
            <Favicon url={item.url} />
            <View style={styles.rowText}>
              <Text numberOfLines={1} style={[styles.rowTitle, { color: colors.textPrimary }]}>
                {item.title || hostOf(item.url)}
              </Text>
              <Text numberOfLines={1} style={[styles.rowUrl, { color: colors.textSecondary }]}>
                {hostOf(item.url)}
              </Text>
            </View>
            {!isBookmarks ? (
              <Text style={[styles.rowTime, { color: colors.textSecondary }]}>
                {timeFmt.format(new Date((item as HistoryEntry).timestamp))}
              </Text>
            ) : (item as Bookmark).pinned ? (
              <Ionicons name="pin" size={14} color={colors.textSecondary} />
            ) : null}
            {!last ? (
              <View
                style={[
                  styles.rowRule,
                  { left: selecting ? RULE_INSET + 22 + spacing.md : RULE_INSET, backgroundColor: colors.separator }
                ]}
              />
            ) : null}
          </TouchableOpacity>
        </SwipeToDelete>
      </View>
    )
  }

  const empty = q ? (
    <EmptyState
      compact
      art={<NoMatchArt />}
      title={t('find_in_page_no_matches')}
      body={t('hub_no_match_body', { query: q })}
    />
  ) : isBookmarks ? (
    <EmptyState
      art={<BookmarksArt />}
      title={t('no_bookmarks_yet')}
      body={t('bookmarks_empty_body')}
      action={
        props.currentPage
          ? {
              label: t('bookmark_this_page'),
              onPress: () => props.onAddBookmark(props.currentPage!.title, props.currentPage!.url)
            }
          : undefined
      }
    />
  ) : (
    <EmptyState
      art={<HistoryArt />}
      title={t('history_empty_title')}
      body={t('history_empty_body')}
      action={{ label: t('open_homepage'), onPress: () => props.onNavigate(props.homepageUrl) }}
    />
  )

  return (
    <View style={styles.container}>
      {/* Bookmarks | History */}
      <View style={[styles.segment, { backgroundColor: colors.surfaceSunken }]} accessibilityRole="tablist">
        {(['bookmarks', 'history'] as HubTab[]).map(key => {
          const on = tab === key
          return (
            <TouchableOpacity
              key={key}
              onPress={() => switchTab(key)}
              style={[styles.segmentItem, on && { backgroundColor: colors.surfaceRaised }]}
              accessibilityRole="tab"
              accessibilityState={{ selected: on }}
            >
              <Text style={[styles.segmentText, { color: on ? colors.textPrimary : colors.textSecondary }]}>
                {t(key)}
              </Text>
            </TouchableOpacity>
          )
        })}
      </View>

      {/* search + Select / Clear */}
      {total > 0 ? (
        <View style={styles.toolsRow}>
          <View style={[styles.search, { backgroundColor: colors.fillTertiary }]}>
            <Ionicons name="search" size={15} color={colors.textSecondary} />
            <TextInput
              value={query}
              onChangeText={setQuery}
              placeholder={isBookmarks ? t('search_bookmarks') : t('search_history')}
              placeholderTextColor={colors.textSecondary}
              style={[styles.searchInput, { color: colors.textPrimary }]}
              autoCapitalize="none"
              autoCorrect={false}
              clearButtonMode="while-editing"
              accessibilityLabel={isBookmarks ? t('search_bookmarks') : t('search_history')}
            />
          </View>
          <TouchableOpacity
            onPress={() => {
              setSelecting(s => !s)
              setSelected(new Set())
            }}
            style={styles.toolButton}
            accessibilityRole="button"
          >
            <Text style={[styles.toolText, { color: colors.info }]}>{selecting ? t('done') : t('select')}</Text>
          </TouchableOpacity>
        </View>
      ) : null}

      <SectionList
        sections={sections}
        keyExtractor={item => (isBookmarks ? item.url : historyKey(item as HistoryEntry))}
        renderItem={renderRow}
        renderSectionHeader={({ section }) =>
          section.title ? (
            <Text
              style={[
                styles.sectionHeader,
                { color: colors.textSecondary, backgroundColor: colors.backgroundSecondary }
              ]}
              accessibilityRole="header"
            >
              {section.title}
            </Text>
          ) : null
        }
        ListEmptyComponent={empty}
        contentContainerStyle={sections.length === 0 ? styles.emptyContent : styles.listContent}
        keyboardShouldPersistTaps="handled"
        keyboardDismissMode="on-drag"
        stickySectionHeadersEnabled
        initialNumToRender={20}
      />

      {/* bottom bar: delete selected, or clear history by range */}
      {selecting ? (
        <View
          style={[styles.bottomBar, { borderTopColor: colors.separator, backgroundColor: colors.backgroundSecondary }]}
        >
          <TouchableOpacity
            disabled={selected.size === 0}
            onPress={async () => {
              if (isBookmarks) deleteBookmarks([...selected])
              else await deleteHistory(selected)
              setSelected(new Set())
              setSelecting(false)
            }}
            style={styles.bottomButton}
            accessibilityRole="button"
            accessibilityState={{ disabled: selected.size === 0 }}
          >
            <Text style={[styles.bottomText, { color: selected.size ? colors.error : colors.textTertiary }]}>
              {t('delete_count', { count: selected.size })}
            </Text>
          </TouchableOpacity>
        </View>
      ) : !isBookmarks && props.history.length > 0 ? (
        <View
          style={[styles.bottomBar, { borderTopColor: colors.separator, backgroundColor: colors.backgroundSecondary }]}
        >
          <TouchableOpacity onPress={clearByRange} style={styles.bottomButton} accessibilityRole="button">
            <Text style={[styles.bottomText, { color: colors.error }]}>{t('history_clear_button')}</Text>
          </TouchableOpacity>
        </View>
      ) : isBookmarks ? (
        <View
          style={[styles.bottomBar, { borderTopColor: colors.separator, backgroundColor: colors.backgroundSecondary }]}
        >
          <TouchableOpacity onPress={transferMenu} style={styles.bottomButton} accessibilityRole="button">
            <Text style={[styles.bottomText, { color: colors.info }]}>{t('bookmarks_transfer_button')}</Text>
          </TouchableOpacity>
        </View>
      ) : null}
    </View>
  )
}

export const BrowserHub = observer(BrowserHubBase)

// favicon (28) + gap, from the row's own padding: where a row's text starts
const RULE_INSET = spacing.xl + 28 + spacing.md

const styles = StyleSheet.create({
  container: { flex: 1 },
  segment: {
    flexDirection: 'row',
    padding: 3,
    borderRadius: radii.md,
    marginHorizontal: spacing.lg,
    marginTop: spacing.sm
  },
  segmentItem: {
    flex: 1,
    minHeight: 36,
    alignItems: 'center',
    justifyContent: 'center',
    borderRadius: radii.md - 2
  },
  segmentText: { ...typography.subhead, fontWeight: '600' },
  toolsRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.sm,
    marginHorizontal: spacing.lg,
    marginTop: spacing.md,
    marginBottom: spacing.sm
  },
  search: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.sm,
    paddingHorizontal: spacing.md,
    minHeight: 38,
    borderRadius: radii.md
  },
  searchInput: { flex: 1, fontSize: 15, paddingVertical: 6 },
  toolButton: { minHeight: 38, justifyContent: 'center', paddingHorizontal: spacing.xs },
  toolText: { ...typography.subhead, fontWeight: '600' },
  sectionHeader: {
    ...typography.sectionHeader,
    paddingHorizontal: spacing.lg + spacing.xl,
    paddingTop: spacing.md,
    paddingBottom: spacing.xs
  },
  cardSlice: { marginHorizontal: spacing.lg, overflow: 'hidden' },
  cardTop: { borderTopLeftRadius: radii.xl, borderTopRightRadius: radii.xl },
  cardBottom: { borderBottomLeftRadius: radii.xl, borderBottomRightRadius: radii.xl, marginBottom: spacing.lg },
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.md,
    paddingHorizontal: spacing.xl,
    minHeight: 58
  },
  rowRule: { position: 'absolute', right: spacing.xl, bottom: 0, height: StyleSheet.hairlineWidth },
  favicon: {
    width: 28,
    height: 28,
    borderRadius: 7,
    overflow: 'hidden',
    alignItems: 'center',
    justifyContent: 'center'
  },
  faviconLetter: { fontSize: 13, fontWeight: '700' },
  rowText: { flex: 1, paddingVertical: spacing.sm },
  rowTitle: { ...typography.subhead },
  rowUrl: { ...typography.caption1, marginTop: 1 },
  rowTime: { ...typography.caption1, fontVariant: ['tabular-nums'] },
  listContent: { paddingTop: spacing.sm, paddingBottom: 120 },
  emptyContent: { flexGrow: 1 },
  bottomBar: { borderTopWidth: StyleSheet.hairlineWidth, paddingBottom: spacing.xl },
  bottomButton: { minHeight: 48, alignItems: 'center', justifyContent: 'center' },
  bottomText: { ...typography.body, fontWeight: '600' }
})
