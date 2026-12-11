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
import { StyleSheet, Text, View } from 'react-native'
import { useTranslation } from 'react-i18next'
import { useTheme } from '@bsv/expo-wallet-toolbox/core/theme/ThemeContext'
import { spacing, typography } from '@bsv/expo-wallet-toolbox/core/theme/tokens'
import { useWallet } from '@bsv/expo-wallet-toolbox/core/context/WalletContext'
import { ExchangeRateContext } from '@bsv/expo-wallet-toolbox/core/context/ExchangeRateContext'
import { formatAmount } from '@bsv/expo-wallet-toolbox/core/amountFormatHelpers'
import { GroupedSection } from '@bsv/expo-wallet-toolbox/ui/components/ui/GroupedList'
import { ListRow } from '@bsv/expo-wallet-toolbox/ui/components/ui/ListRow'
import { PillTabs } from '@bsv/expo-wallet-toolbox/ui/components/ui/PillTabs'
import {
  LOG_FILTERS,
  countByFilter,
  filterRequestLog,
  kindLabelKey,
  outcomeLabelKey,
  relativeTime,
  type LogFilter,
  type RequestLogEntry
} from '@bsv/expo-wallet-toolbox/core/permissions/requestLog'
import { useRequestLog, useNow } from '@/components/permissions/useApprovalData'
import { SiteIcon } from '@/components/browser/SiteIcon'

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
  // Approved or Denied, side by side across the width (no All: the two together are everything)
  const [filter, setFilter] = useState<LogFilter>('approved')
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

  const header = (
    <View style={styles.header}>
      <Text style={[styles.title, { color: colors.textPrimary }]} accessibilityRole="header">
        {t('reqlog_title')}
      </Text>
    </View>
  )

  return (
    <View>
      {header}
      {entries.length > 0 ? (
        <View style={styles.chips}>
          <PillTabs
            fill
            tabs={LOG_FILTERS.filter(id => id !== 'all').map(id => ({ key: id, label: filterLabel[id], count: counts[id] }))}
            value={filter}
            onChange={id => {
              setFilter(id)
              setExpanded(false)
            }}
            accessibilityLabel={t('reqlog_filters')}
          />
        </View>
      ) : null}

      <GroupedSection>
        {entries.length === 0 ? (
          <ListRow label={t('reqlog_empty_title')} subtitle={t('reqlog_empty_body')} showChevron={false} isLast />
        ) : filtered.length === 0 ? (
          <ListRow label={t('reqlog_filter_empty')} showChevron={false} isLast />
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
                // which site asked, at a glance (the per-site page already says)
                leading={origin ? undefined : <SiteIcon url={`https://${entry.origin}`} size={28} />}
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
  chips: { paddingHorizontal: spacing.lg, paddingBottom: spacing.sm }
})
