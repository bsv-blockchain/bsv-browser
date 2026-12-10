import React, { useMemo } from 'react'
import { pinToast } from '@/utils/undoToasts'
import { FlatList, Image, StyleSheet, Text, TouchableOpacity, View } from 'react-native'
import { useSafeAreaInsets } from 'react-native-safe-area-context'
import { observer } from 'mobx-react-lite'
import { useTranslation } from 'react-i18next'
import { Ionicons } from '@expo/vector-icons'
import { useTheme } from '@bsv/expo-wallet-toolbox/core/theme/ThemeContext'
import { spacing, radii, typography } from '@bsv/expo-wallet-toolbox/core/theme/tokens'
import bookmarkStore from '@/stores/BookmarkStore'
import { isValidUrl } from '@/utils/generalHelpers'
import { HistoryList } from '@/components/browser/HistoryList'
import { HistoryEntry } from '@/shared/types/browser'
import { useSheet } from '@/context/SheetContext'
import { EmptyState } from '@/components/art/EmptyState'
import { linkActions, showActionMenu } from '@/components/browser/ActionMenu'
import { showToast } from '@bsv/expo-wallet-toolbox/ui/components/ui/Toast'
import { BrowseArt } from '@/components/art/BrowseArt'

const kNEW_TAB_URL = 'about:blank'

interface BrowserPageProps {
  onNavigate: (url: string) => void
  history: HistoryEntry[]
  removeHistoryItem: (url: string) => Promise<HistoryEntry[] | void> | void
  restoreHistoryEntries?: (entries: HistoryEntry[]) => void
  onOpenInNewTab?: (url: string) => void
  inSheet?: boolean
  /** offered when there is nothing saved or visited yet */
  homepageUrl?: string
}

interface BookmarkItem {
  domain: string
  appName: string
  appIconImageUrl?: string
}

const BrowserPageBase: React.FC<BrowserPageProps> = ({
  onNavigate,
  inSheet = false,
  history,
  removeHistoryItem,
  restoreHistoryEntries,
  onOpenInNewTab,
  homepageUrl
}) => {
  const { colors } = useTheme()
  const { t } = useTranslation()
  const insets = useSafeAreaInsets()
  const sheet = useSheet()

  const bookmarks = useMemo(() => {
    return bookmarkStore.bookmarks
      .filter(b => b.url && b.url !== kNEW_TAB_URL && isValidUrl(b.url) && !b.url.includes('about:blank'))
      .slice(0, 8)
      .map(b => {
        let faviconUrl: string
        try {
          faviconUrl = new URL(b.url).origin + '/favicon.ico'
        } catch {
          faviconUrl = `${b.url.replace(/\/$/, '')}/favicon.ico`
        }
        return {
          domain: b.url,
          appName: b.title || b.url,
          appIconImageUrl: faviconUrl
        }
      })
  }, [])

  const isEmpty = bookmarks.length === 0 && (!history || history.length === 0)

  const renderAppItem = ({ item }: { item: BookmarkItem }) => (
    <TouchableOpacity
      style={styles.appItem}
      onPress={() => onNavigate(item.domain)}
      onLongPress={() => {
        const pinned = bookmarkStore.isPinned(item.domain)
        showActionMenu({
          title: item.appName,
          subtitle: item.domain,
          actions: [
            {
              key: 'open',
              label: t('action_open'),
              icon: 'arrow-forward-outline',
              onPress: () => onNavigate(item.domain)
            },
            ...(onOpenInNewTab
              ? [
                  {
                    key: 'newtab',
                    label: t('action_open_new_tab'),
                    icon: 'add-circle-outline' as const,
                    onPress: () => onOpenInNewTab(item.domain)
                  }
                ]
              : []),
            {
              key: 'pin',
              label: pinned ? t('action_unpin') : t('action_pin'),
              icon: pinned ? 'pin' : 'pin-outline',
              onPress: () => {
                const now = bookmarkStore.togglePin(item.appName, item.domain)
                pinToast(now, () => bookmarkStore.togglePin(item.appName, item.domain))
              }
            },
            ...linkActions(item.domain)
          ]
        })
      }}
      activeOpacity={0.6}
      accessibilityRole="button"
      accessibilityLabel={item.appName}
    >
      {item.appIconImageUrl ? (
        <Image
          source={{ uri: item.appIconImageUrl }}
          style={[styles.appIcon, { backgroundColor: colors.fillTertiary }]}
        />
      ) : (
        <View style={[styles.appIcon, styles.placeholderIcon, { backgroundColor: colors.fill }]}>
          <Text style={{ color: colors.textPrimary, fontSize: 18, fontWeight: '600' }}>
            {item.appName.charAt(0).toUpperCase()}
          </Text>
        </View>
      )}
      <Text numberOfLines={2} style={[styles.appLabel, { color: colors.textPrimary }]}>
        {item.appName.slice(0, 12)}
      </Text>
    </TouchableOpacity>
  )

  return (
    <View style={[styles.container, { backgroundColor: colors.backgroundSecondary }]}>
      {/* Homepage and search engine moved to Menu → Settings (BrowserSettings). */}
      <View style={{ height: inSheet ? spacing.sm : insets.top + spacing.xxl }} />

      {/* Nothing saved and nothing visited: this sheet used to be blank. */}
      {isEmpty && (
        <EmptyState
          art={<BrowseArt />}
          title={t('browse_empty_title')}
          body={t('browse_empty_body')}
          action={homepageUrl ? { label: t('open_homepage'), onPress: () => onNavigate(homepageUrl) } : undefined}
        />
      )}

      {/* Bookmarks and History */}
      <View style={[styles.bottomHalf, isEmpty && styles.hidden]}>
        {/* Bookmarks */}
        {bookmarks.length > 0 && (
          <View style={styles.bookmarksSection}>
            <TouchableOpacity
              style={styles.sectionHeaderRow}
              onPress={() => sheet.push('bookmarks')}
              activeOpacity={0.6}
              accessibilityRole="button"
              accessibilityLabel={t('a11y_see_all_section', { section: t('bookmarks') })}
            >
              <Text style={[styles.sectionTitle, { color: colors.textSecondary }]}>
                {t('bookmarks') || 'Bookmarks'}
              </Text>
              <View style={styles.seeAllRow}>
                <Text style={[styles.seeAllText, { color: colors.textSecondary }]}>{t('see_all')}</Text>
                <Ionicons name="chevron-forward" size={14} color={colors.textSecondary} />
              </View>
            </TouchableOpacity>
            <FlatList
              style={{ marginTop: spacing.md }}
              data={bookmarks}
              renderItem={renderAppItem}
              keyExtractor={item => `fav-${item.domain}`}
              numColumns={1}
              horizontal={true}
              scrollEnabled={true}
              contentContainerStyle={{ paddingHorizontal: spacing.xs }}
            />
          </View>
        )}

        {/* History */}
        {history && history.length > 0 && (
          <View style={styles.halfSection}>
            <TouchableOpacity
              style={styles.sectionHeaderRow}
              onPress={() => sheet.push('history')}
              activeOpacity={0.6}
              accessibilityRole="button"
              accessibilityLabel={t('a11y_see_all_section', { section: t('history') })}
            >
              <Text style={[styles.sectionTitle, { color: colors.textSecondary }]}>{t('history')}</Text>
              <View style={styles.seeAllRow}>
                <Text style={[styles.seeAllText, { color: colors.textSecondary }]}>{t('see_all')}</Text>
                <Ionicons name="chevron-forward" size={14} color={colors.textSecondary} />
              </View>
            </TouchableOpacity>
            <HistoryList
              history={history}
              onSelect={onNavigate}
              onDelete={removeHistoryItem}
              onRestore={restoreHistoryEntries}
              onOpenInNewTab={onOpenInNewTab}
              hideTitle
            />
          </View>
        )}
      </View>
    </View>
  )
}

export const BrowserPage = observer(BrowserPageBase)

const styles = StyleSheet.create({
  container: {
    flex: 1
  },
  hidden: {
    display: 'none'
  },
  bottomHalf: {
    flex: 1,
    flexDirection: 'column'
  },
  halfSection: {
    flex: 1
  },
  bookmarksSection: {
    flexShrink: 0
  },
  content: {},
  sectionHeaderRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: spacing.xs
  },
  seeAllRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 2
  },
  seeAllText: {
    ...typography.caption1
  },
  sectionTitle: { ...typography.sectionHeader, marginBottom: spacing.sm },
  appItem: {
    alignItems: 'center',
    width: 95,
    marginHorizontal: spacing.xs,
    paddingHorizontal: spacing.xs,
    marginBottom: spacing.xxxl
  },
  appIcon: {
    width: 56,
    height: 56,
    borderRadius: radii.lg,
    marginBottom: spacing.sm
  },
  placeholderIcon: {
    justifyContent: 'center',
    alignItems: 'center'
  },
  appLabel: {
    ...typography.caption1,
    textAlign: 'center'
  }
})
