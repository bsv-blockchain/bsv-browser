/**
 * Settings → Clear browsing data (Chrome / Brave pattern): pick a time range
 * and what to clear, then confirm. History honours the range; cookies, cached
 * files and site permissions are stored without dates here, so they are
 * cleared in full, and the footer says so.
 */
import React, { useState } from 'react'
import { ScrollView, StyleSheet, Text, TouchableOpacity } from 'react-native'
import { useTranslation } from 'react-i18next'
import { Ionicons } from '@expo/vector-icons'
import { useTheme } from '@bsv/expo-wallet-toolbox/core/theme/ThemeContext'
import { radii, spacing, typography } from '@bsv/expo-wallet-toolbox/core/theme/tokens'
import { GroupedSection } from '@bsv/expo-wallet-toolbox/ui/components/ui/GroupedList'
import { ListRow } from '@bsv/expo-wallet-toolbox/ui/components/ui/ListRow'
import { ChoiceRow } from '@bsv/expo-wallet-toolbox/ui/components/ui/ChoiceRow'
import { showAlert } from '@bsv/expo-wallet-toolbox/ui/components/ui/AlertCard'
import { showToast } from '@bsv/expo-wallet-toolbox/ui/components/ui/Toast'
import tabStore from '@/stores/TabStore'
import { resetAllPermissions } from '@/utils/permissionsManager'
import { canClearCookies, clearWebsiteCookies } from '@/modules/key-commands'

type Range = 'hour' | 'today' | 'week' | 'all'
type Kind = 'history' | 'cookies' | 'cache' | 'closed' | 'permissions'

const DAY = 864e5

export function ClearBrowsingData({
  clearHistorySince,
  onDone
}: {
  clearHistorySince: (since: number) => Promise<void>
  onDone: () => void
}) {
  const { t } = useTranslation()
  const { colors } = useTheme()
  const [range, setRange] = useState<Range>('hour')
  const [kinds, setKinds] = useState<Record<Kind, boolean>>({
    history: true,
    cookies: true,
    cache: true,
    closed: false,
    permissions: false
  })

  const since = (): number => {
    const now = Date.now()
    if (range === 'hour') return now - 36e5
    if (range === 'today') {
      const d = new Date(now)
      d.setHours(0, 0, 0, 0)
      return d.getTime()
    }
    if (range === 'week') return now - 7 * DAY
    return 0
  }

  const rows: { key: Kind; label: string; icon: React.ComponentProps<typeof Ionicons>['name'] }[] = [
    { key: 'history', label: t('clear_kind_history'), icon: 'time-outline' },
    ...(canClearCookies ? [{ key: 'cookies' as Kind, label: t('clear_kind_cookies'), icon: 'finger-print-outline' as const }] : []),
    { key: 'cache', label: t('clear_kind_cache'), icon: 'server-outline' },
    { key: 'closed', label: t('recently_closed'), icon: 'refresh-outline' },
    { key: 'permissions', label: t('site_permissions'), icon: 'shield-checkmark-outline' }
  ]

  const anySelected = rows.some(r => kinds[r.key])

  const clear = async () => {
    const choice = await showAlert({
      title: t('clear_data_confirm_title'),
      message: t('clear_data_confirm_body'),
      buttons: [
        { text: t('cancel'), style: 'cancel', key: 'cancel' },
        { text: t('clear_data_action'), style: 'destructive', key: 'clear' }
      ]
    })
    if (choice !== 'clear') return
    if (kinds.history) await clearHistorySince(since())
    if (kinds.cookies && canClearCookies) await clearWebsiteCookies()
    if (kinds.cache) {
      // the web views share one website data store, so clearing through any mounted one clears it all
      const webview = tabStore.tabs.map(tab => tab.webviewRef.current).find(Boolean)
      webview?.clearCache?.(true)
    }
    if (kinds.closed) tabStore.forgetClosedTabs()
    if (kinds.permissions) await resetAllPermissions()
    showToast(t('clear_data_done'), { type: 'success' })
    onDone()
  }

  const ranges: { key: Range; label: string }[] = [
    { key: 'hour', label: t('range_last_hour') },
    { key: 'today', label: t('range_today') },
    { key: 'week', label: t('range_last_7_days') },
    { key: 'all', label: t('range_all_time') }
  ]

  return (
    <ScrollView contentContainerStyle={styles.content}>
      <GroupedSection>
        <ChoiceRow
          label={t('clear_time_range')}
          icon="time-outline"
          value={range}
          options={ranges}
          onChange={setRange}
          isLast
        />
      </GroupedSection>

      <GroupedSection header={t('clear_what')} footer={t('clear_footer')}>
        {rows.map((r, i) => (
          <ListRow
            key={r.key}
            label={r.label}
            icon={r.icon}
            showChevron={false}
            isLast={i === rows.length - 1}
            onPress={() => setKinds(k => ({ ...k, [r.key]: !k[r.key] }))}
            accessibilityRole="checkbox"
            accessibilityState={{ checked: kinds[r.key] }}
            trailing={
              <Ionicons
                name={kinds[r.key] ? 'checkmark-circle' : 'ellipse-outline'}
                size={22}
                color={kinds[r.key] ? colors.textPrimary : colors.textTertiary}
                accessibilityLabel={kinds[r.key] ? t('selected') : t('not_selected')}
              />
            }
          />
        ))}
      </GroupedSection>

      <TouchableOpacity
        onPress={clear}
        disabled={!anySelected}
        style={[styles.button, { backgroundColor: colors.backgroundElevated, opacity: anySelected ? 1 : 0.4 }]}
        accessibilityRole="button"
        accessibilityState={{ disabled: !anySelected }}
      >
        <Text style={[styles.buttonText, { color: colors.error }]}>{t('clear_data_action')}</Text>
      </TouchableOpacity>
    </ScrollView>
  )
}

const styles = StyleSheet.create({
  content: { paddingTop: spacing.sm, paddingBottom: spacing.xxxl },
  button: {
    marginHorizontal: spacing.lg,
    marginTop: spacing.md,
    // a card-coloured button with a red label, like a destructive row on its own
    minHeight: 54,
    borderRadius: radii.xl,
    alignItems: 'center',
    justifyContent: 'center'
  },
  buttonText: { ...typography.headline }
})
