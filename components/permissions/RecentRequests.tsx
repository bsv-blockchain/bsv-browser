/**
 * "Recent requests": what apps asked this wallet for and how each was answered (the toolbox's
 * core/permissions/requestLog.ts), newest first, with All / Approved / Denied and Clear log.
 * Desktop's components/permissions/RecentRequests.tsx, as grouped rows.
 *
 * On a site's wallet access page it shows that site only (`origin`); on All app permissions
 * every site, with the site on each row. Each row reads as one sentence, e.g.
 *   "Spend 500 sats" / "peck.shop · Approved once · 2 hr. ago"
 */
import React, { useContext, useMemo, useState } from 'react'
import { Pressable, StyleSheet, Text, View } from 'react-native'
import { useTranslation } from 'react-i18next'
import { useTheme } from '@bsv/expo-wallet-toolbox/core/theme/ThemeContext'
import { radii, spacing, typography } from '@bsv/expo-wallet-toolbox/core/theme/tokens'
import { useWallet } from '@bsv/expo-wallet-toolbox/core/context/WalletContext'
import { ExchangeRateContext } from '@bsv/expo-wallet-toolbox/core/context/ExchangeRateContext'
import { formatAmount } from '@bsv/expo-wallet-toolbox/core/amountFormatHelpers'
import { GroupedSection } from '@bsv/expo-wallet-toolbox/ui/components/ui/GroupedList'
import { ListRow } from '@bsv/expo-wallet-toolbox/ui/components/ui/ListRow'
import { showAlert } from '@bsv/expo-wallet-toolbox/ui/components/ui/AlertCard'
import { showToast } from '@bsv/expo-wallet-toolbox/ui/components/ui/Toast'
import {
  LOG_FILTERS,
  clearRequestsNow,
  countByFilter,
  filterRequestLog,
  kindLabelKey,
  outcomeLabelKey,
  relativeTime,
  type LogFilter,
  type RequestLogEntry
} from '@bsv/expo-wallet-toolbox/core/permissions/requestLog'
import { useRequestLog, useNow } from '@/components/permissions/useApprovalData'

/** An amount in the wallet's display unit, as text. */
export function useSatsText() {
  const { settings } = useWallet()
  const { satoshisPerUSD, usdToFiat = {} } = useContext(ExchangeRateContext)
  const currency = settings?.currency || 'BSV'
  return (sats: number) => formatAmount(sats, currency, satoshisPerUSD, { usdToFiat })
}

/** A desktop string with a `<amount/>` slot, filled with formatted text. */
const withAmount = (text: string, amount: string) => text.replace(/<amount\s*\/>/g, amount)

export function RecentRequests({ origin, limit = 10 }: { origin?: string; limit?: number }) {
  const { t, i18n } = useTranslation()
  const { colors } = useTheme()
  const satsText = useSatsText()
  const entries = useRequestLog(origin)
  const [filter, setFilter] = useState<LogFilter>('all')
  const [expanded, setExpanded] = useState(false)
  const counts = useMemo(() => countByFilter(entries), [entries])
  const filtered = useMemo(() => filterRequestLog(entries, filter), [entries, filter])
  const shown = expanded ? filtered : filtered.slice(0, limit)
  const now = useNow()

  const filterLabel: Record<LogFilter, string> = {
    all: t('reqlog_filter_all'),
    approved: t('reqlog_filter_approved'),
    denied: t('reqlog_filter_denied')
  }

  const what = (entry: RequestLogEntry) => {
    const key = kindLabelKey(entry)
    if (key === 'reqlog_kind_spend_amount') return withAmount(t(key), satsText(entry.sats ?? 0))
    if (entry.kind === 'group' && typeof entry.sats === 'number')
      return withAmount(t('reqlog_kind_group_limit'), satsText(entry.sats))
    return t(key)
  }

  const clear = async () => {
    const choice = await showAlert({
      title: t('reqlog_clear_title'),
      message: origin ? t('reqlog_clear_body_app', { app: origin }) : t('reqlog_clear_body'),
      buttons: [
        { text: t('reqlog_cancel'), style: 'cancel', key: 'cancel' },
        { text: t('reqlog_clear_confirm'), style: 'destructive', key: 'clear' }
      ]
    })
    if (choice !== 'clear') return
    clearRequestsNow(origin)
    setFilter('all')
    setExpanded(false)
    showToast(t('reqlog_cleared'), { type: 'success' })
  }

  const header = (
    <View style={styles.header}>
      <Text style={[styles.title, { color: colors.textPrimary }]} accessibilityRole="header">
        {t('reqlog_title')}
      </Text>
      {entries.length > 0 ? (
        <Pressable onPress={() => void clear()} hitSlop={8} accessibilityRole="button" style={styles.clear}>
          <Text style={[styles.clearText, { color: colors.error }]}>{t('reqlog_clear')}</Text>
        </Pressable>
      ) : null}
    </View>
  )

  return (
    <View>
      {header}
      <Text style={[styles.intro, { color: colors.textSecondary }]}>
        {origin ? t('reqlog_intro_app') : t('reqlog_intro')}
      </Text>
      {entries.length > 0 ? (
        <View style={styles.chips} accessibilityRole="radiogroup" accessibilityLabel={t('reqlog_filters')}>
          {LOG_FILTERS.map(id => {
            const on = filter === id
            return (
              <Pressable
                key={id}
                onPress={() => {
                  setFilter(id)
                  setExpanded(false)
                }}
                style={[
                  styles.chip,
                  on
                    ? { backgroundColor: colors.fillSecondary }
                    : { borderColor: colors.hairline, borderWidth: StyleSheet.hairlineWidth }
                ]}
                accessibilityRole="radio"
                accessibilityState={{ selected: on }}
                accessibilityLabel={`${filterLabel[id]} (${counts[id]})`}
              >
                <Text style={[styles.chipText, { color: colors.textPrimary, fontWeight: on ? '600' : '500' }]}>
                  {filterLabel[id]}
                </Text>
                <Text style={[styles.chipCount, { color: colors.textSecondary }]}>{counts[id]}</Text>
              </Pressable>
            )
          })}
        </View>
      ) : null}

      <GroupedSection>
        {entries.length === 0 ? (
          <ListRow label={t('reqlog_empty_title')} subtitle={t('reqlog_empty_body')} showChevron={false} isLast />
        ) : filtered.length === 0 ? (
          <ListRow
            label={t('reqlog_filter_empty')}
            value={t('reqlog_show_everything')}
            onPress={() => setFilter('all')}
            showChevron={false}
            isLast
          />
        ) : (
          shown.map((entry, i) => {
            const parts = [
              ...(origin ? [] : [entry.origin]),
              t(outcomeLabelKey(entry)),
              ...(entry.renewal ? [t('reqlog_renewal')] : []),
              relativeTime(entry.at, now, i18n.language)
            ]
            const detail = entry.detail || entry.description
            return (
              <ListRow
                key={entry.id}
                label={what(entry)}
                subtitle={[parts.join(' · '), detail].filter(Boolean).join('\n')}
                showChevron={false}
                isLast={i === shown.length - 1 && filtered.length <= limit}
              />
            )
          })
        )}
        {filtered.length > limit ? (
          <ListRow
            label={expanded ? t('reqlog_show_less') : t('reqlog_show_all', { count: filtered.length })}
            onPress={() => setExpanded(e => !e)}
            showChevron={false}
            chevronDown={!expanded}
            isLast
          />
        ) : null}
      </GroupedSection>
    </View>
  )
}

const styles = StyleSheet.create({
  header: {
    flexDirection: 'row',
    alignItems: 'baseline',
    justifyContent: 'space-between',
    marginHorizontal: spacing.xl,
    marginBottom: spacing.xs
  },
  title: { ...typography.sectionHeader },
  clear: { minHeight: 44, justifyContent: 'center' },
  clearText: { ...typography.subhead, fontWeight: '600' },
  intro: { ...typography.footnote, marginHorizontal: spacing.xl, marginBottom: spacing.sm },
  chips: { flexDirection: 'row', flexWrap: 'wrap', gap: spacing.sm, marginHorizontal: spacing.lg, marginBottom: spacing.sm },
  chip: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    minHeight: 36,
    paddingHorizontal: spacing.md,
    borderRadius: radii.pill
  },
  chipText: { ...typography.subhead },
  chipCount: { ...typography.subhead, fontVariant: ['tabular-nums'] }
})
