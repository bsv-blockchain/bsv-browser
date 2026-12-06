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
import { spacing, typography } from '@bsv/expo-wallet-toolbox/core/theme/tokens'
import { showToast } from '@bsv/expo-wallet-toolbox/ui/components/ui/Toast'
import downloadsStore, { type DownloadRecord } from '@/stores/downloadsStore'
import { deleteDownload, openDownload } from '@/utils/webview/downloadHandler'
import { showActionMenu } from '@/components/browser/ActionMenu'
import { hostOf } from '@/utils/generalHelpers'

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
          onPress: () => {
            deleteDownload(d)
            showToast(t('download_deleted'), { type: 'success' })
          }
        }
      ]
    })

  if (downloadsStore.items.length === 0) {
    return (
      <View style={styles.empty}>
        <View style={[styles.emptyIcon, { backgroundColor: colors.surfaceSunken }]}>
          <Ionicons name="download-outline" size={30} color={colors.textSecondary} />
        </View>
        <Text style={[styles.emptyTitle, { color: colors.textPrimary }]}>{t('downloads_empty_title')}</Text>
        <Text style={[styles.emptyBody, { color: colors.textSecondary }]}>{t('downloads_empty_body')}</Text>
      </View>
    )
  }

  return (
    <FlatList
      data={downloadsStore.items.slice()}
      keyExtractor={d => d.id}
      contentContainerStyle={styles.list}
      renderItem={({ item: d, index }) => (
        <TouchableOpacity
          onPress={() => void openDownload(d)}
          onLongPress={() => menu(d)}
          style={[
            styles.row,
            index < downloadsStore.items.length - 1 && {
              borderBottomWidth: StyleSheet.hairlineWidth,
              borderBottomColor: colors.separator
            }
          ]}
          accessibilityRole="button"
          accessibilityLabel={`${d.name}, ${formatSize(d.size)}`}
          accessibilityHint={t('action_open')}
          accessibilityActions={[{ name: 'more', label: t('a11y_more_options') }]}
          onAccessibilityAction={() => menu(d)}
        >
          <View style={[styles.icon, { backgroundColor: colors.surfaceSunken }]}>
            <Ionicons name={iconFor(d)} size={20} color={colors.textSecondary} />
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
        </TouchableOpacity>
      )}
    />
  )
}

export const DownloadsList = observer(DownloadsListBase)

const styles = StyleSheet.create({
  list: { paddingHorizontal: spacing.lg, paddingBottom: spacing.xxxl },
  row: { flexDirection: 'row', alignItems: 'center', gap: spacing.md, minHeight: 60, paddingVertical: spacing.sm },
  icon: { width: 40, height: 40, borderRadius: 10, alignItems: 'center', justifyContent: 'center' },
  name: { ...typography.body },
  meta: { ...typography.footnote, marginTop: 2 },
  empty: { alignItems: 'center', paddingHorizontal: spacing.xxl, paddingTop: spacing.xxxl },
  emptyIcon: { width: 68, height: 68, borderRadius: 34, alignItems: 'center', justifyContent: 'center' },
  emptyTitle: { ...typography.headline, marginTop: spacing.lg },
  emptyBody: { ...typography.subhead, textAlign: 'center', marginTop: spacing.xs }
})
