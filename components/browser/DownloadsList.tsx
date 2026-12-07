/**
 * Menu → Downloads: the files the browser has kept, newest first. Tap a file
 * to open it (Quick Look or the share sheet); its menu also shares or deletes
 * it. Files deleted in the Files app drop off the list.
 */
import React, { useEffect } from 'react'
import { FlatList, StyleSheet, Text, TouchableOpacity, View } from 'react-native'
import { observer } from 'mobx-react-lite'
import { useTranslation } from 'react-i18next'
import { Ionicons } from '@expo/vector-icons'
import { File } from 'expo-file-system'
import { useTheme } from '@bsv/expo-wallet-toolbox/core/theme/ThemeContext'
import { radii, spacing, typography } from '@bsv/expo-wallet-toolbox/core/theme/tokens'
import downloadsStore, { type DownloadRecord } from '@/stores/downloadsStore'
import { deleteDownloadWithUndo, openDownload } from '@/utils/webview/downloadHandler'
import { SwipeToDelete } from '@/components/browser/SwipeToDelete'
import { showActionMenu } from '@/components/browser/ActionMenu'
import { hostOf } from '@/utils/generalHelpers'
import { EmptyState } from '@/components/art/EmptyState'
import { DownloadsArt } from '@/components/art/StatusArt'

type IconName = React.ComponentProps<typeof Ionicons>['name']

function iconFor(d: DownloadRecord): IconName {
  const n = d.name.toLowerCase()
  const m = d.mimeType ?? ''
  if (m.startsWith('image/') || /\.(png|jpe?g|gif|webp|heic|svg)$/.test(n)) return 'image-outline'
  if (m.startsWith('video/') || /\.(mp4|mov|avi|webm)$/.test(n)) return 'film-outline'
  if (m.startsWith('audio/') || /\.(mp3|wav|m4a|aac)$/.test(n)) return 'musical-notes-outline'
  if (m === 'application/pdf' || n.endsWith('.pdf')) return 'document-text-outline'
  if (/\.(zip|gz|tar|rar|7z)$/.test(n)) return 'archive-outline'
  return 'document-outline'
}

function formatSize(bytes?: number): string {
  if (!bytes) return ''
  if (bytes < 1024) return `${bytes} B`
  if (bytes < 1024 * 1024) return `${Math.round(bytes / 1024)} KB`
  return `${(bytes / 1024 / 1024).toFixed(1)} MB`
}

function DownloadsListBase() {
  const { t, i18n } = useTranslation()
  const { colors } = useTheme()

  useEffect(() => {
    downloadsStore.prune(uri => {
      try {
        return new File(uri).exists
      } catch {
        return false
      }
    })
  }, [])

  const date = new Intl.DateTimeFormat(i18n.language, { day: 'numeric', month: 'short' })

  const menu = (d: DownloadRecord) =>
    showActionMenu({
      title: d.name,
      subtitle: [formatSize(d.size), d.source ? hostOf(d.source) : ''].filter(Boolean).join(' · '),
      actions: [
        { key: 'open', label: t('action_open'), icon: 'open-outline', onPress: () => void openDownload(d) },
        { key: 'share', label: t('share'), icon: 'share-outline', onPress: () => void openDownload(d) },
        {
          key: 'delete',
          label: t('delete'),
          icon: 'trash-outline',
          destructive: true,
          onPress: () => deleteDownloadWithUndo(d)
        }
      ]
    })

  if (downloadsStore.items.length === 0) {
    return <EmptyState art={<DownloadsArt />} title={t('downloads_empty_title')} body={t('downloads_empty_body')} />
  }

  return (
    <FlatList
      data={downloadsStore.items.slice()}
      keyExtractor={d => d.id}
      contentContainerStyle={styles.list}
      renderItem={({ item: d, index }) => {
        const last = index === downloadsStore.items.length - 1
        return (
          // one flat card, as in Settings: rounded at its ends, rules inset under the text
          <View
            style={[
              styles.slice,
              index === 0 && styles.sliceTop,
              last && styles.sliceBottom,
              { backgroundColor: colors.backgroundElevated }
            ]}
          >
            <SwipeToDelete onDelete={() => deleteDownloadWithUndo(d)}>
              <TouchableOpacity
                onPress={() => void openDownload(d)}
                onLongPress={() => menu(d)}
                style={[
                  styles.row,
                  // opaque, so the swipe's delete action stays hidden underneath
                  { backgroundColor: colors.backgroundElevated }
                ]}
                accessibilityRole="button"
                accessibilityLabel={`${d.name}, ${formatSize(d.size)}`}
                accessibilityHint={t('action_open')}
                accessibilityActions={[{ name: 'more', label: t('a11y_more_options') }]}
                onAccessibilityAction={() => menu(d)}
              >
                <View style={styles.icon}>
                  <Ionicons name={iconFor(d)} size={24} color={colors.textPrimary} />
                </View>
                <View style={{ flex: 1 }}>
                  <Text numberOfLines={1} style={[styles.name, { color: colors.textPrimary }]}>
                    {d.name}
                  </Text>
                  <Text numberOfLines={1} style={[styles.meta, { color: colors.textSecondary }]}>
                    {[formatSize(d.size), d.source ? hostOf(d.source) : '', date.format(new Date(d.at))]
                      .filter(Boolean)
                      .join(' · ')}
                  </Text>
                </View>
                <TouchableOpacity
                  onPress={() => menu(d)}
                  hitSlop={10}
                  accessibilityRole="button"
                  accessibilityLabel={t('a11y_more_options')}
                >
                  <Ionicons name="ellipsis-horizontal" size={18} color={colors.textSecondary} />
                </TouchableOpacity>
                {!last ? <View style={[styles.rule, { backgroundColor: colors.separator }]} /> : null}
              </TouchableOpacity>
            </SwipeToDelete>
          </View>
        )
      }}
    />
  )
}

export const DownloadsList = observer(DownloadsListBase)

const styles = StyleSheet.create({
  list: { paddingTop: spacing.sm, paddingBottom: spacing.xxxl },
  slice: { marginHorizontal: spacing.lg, overflow: 'hidden' },
  sliceTop: { borderTopLeftRadius: radii.xl, borderTopRightRadius: radii.xl },
  sliceBottom: { borderBottomLeftRadius: radii.xl, borderBottomRightRadius: radii.xl },
  rule: {
    position: 'absolute',
    left: spacing.xl + 28 + spacing.md,
    right: spacing.xl,
    bottom: 0,
    height: StyleSheet.hairlineWidth
  },
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.md,
    minHeight: 60,
    paddingVertical: spacing.sm,
    paddingHorizontal: spacing.xl
  },
  // a bare glyph, no well: the file type reads from its shape
  icon: { width: 28, alignItems: 'center', justifyContent: 'center' },
  name: { ...typography.body },
  meta: { ...typography.footnote, marginTop: 2 }
})
