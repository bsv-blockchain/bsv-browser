/**
 * Security checkup → Sites with wallet access, and Site settings → Wallet
 * access: what each site was allowed "Always for this site" in the wallet's
 * permission sheet, and keeps until it expires — like Rabby's approvals or
 * MetaMask's connected sites. Each grant can be revoked on its own, or every
 * grant for a site at once; the site then has to ask again.
 *
 * Reads and revokes through utils/walletGrants (the wallet's permissions
 * manager underneath).
 */
import React, { useCallback, useEffect, useState } from 'react'
import { ActivityIndicator, ScrollView, StyleSheet, Text, View } from 'react-native'
import { useTranslation } from 'react-i18next'
import { useTheme } from '@bsv/expo-wallet-toolbox/core/theme/ThemeContext'
import { spacing, typography } from '@bsv/expo-wallet-toolbox/core/theme/tokens'
import { useWallet } from '@bsv/expo-wallet-toolbox/core/context/WalletContext'
import { GroupedSection } from '@bsv/expo-wallet-toolbox/ui/components/ui/GroupedList'
import { ListRow } from '@bsv/expo-wallet-toolbox/ui/components/ui/ListRow'
import { showAlert } from '@bsv/expo-wallet-toolbox/ui/components/ui/AlertCard'
import { showToast } from '@bsv/expo-wallet-toolbox/ui/components/ui/Toast'
import { Button } from '@bsv/expo-wallet-toolbox/ui/components/ui/Button'
import { useSheet } from '@/context/SheetContext'
import { EmptyState } from '@/components/art/EmptyState'
import { ConnectionsArt } from '@/components/art/ConnectionsArt'
import { SiteIcon } from '@/components/browser/SiteIcon'
import {
  describeGrant,
  formatExpiry,
  readWalletGrants,
  revokeGrant,
  revokeGrants,
  type GrantManager,
  type SiteGrants,
  type WalletGrant
} from '@/utils/walletGrants'

/** null while reading; 'error' when the wallet couldn't be read. */
type Loaded = SiteGrants[] | null | 'error'

/** The wallet's permissions manager as utils/walletGrants sees it, if built. */
export function useGrantManager(): GrantManager | undefined {
  const { managers, walletBuilt } = useWallet()
  const pm: GrantManager | undefined = managers.permissionsManager
  return walletBuilt ? pm : undefined
}

/** Standing grants, all sites or one; `reload` re-reads. */
export function useWalletGrants(opts: { host?: string; withSpent?: boolean } = {}) {
  const pm = useGrantManager()
  const [sites, setSites] = useState<Loaded>(null)
  const [version, setVersion] = useState(0)
  const { host, withSpent } = opts

  useEffect(() => {
    if (!pm) return
    let alive = true
    readWalletGrants(pm, { host, withSpent }).then(
      next => {
        if (alive) setSites(next)
      },
      () => {
        if (alive) setSites('error')
      }
    )
    return () => {
      alive = false
    }
  }, [pm, host, withSpent, version])

  const reload = useCallback(() => setVersion(v => v + 1), [])
  // no wallet yet: nothing granted
  return { pm, sites: pm ? sites : ([] as SiteGrants[]), reload }
}

function Loading() {
  const { colors } = useTheme()
  return (
    <View style={styles.center}>
      <ActivityIndicator color={colors.textSecondary} />
    </View>
  )
}

function ReadError({ onRetry }: { onRetry: () => void }) {
  const { t } = useTranslation()
  return (
    <GroupedSection>
      <ListRow label={t('wa_read_failed')} icon="refresh-outline" onPress={onRetry} showChevron={false} isLast />
    </GroupedSection>
  )
}

/** "3 permissions · Up to 10,000 sats a month" */
function siteSummary(site: SiteGrants, t: (k: string, o?: Record<string, unknown>) => string, locale: string) {
  const parts = [t('wa_permission_count', { count: site.grants.length })]
  if (site.spendingLimit !== undefined) {
    parts.push(t('wa_spending_limit', { amount: site.spendingLimit.toLocaleString(locale) }))
  }
  return parts.join(' · ')
}

/** Route 'wallet-access': every site with standing grants. `onOpenSite` replaces the sheet
 * push, for a host outside the Browser's sheet (the wallet's /wallet-access screen). */
export function WalletAccessList({ onOpenSite }: { onOpenSite?: (host: string) => void } = {}) {
  const { t, i18n } = useTranslation()
  const sheet = useSheet()
  const { sites, reload } = useWalletGrants()
  const openSite = onOpenSite ?? ((host: string) => sheet.push('wallet-access-site', { host }))

  if (sites === null) return <Loading />
  if (sites === 'error') {
    return (
      <ScrollView contentContainerStyle={styles.content}>
        <ReadError onRetry={reload} />
      </ScrollView>
    )
  }
  if (sites.length === 0) {
    return <EmptyState art={<ConnectionsArt />} title={t('wa_empty_title')} body={t('wa_empty_body')} />
  }

  return (
    <ScrollView contentContainerStyle={styles.content} showsVerticalScrollIndicator={false}>
      <GroupedSection footer={t('wa_list_footer')}>
        {sites.map((site, i) => (
          <ListRow
            key={site.host}
            label={site.displayHost}
            subtitle={siteSummary(site, t, i18n.language)}
            trailing={<SiteIcon url={`https://${site.host}`} size={28} />}
            onPress={() => openSite(site.host)}
            isLast={i === sites.length - 1}
          />
        ))}
      </GroupedSection>
    </ScrollView>
  )
}

/** Route 'wallet-access-site': one site's grants, each revocable. `onEmptied`
 * runs after "Revoke all" succeeds (the router steps back). */
export function WalletAccessSite({ host, onEmptied }: { host: string; onEmptied?: () => void }) {
  const { t, i18n } = useTranslation()
  const { colors } = useTheme()
  const { pm, sites, reload } = useWalletGrants({ host, withSpent: true })
  const [busy, setBusy] = useState(false)

  if (sites === null) return <Loading />
  if (sites === 'error') {
    return (
      <ScrollView contentContainerStyle={styles.content}>
        <ReadError onRetry={reload} />
      </ScrollView>
    )
  }
  const site = sites[0]
  const name = site?.displayHost ?? host

  if (!site || site.grants.length === 0) {
    return <EmptyState art={<ConnectionsArt />} title={t('wa_site_empty_title')} body={t('wa_site_empty_body', { site: name })} />
  }

  const revokeOne = async (grant: WalletGrant) => {
    if (!pm || busy) return
    const label = describeGrant(grant, t, i18n.language)
    const choice = await showAlert({
      title: t('wa_revoke_title'),
      message: t('wa_revoke_body', { grant: label.title, site: name }),
      buttons: [
        { text: t('cancel'), style: 'cancel', key: 'cancel' },
        { text: t('wa_revoke'), style: 'destructive', key: 'revoke' }
      ]
    })
    if (choice !== 'revoke') return
    setBusy(true)
    try {
      await revokeGrant(pm, grant)
      showToast(t('wa_revoked'), { type: 'success' })
    } catch {
      showToast(t('wa_revoke_failed'), { type: 'error' })
    } finally {
      setBusy(false)
      reload()
    }
  }

  const revokeAll = async () => {
    if (!pm || busy) return
    const choice = await showAlert({
      title: t('wa_revoke_all_title', { site: name }),
      message: t('wa_revoke_all_body'),
      buttons: [
        { text: t('cancel'), style: 'cancel', key: 'cancel' },
        { text: t('wa_revoke_all'), style: 'destructive', key: 'revoke' }
      ]
    })
    if (choice !== 'revoke') return
    setBusy(true)
    try {
      const revoked = await revokeGrants(pm, site.grants)
      if (revoked === site.grants.length) {
        showToast(t('wa_revoked_all', { site: name }), { type: 'success' })
        onEmptied?.()
      } else {
        showToast(t('wa_revoke_partial'), { type: 'error' })
      }
    } catch {
      showToast(t('wa_revoke_failed'), { type: 'error' })
    } finally {
      setBusy(false)
      reload()
    }
  }

  return (
    <ScrollView contentContainerStyle={styles.content} showsVerticalScrollIndicator={false}>
      <View style={styles.header}>
        <SiteIcon url={`https://${site.host}`} size={40} />
        <View style={styles.headerText}>
          <Text style={[styles.host, { color: colors.textPrimary }]} accessibilityRole="header" numberOfLines={1}>
            {name}
          </Text>
          <Text style={[styles.intro, { color: colors.textSecondary }]}>{t('wa_site_intro')}</Text>
        </View>
      </View>

      <GroupedSection>
        {site.grants.map((grant, i) => {
          const label = describeGrant(grant, t, i18n.language)
          const subtitle = [...label.details, formatExpiry(grant.expiry, t, i18n.language)].join(' · ')
          return (
            <ListRow
              key={grant.id}
              label={label.title}
              subtitle={subtitle}
              showChevron={false}
              isLast={i === site.grants.length - 1}
              trailing={
                <Button
                  label={t('wa_revoke')}
                  variant="destructive"
                  size="small"
                  disabled={busy}
                  onPress={() => void revokeOne(grant)}
                  accessibilityLabel={`${t('wa_revoke')}, ${label.title}`}
                />
              }
            />
          )
        })}
      </GroupedSection>

      <View style={styles.revokeAll}>
        <Button
          label={t('wa_revoke_all')}
          variant="destructive"
          icon="trash-outline"
          fullWidth
          loading={busy}
          onPress={() => void revokeAll()}
        />
        <Text style={[styles.revokeAllFooter, { color: colors.textTertiary }]}>{t('wa_revoke_all_footer')}</Text>
      </View>
    </ScrollView>
  )
}

const styles = StyleSheet.create({
  content: { paddingTop: spacing.sm, paddingBottom: spacing.xxxl },
  center: { paddingVertical: spacing.xxl, alignItems: 'center' },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.md,
    marginHorizontal: spacing.xl,
    marginBottom: spacing.md
  },
  headerText: { flex: 1, gap: 2 },
  host: { ...typography.title3, fontWeight: '700' },
  intro: { ...typography.footnote },
  revokeAll: { marginHorizontal: spacing.lg, gap: spacing.sm },
  revokeAllFooter: { ...typography.footnote, paddingHorizontal: spacing.xl }
})
