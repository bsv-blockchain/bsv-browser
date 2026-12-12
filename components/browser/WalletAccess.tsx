/**
 * Security checkup → Sites with wallet access ("All app permissions" on desktop), and Site
 * settings → Wallet access: what each site was allowed in the wallet's permission sheet and
 * keeps until it expires, like Rabby's approvals or MetaMask's connected sites.
 *
 * The overall view (desktop's /dashboard/permissions): search, filters (spending, identity,
 * data, expiring), each grant's expiry and a spending limit's use this month, Renew for an
 * expired grant (through the toolbox's own approval prompt), and revoking several at once
 * (batched, 15 a call). Below: Recent requests (the request log) and Blocked apps.
 *
 * One site's view: its grants, each revocable, Verified when it is, Blocked with Unblock when
 * it is, and its recent requests.
 *
 * Reads and revokes through utils/walletGrants (the wallet's permissions manager underneath);
 * the filters and the revoke plan are in utils/appPermissions.
 */
import React, { useCallback, useEffect, useMemo, useState } from 'react'
import {
  ActivityIndicator,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
  type NativeScrollEvent,
  type NativeSyntheticEvent
} from 'react-native'
import { useTranslation } from 'react-i18next'
import { Ionicons } from '@expo/vector-icons'
import { useTheme } from '@bsv/expo-wallet-toolbox/core/theme/ThemeContext'
import { radii, spacing, typography } from '@bsv/expo-wallet-toolbox/core/theme/tokens'
import { useWallet } from '@bsv/expo-wallet-toolbox/core/context/WalletContext'
import { GroupedSection } from '@bsv/expo-wallet-toolbox/ui/components/ui/GroupedList'
import { ListRow } from '@bsv/expo-wallet-toolbox/ui/components/ui/ListRow'
import { showAlert } from '@bsv/expo-wallet-toolbox/ui/components/ui/AlertCard'
import { showToast } from '@bsv/expo-wallet-toolbox/ui/components/ui/Toast'
import { Button } from '@bsv/expo-wallet-toolbox/ui/components/ui/Button'
import { PillTabs } from '@bsv/expo-wallet-toolbox/ui/components/ui/PillTabs'
import { AppTrustBadge } from '@bsv/expo-wallet-toolbox/ui/components/ui/AppTrustBadge'
import { useSheet } from '@/context/SheetContext'
import { EmptyState } from '@/components/art/EmptyState'
import { ConnectedAppsArt } from '@/components/art/ConnectedAppsArt'
import { SiteIcon } from '@/components/browser/SiteIcon'
import { RecentRequests } from '@/components/permissions/RecentRequests'
import {
  setTrustPayLimitNow,
  trustSiteNow,
  untrustSiteNow,
  useBlockState,
  useNow,
  useTrustedSites,
  useTrustState
} from '@/components/permissions/useApprovalData'
import { SwitchRow } from '@/components/settings/SwitchRow'
import { sessionGrants } from '@bsv/expo-wallet-toolbox/core/permissions/sessionGrants'
import { autoApproveSiteLimits } from '@bsv/expo-wallet-toolbox/core/services/autoApproveSiteLimits'

import { confirmTrustAuth } from '@bsv/expo-wallet-toolbox/ui/components/ui/trustAuthGate'
import {
  TRUST_PAY_LIMITS,
  listStoredTrustNow as listStoredTrust,
  type TrustedSite
} from '@bsv/expo-wallet-toolbox/core/permissions/trustedSites'
import { BlockedAppsRow } from '@/components/permissions/BlockedAppsRow'
import {
  describeGrant,
  forgetCachedChecks,
  readWalletGrants,
  revokeGrant,
  revokeGrants,
  type GrantManager,
  type SiteGrants,
  type WalletGrant
} from '@/utils/walletGrants'
import {
  PERMISSION_FILTERS,
  canRenew,
  countByFilter,
  expiryState,
  filterSites,
  isDenied,
  planRevoke,
  relativeWhen,
  renewGrant,
  revokePlan,
  summarize,
  type PermissionFilter,
  type RenewManager
} from '@/utils/appPermissions'

/** Monthly limits offered when setting or changing a site's (desktop takes any amount) */
const SPEND_LIMIT_PRESETS = [1_000, 10_000, 100_000, 1_000_000]
/** BSV Desktop's per-site "Pay automatically" amounts */
const AUTOPAY_SITE_PRESETS = [100, 1_000, 10_000]
type SpendLimitManager = {
  ensureSpendingAuthorization(args: { originator: string; satoshis: number; reason?: string; seekPermission?: boolean }): Promise<void>
}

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

type Translate = (k: string, o?: Record<string, unknown>) => string

/** "3 permissions · Up to 10,000 sats a month" */
function siteSummary(site: SiteGrants, t: Translate, locale: string) {
  const parts = [t('wa_permission_count', { count: site.grants.length })]
  if (site.spendingLimit !== undefined) {
    parts.push(t('wa_spending_limit', { amount: site.spendingLimit.toLocaleString(locale) }))
  }
  return parts.join(' · ')
}

/** "Never expires", "Expires in 12 days", "Expired 3 days ago" (desktop's wording). */
function expiryText(grant: WalletGrant, t: Translate, locale: string, now: number): string {
  const state = expiryState(grant.expiry, now)
  if (state.state === 'never') return t('perms_never_expires')
  const when = relativeWhen(state.at, now, locale)
  return state.state === 'expired' ? t('perms_expired', { when }) : t('perms_expires', { when })
}

/** A grant's row text: its label, and the details with its expiry. */
function grantText(grant: WalletGrant, t: Translate, locale: string, now: number) {
  const label = describeGrant(grant, t, locale)
  // A spending limit has no expiry; its line already says what it allows and has used.
  const subtitle = [...label.details, ...(grant.kind === 'spending' ? [] : [expiryText(grant, t, locale, now)])].join(
    ' · '
  )
  return { title: label.title, subtitle }
}

/** A row's Renew, for an expired grant: asks again through the toolbox's own approval prompt. */
function useRenew(reload: () => void) {
  const { t } = useTranslation()
  const { managers } = useWallet()
  const [renewing, setRenewing] = useState<Set<string>>(new Set())
  const renew = async (grant: WalletGrant) => {
    const pm = managers.permissionsManager as unknown as RenewManager | undefined
    if (!pm || renewing.has(grant.id)) return
    setRenewing(current => new Set(current).add(grant.id))
    try {
      await renewGrant(pm, grant, t('perms_renew_reason'))
      showToast(t('perms_renewed'), { type: 'success' })
      reload()
    } catch (problem) {
      if (isDenied(problem)) showToast(t('perms_renew_declined'))
      else showToast(t('wa_revoke_failed'), { type: 'error' })
    } finally {
      setRenewing(current => {
        const next = new Set(current)
        next.delete(grant.id)
        return next
      })
    }
  }
  return { renew, renewing }
}

/** Route 'wallet-access': every site's grants, to review and take back. `onOpenSite` replaces the
 * sheet push, for a host outside the Browser's sheet (the wallet's /wallet-access screen);
 * `onOpenBlockedApps` likewise for Blocked apps. */
export function WalletAccessList({
  onOpenSite,
  onOpenBlockedApps,
  onScroll
}: {
  onOpenSite?: (host: string) => void
  onOpenBlockedApps?: () => void
  /** The pushed screen's header listens, to show its hairline once the list scrolls. */
  onScroll?: (e: NativeSyntheticEvent<NativeScrollEvent>) => void
} = {}) {
  const { t, i18n } = useTranslation()
  const { colors } = useTheme()
  const sheet = useSheet()
  const { pm, sites, reload } = useWalletGrants({ withSpent: true })
  const openSite = onOpenSite ?? ((host: string) => sheet.push('wallet-access-site', { host }))
  const openBlocked = onOpenBlockedApps ?? (() => sheet.push('blocked-apps'))
  const [filter, setFilter] = useState<PermissionFilter>('all')
  const [query, setQuery] = useState('')
  const [selecting, setSelecting] = useState(false)
  const [selected, setSelected] = useState<Set<string>>(new Set())
  const [progress, setProgress] = useState<{ done: number; total: number } | null>(null)
  const { renew, renewing } = useRenew(reload)
  const now = useNow()
  const locale = i18n.language
  const trustedCount = useTrustedSites().length
  const [, setSessionTick] = useState(0)

  const all = Array.isArray(sites) ? sites : []
  const shown = useMemo(
    () =>
      filterSites(all, filter, query, now, grant => {
        const text = grantText(grant, t, locale, now)
        return `${text.title} ${text.subtitle}`
      }),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [sites, filter, query, locale]
  )
  const counts = useMemo(() => countByFilter(all, now), [sites]) // eslint-disable-line react-hooks/exhaustive-deps
  const summary = useMemo(() => summarize(all, now), [sites]) // eslint-disable-line react-hooks/exhaustive-deps
  const shownGrants = shown.flatMap(site => site.grants.map(grant => ({ host: site.host, grant })))
  const chosen = shownGrants.filter(({ grant }) => selected.has(grant.id))

  const filterLabel: Record<PermissionFilter, string> = {
    all: t('perms_filter_all'),
    spending: t('perms_filter_spending'),
    identity: t('perms_filter_identity'),
    data: t('perms_filter_data'),
    expiring: t('perms_filter_expiring')
  }

  const toggle = (id: string) =>
    setSelected(current => {
      const next = new Set(current)
      if (next.has(id)) next.delete(id)
      else next.add(id)
      return next
    })

  const revokeChosen = async () => {
    if (!pm || progress || chosen.length === 0) return
    const many = chosen.length > 1
    const choice = await showAlert({
      title: many ? t('perms_revoke_title_many') : t('perms_revoke_title_one'),
      message: `${t('perms_revoke_body')} ${
        new Set(chosen.map(c => c.host)).size > 1 ? t('perms_revoke_cost_many') : t('perms_revoke_cost_one')
      }`,
      buttons: [
        { text: t('cancel'), style: 'cancel', key: 'cancel' },
        { text: t('perms_revoke_selected'), style: 'destructive', key: 'revoke' }
      ]
    })
    if (choice !== 'revoke') return
    const plan = planRevoke(chosen)
    setProgress({ done: 0, total: plan.total })
    const result = await revokePlan(pm, plan, (done, total) => setProgress({ done, total }))
    forgetCachedChecks(pm)
    setProgress(null)
    setSelected(current => new Set([...current].filter(id => !result.revoked.has(id))))
    if (!result.failed.length) {
      showToast(plan.total === 1 ? t('perms_revoked_one') : t('perms_revoked_many', { n: plan.total }), {
        type: 'success'
      })
      setSelecting(false)
    } else {
      showToast(t('perms_revoke_partial', { failed: result.failed.length, total: plan.total }), { type: 'error' })
    }
    reload()
  }

  /** One grant's Revoke, straight from its row (desktop's per-row button). */
  const revokeRow = async (host: string, grant: WalletGrant) => {
    if (!pm || progress) return
    const choice = await showAlert({
      title: t('perms_revoke_title_one'),
      message: `${t('perms_revoke_body')} ${t('perms_revoke_cost_one')}`,
      buttons: [
        { text: t('cancel'), style: 'cancel', key: 'cancel' },
        { text: t('wa_revoke'), style: 'destructive', key: 'revoke' }
      ]
    })
    if (choice !== 'revoke') return
    setProgress({ done: 0, total: 1 })
    try {
      await revokeGrant(pm, grant)
      showToast(t('perms_revoked_one'), { type: 'success' })
    } catch {
      showToast(t('wa_revoke_failed'), { type: 'error' })
    } finally {
      setProgress(null)
      reload()
    }
  }

  // Sites approved for this session only: nothing saved in the wallet, so the list above can't
  // show them; listed with End now (desktop's "This session")
  const sessionHosts = [...sessionGrants.hosts()].sort()

  if (sites === null) return <Loading />

  const blockedRow = (
    <GroupedSection>
      <BlockedAppsRow onPress={openBlocked} />
    </GroupedSection>
  )

  return (
    <ScrollView
      contentContainerStyle={styles.content}
      showsVerticalScrollIndicator={false}
      keyboardShouldPersistTaps="handled"
      onScroll={onScroll}
      scrollEventThrottle={16}
    >
      <TrustedSitesSection onOpenSite={openSite} />
      {sessionHosts.length > 0 ? (
        <View style={styles.trustSection}>
          <GroupedSection header={t('wa_group_session')} footer={t('wa_session_footer')}>
            {sessionHosts.map((host, i) => (
              <ListRow
                key={host}
                label={host}
                subtitle={t('wa_session_row_sub')}
                leading={<SiteIcon url={`https://${host}`} size={28} />}
                showChevron={false}
                isLast={i === sessionHosts.length - 1}
                onPress={() => openSite(host)}
                trailing={
                  <Button
                    label={t('wa_end_now')}
                    variant="secondary"
                    size="small"
                    onPress={() => {
                      sessionGrants.forgetHost(host)
                      setSessionTick(x => x + 1)
                    }}
                    accessibilityLabel={`${t('wa_end_now')}, ${host}`}
                  />
                }
              />
            ))}
          </GroupedSection>
        </View>
      ) : null}
      {sites === 'error' ? (
        <ReadError onRetry={reload} />
      ) : all.length === 0 ? (
        trustedCount > 0 || sessionHosts.length > 0 ? null : (
          <EmptyState art={<ConnectedAppsArt />} title={t('wa_empty_title')} body={t('wa_empty_body')} />
        )
      ) : (
        <>
          <Text style={[styles.summary, { color: colors.textSecondary }]}>
            {[
              t('perms_summary', { permissions: summary.permissions, apps: summary.apps }),
              ...(summary.expiringSoon ? [t('perms_summary_soon', { n: summary.expiringSoon })] : [])
            ].join(' · ')}
          </Text>

          {/* search + Select / Done */}
          <View style={styles.toolsRow}>
            <View style={[styles.search, { backgroundColor: colors.fillTertiary }]}>
              <Ionicons name="search" size={15} color={colors.textSecondary} />
              <TextInput
                value={query}
                onChangeText={setQuery}
                placeholder={t('perms_search')}
                placeholderTextColor={colors.textSecondary}
                style={[styles.searchInput, { color: colors.textPrimary }]}
                autoCapitalize="none"
                autoCorrect={false}
                clearButtonMode="while-editing"
                accessibilityLabel={t('perms_search')}
              />
            </View>
            <Pressable
              onPress={() => {
                setSelecting(s => !s)
                setSelected(new Set())
              }}
              style={styles.toolButton}
              accessibilityRole="button"
            >
              <Text style={[styles.toolText, { color: colors.info }]}>{selecting ? t('done') : t('perms_select')}</Text>
            </Pressable>
          </View>

          {/* filters */}
          <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.chips}>
            <PillTabs
              tabs={PERMISSION_FILTERS.map(id => ({ key: id, label: filterLabel[id], count: counts[id] }))}
              value={filter}
              onChange={setFilter}
              accessibilityLabel={t('perms_filters')}
            />
          </ScrollView>

          {selecting ? (
            <View style={styles.selectBar}>
              <Text style={[styles.selectCount, { color: colors.textSecondary }]} accessibilityLiveRegion="polite">
                {progress
                  ? t('perms_revoke_progress', { done: progress.done, total: progress.total })
                  : t('perms_selected', { n: chosen.length })}
              </Text>
              <Button
                label={chosen.length === shownGrants.length && chosen.length > 0 ? t('perms_clear_selection') : t('perms_select_all')}
                variant="plain"
                size="small"
                disabled={!!progress || shownGrants.length === 0}
                onPress={() =>
                  setSelected(
                    chosen.length === shownGrants.length ? new Set() : new Set(shownGrants.map(({ grant }) => grant.id))
                  )
                }
              />
              <Button
                label={t('perms_revoke_selected')}
                variant="destructive"
                size="small"
                loading={!!progress}
                disabled={chosen.length === 0}
                onPress={() => void revokeChosen()}
              />
            </View>
          ) : null}

          {shown.length === 0 ? (
            <GroupedSection>
              <ListRow
                label={query.trim() ? t('perms_no_match') : t('perms_filter_empty')}
                subtitle={query.trim() ? t('perms_no_match_body') : undefined}
                value={t('perms_show_all')}
                onPress={() => {
                  setQuery('')
                  setFilter('all')
                }}
                showChevron={false}
                isLast
              />
            </GroupedSection>
          ) : (
            (['signin', 'spend'] as const).map(section => {
              const inSection = shown
                .map(site => ({
                  ...site,
                  grants: site.grants.filter(g => (section === 'spend') === (g.kind === 'spending'))
                }))
                .filter(site => site.grants.length > 0)
              if (inSection.length === 0) return null
              return (
                <View key={section}>
                  <Text style={[styles.sectionTitle, { color: colors.textSecondary }]} accessibilityRole="header">
                    {section === 'spend' ? t('wa_section_spending') : t('wa_section_signed_in')}
                  </Text>
                  {inSection.map(site => (
                    <GroupedSection key={site.host}>
                      <ListRow
                        label={site.displayHost}
                        subtitle={siteSummary(all.find(s => s.host === site.host) ?? site, t, locale)}
                        trailing={
                          <View style={styles.siteTrailing}>
                            <AppTrustBadge originator={site.host} />
                            <SiteIcon url={`https://${site.host}`} size={28} />
                          </View>
                        }
                        onPress={() => openSite(site.host)}
                      />
                      {site.grants.map((grant, i) => {
                        const text = grantText(grant, t, locale, now)
                        const on = selected.has(grant.id)
                        const renewable = canRenew(grant, now)
                        return (
                          <ListRow
                            key={grant.id}
                            label={text.title}
                            subtitle={text.subtitle}
                            showChevron={false}
                            isLast={i === site.grants.length - 1}
                            onPress={selecting ? () => toggle(grant.id) : undefined}
                            accessibilityRole={selecting ? 'checkbox' : undefined}
                            accessibilityState={selecting ? { checked: on } : undefined}
                            trailing={
                              selecting ? (
                                <Ionicons
                                  name={on ? 'checkmark-circle' : 'ellipse-outline'}
                                  size={24}
                                  color={on ? colors.info : colors.textTertiary}
                                />
                              ) : renewable ? (
                                <Button
                                  label={renewing.has(grant.id) ? t('perms_renewing') : t('perms_renew')}
                                  variant="secondary"
                                  size="small"
                                  icon="refresh"
                                  disabled={renewing.has(grant.id)}
                                  onPress={() => void renew(grant)}
                                  accessibilityLabel={t('perms_renew_for', { what: text.title, app: site.displayHost })}
                                />
                              ) : (
                                <Button
                                  label={t('wa_revoke')}
                                  variant="secondary"
                                  size="small"
                                  disabled={!!progress}
                                  onPress={() => void revokeRow(site.host, grant)}
                                  accessibilityLabel={`${t('wa_revoke')}, ${text.title}, ${site.displayHost}`}
                                />
                              )
                            }
                          />
                        )
                      })}
                    </GroupedSection>
                  ))}
                </View>
              )
            })
          )}
          <Text style={[styles.footer, { color: colors.textTertiary }]}>{t('wa_list_footer')}</Text>
        </>
      )}

      <View style={styles.section}>
        <RecentRequests />
      </View>

      <View style={styles.section}>{blockedRow}</View>
    </ScrollView>
  )
}

/** Blocked: what it means, and Unblock. For a site's wallet access page and Site settings. */
export function BlockedNotice({ host }: { host: string }) {
  const { t } = useTranslation()
  const { colors } = useTheme()
  const { blocked, unblock } = useBlockState(host)
  if (!blocked) return null
  return (
    <View style={[styles.notice, { backgroundColor: colors.fillTertiary }]} accessibilityRole="summary">
      <Ionicons name="hand-left-outline" size={18} color={colors.textPrimary} style={styles.noticeIcon} />
      <View style={styles.noticeText}>
        <Text style={[styles.noticeTitle, { color: colors.textPrimary }]}>{t('prompts_blocked_toast', { site: host })}</Text>
        <Text style={[styles.noticeBody, { color: colors.textSecondary }]}>{t('prompts_blocked_apps_hint')}</Text>
      </View>
      <Button
        label={t('prompts_unblock')}
        variant="secondary"
        size="small"
        onPress={unblock}
        accessibilityLabel={`${t('prompts_unblock')}, ${host}`}
      />
    </View>
  )
}

/** How long a trust lasts, and how much it pays, as one line. */
function trustSummary(site: TrustedSite, t: Translate, locale: string): string {
  const until =
    site.expiresAt === null
      ? isSessionTrust(site)
        ? t('trust_until_session')
        : t('trust_until_off')
      : t('trust_until_date', { date: new Date(site.expiresAt).toLocaleDateString(locale, { dateStyle: 'medium' }) })
  const pays = site.payLimit > 0 ? t('trust_pays_up_to', { amount: `${site.payLimit.toLocaleString(locale)} sats` }) : t('trust_pays_ask')
  return `${until} · ${pays}`
}

/** A trust held in memory only ("This session") isn't in the stored list. */
const isSessionTrust = (site: TrustedSite) => !listStoredTrust().some(s => s.origin === site.origin)

/** Sign-ins: the sites that approve everything, above the per-permission list. */
function TrustedSitesSection({ onOpenSite }: { onOpenSite: (host: string) => void }) {
  const { t, i18n } = useTranslation()
  const sites = useTrustedSites()
  if (sites.length === 0) return null
  return (
    <View style={styles.trustSection}>
      <GroupedSection header={t('trust_section_title')} footer={t('trust_section_footer')}>
        {sites.map((site, i) => (
          <ListRow
            key={site.origin}
            label={site.origin}
            subtitle={trustSummary(site, t, i18n.language)}
            leading={<SiteIcon url={`https://${site.origin}`} size={28} />}
            onPress={() => onOpenSite(site.origin)}
            isLast={i === sites.length - 1}
          />
        ))}
      </GroupedSection>
    </View>
  )
}

/** A site's page: "Approve everything from this site", its duration and payment limit. */
function TrustControl({ host }: { host: string }) {
  const { t, i18n } = useTranslation()
  const { colors } = useTheme()
  const trust = useTrustState(host)
  const { blocked } = useBlockState(host)
  if (blocked) return null
  const turnOn = async () => {
    if (!(await confirmTrustAuth({ originator: host }))) return
    trustSiteNow(host, 'always')
  }
  const turnOff = () => {
    const before = trust
    untrustSiteNow(host)
    showToast(t('trust_off_toast', { site: host }), {
      action: before
        ? {
            label: t('undo'),
            onPress: () => {
              trustSiteNow(before.origin, before.expiresAt === null ? (isSessionTrust(before) ? 'session' : 'always') : '30d', before.payLimit)
            }
          }
        : undefined
    })
  }
  return (
    <View style={styles.trustSection}>
      <GroupedSection footer={trust ? trustSummary(trust, t, i18n.language) : t('trust_switch_footer')}>
        <SwitchRow
          label={t('trust_switch')}
          icon="checkmark-done-outline"
          value={!!trust}
          onChange={on => (on ? void turnOn() : turnOff())}
          isLast={!trust}
        />
        {trust ? (
          <View style={styles.trustLimits}>
            <Text style={[styles.trustLimitsLabel, { color: colors.textSecondary }]}>{t('trust_pay_label')}</Text>
            <PillTabs
              fill
              tabs={[0, ...TRUST_PAY_LIMITS].map(n => ({
                key: String(n),
                label: n === 0 ? t('trust_pay_never') : n.toLocaleString(i18n.language)
              }))}
              value={String(trust.payLimit)}
              onChange={key => setTrustPayLimitNow(host, Number(key))}
              accessibilityLabel={t('trust_pay_label')}
            />
          </View>
        ) : null}
      </GroupedSection>
    </View>
  )
}

/** Block a site from its page, so it can't ask for anything (Undo, and Unblock above, undo it). */
function BlockSiteRow({ host }: { host: string }) {
  const { t } = useTranslation()
  const { blocked, block, unblock } = useBlockState(host)
  if (blocked) return null
  return (
    <GroupedSection footer={t('wa_block_site_footer')}>
      <ListRow
        label={t('wa_block_site')}
        icon="hand-left-outline"
        destructive
        showChevron={false}
        onPress={() => {
          void block()
          showToast(t('prompts_blocked_toast', { site: host }), {
            action: { label: t('undo'), onPress: unblock }
          })
        }}
        isLast
      />
    </GroupedSection>
  )
}

/** Route 'wallet-access-site': one site's grants, each revocable, and its recent requests.
 * `onEmptied` runs after "Revoke all" succeeds (the router steps back). */
export function WalletAccessSite({
  host,
  onEmptied,
  onScroll
}: {
  host: string
  onEmptied?: () => void
  onScroll?: (e: NativeSyntheticEvent<NativeScrollEvent>) => void
}) {
  const { t, i18n } = useTranslation()
  const { colors } = useTheme()
  const { pm, sites, reload } = useWalletGrants({ host, withSpent: true })
  const [busy, setBusy] = useState(false)
  const { renew, renewing } = useRenew(reload)
  const [, setSessionTick] = useState(0)
  const trusted = !!useTrustState(host)
  const now = useNow()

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
  const locale = i18n.language

  const revokeOne = async (grant: WalletGrant) => {
    if (!pm || busy) return
    const label = describeGrant(grant, t, locale)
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
      title: t('wa_disconnect_title', { site: name }),
      message: t('wa_disconnect_body'),
      buttons: [
        { text: t('cancel'), style: 'cancel', key: 'cancel' },
        { text: t('wa_disconnect_confirm'), style: 'destructive', key: 'revoke' }
      ]
    })
    if (choice !== 'revoke') return
    setBusy(true)
    try {
      // Disconnect (desktop's): this session's approvals, "Approve everything" and the site's own
      // auto-pay amount go too, then every saved grant
      sessionGrants.forgetHost(host)
      untrustSiteNow(host)
      autoApproveSiteLimits.clear(host)
      setSessionTick(x => x + 1)
      const plan = planRevoke((site?.grants ?? []).map(grant => ({ host: site?.host ?? host, grant })))
      const result = plan.total ? await revokePlan(pm, plan) : { failed: [] as unknown[] }
      forgetCachedChecks(pm)
      if (!result.failed.length) {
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

  const grantRow = (grant: WalletGrant, isLast = false) => {
    const text = grantText(grant, t, locale, now)
    const renewable = canRenew(grant, now)
    return (
      <ListRow
        key={grant.id}
        label={text.title}
        subtitle={text.subtitle}
        showChevron={false}
        isLast={isLast}
        trailing={
          <View style={styles.rowActions}>
            {renewable ? (
              <Button
                label={renewing.has(grant.id) ? t('perms_renewing') : t('perms_renew')}
                variant="secondary"
                size="small"
                disabled={renewing.has(grant.id) || busy}
                onPress={() => void renew(grant)}
                accessibilityLabel={t('perms_renew_for', { what: text.title, app: name })}
              />
            ) : null}
            <Button
              label={t('wa_revoke')}
              variant="destructive"
              size="small"
              disabled={busy}
              onPress={() => void revokeOne(grant)}
              accessibilityLabel={`${t('wa_revoke')}, ${text.title}`}
            />
          </View>
        }
      />
    )
  }

  const hasGrants = !!site && site.grants.length > 0
  const inSession = sessionGrants.hosts().has(host.replace(/^www\./, ''))
  const spendingGrants = (site?.grants ?? []).filter(g => g.kind === 'spending')
  const limitNow = spendingGrants.reduce((m, g) => Math.max(m, g.token.authorizedAmount ?? 0), 0)

  /** Set or change the site's monthly spending limit (desktop's "Save limit"), confirmed in the wallet's own sheet. */
  const changeLimit = async () => {
    if (!pm || busy) return
    const choice = await showAlert({
      title: t('wa_limit_title', { site: name }),
      message: t('wa_limit_body'),
      buttons: [
        ...SPEND_LIMIT_PRESETS.map(n => ({ text: t('wa_limit_amount', { amount: n.toLocaleString(locale) }), key: String(n) })),
        { text: t('cancel'), style: 'cancel' as const, key: 'cancel' }
      ]
    })
    const satoshis = Number(choice)
    if (!Number.isFinite(satoshis) || satoshis <= 0) return
    setBusy(true)
    try {
      // a lower limit replaces the current one: revoke it first, then ask for the new amount
      if (limitNow > satoshis && spendingGrants.length) await revokeGrants(pm, spendingGrants)
      await (pm as unknown as SpendLimitManager).ensureSpendingAuthorization({
        originator: host,
        satoshis,
        reason: t('wa_limit_reason'),
        seekPermission: true
      })
      forgetCachedChecks(pm)
    } catch {
      showToast(t('wa_limit_failed'), { type: 'error' })
    } finally {
      setBusy(false)
      reload()
    }
  }

  /** The site's own "Pay automatically" amount (desktop's AutoPaySiteControl presets). */
  const payAutoNow = autoApproveSiteLimits.get(host)
  const payAutoLabel =
    payAutoNow === undefined ? t('wa_autopay_default') : payAutoNow === 0 ? t('wa_autopay_ask') : t('wa_limit_amount', { amount: payAutoNow.toLocaleString(locale) })
  const changePayAuto = async () => {
    const choice = await showAlert({
      title: t('autopay_site_label'),
      message: t('autopay_site_hint'),
      buttons: [
        { text: t('wa_autopay_default'), key: 'default' },
        { text: t('wa_autopay_ask'), key: '0' },
        ...AUTOPAY_SITE_PRESETS.map(n => ({ text: t('wa_limit_amount', { amount: n.toLocaleString(locale) }), key: String(n) })),
        { text: t('cancel'), style: 'cancel' as const, key: 'cancel' }
      ]
    })
    if (!choice || choice === 'cancel') return
    autoApproveSiteLimits.set(host, choice === 'default' ? undefined : Number(choice))
    setSessionTick(x => x + 1)
  }

  return (
    <ScrollView
      contentContainerStyle={styles.content}
      showsVerticalScrollIndicator={false}
      onScroll={onScroll}
      scrollEventThrottle={16}
    >
      <View style={styles.header}>
        <SiteIcon url={`https://${host}`} size={40} />
        <View style={styles.headerText}>
          <View style={styles.hostRow}>
            <Text style={[styles.host, { color: colors.textPrimary }]} accessibilityRole="header" numberOfLines={1}>
              {name}
            </Text>
            <AppTrustBadge originator={host} />
          </View>
          <Text style={[styles.intro, { color: colors.textSecondary }]}>{t('wa_site_intro')}</Text>
        </View>
      </View>

      <BlockedNotice host={host} />

      <TrustControl host={host} />

      {/* This session's approvals (not saved in the wallet): End now */}
      {inSession ? (
        <GroupedSection header={t('wa_group_session')}>
          <ListRow
            label={t('wa_session_row')}
            subtitle={t('wa_session_row_sub')}
            icon="time-outline"
            showChevron={false}
            isLast
            trailing={
              <Button
                label={t('wa_end_now')}
                variant="secondary"
                size="small"
                onPress={() => {
                  sessionGrants.forgetHost(host)
                  setSessionTick(x => x + 1)
                }}
              />
            }
          />
        </GroupedSection>
      ) : null}

      {/* Spending: the monthly limit (set or change it) and Pay automatically */}
      <GroupedSection header={t('wa_group_spending')} footer={t('autopay_site_hint')}>
        {spendingGrants.map(grant => grantRow(grant))}
        <ListRow
          label={spendingGrants.length ? t('wa_limit_change') : t('wa_limit_set')}
          subtitle={spendingGrants.length ? undefined : t('wa_limit_none')}
          icon="wallet-outline"
          onPress={() => void changeLimit()}
        />
        <ListRow
          label={t('autopay_site_label')}
          value={payAutoLabel}
          icon="flash-outline"
          onPress={() => void changePayAuto()}
          isLast
        />
      </GroupedSection>

      {hasGrants || inSession || trusted ? (
        <>
          {(['protocol', 'basket', 'certificate'] as const).map(kind => {
            const list = (site?.grants ?? []).filter(g => g.kind === kind)
            if (list.length === 0) return null
            return (
              <GroupedSection key={kind} header={t(`wa_group_${kind}`)}>
                {list.map((grant, i) => grantRow(grant, i === list.length - 1))}
              </GroupedSection>
            )
          })}

          <View style={styles.revokeAll}>
            <Button
              label={t('wa_disconnect', { site: name })}
              variant="destructive"
              icon="log-out-outline"
              fullWidth
              loading={busy}
              onPress={() => void revokeAll()}
            />
            <Text style={[styles.revokeAllFooter, { color: colors.textTertiary }]}>{t('wa_disconnect_footer')}</Text>
          </View>
        </>
      ) : (
        <GroupedSection>
          <ListRow
            label={t('wa_site_empty_title')}
            subtitle={t('wa_site_empty_body', { site: name })}
            showChevron={false}
            isLast
          />
        </GroupedSection>
      )}

      <View style={styles.section}>
        <RecentRequests origin={host} limit={5} />
      </View>

      <View style={styles.section}>
        <BlockSiteRow host={host} />
      </View>
    </ScrollView>
  )
}

const styles = StyleSheet.create({
  content: { paddingTop: spacing.sm, paddingBottom: spacing.xxxl },
  trustSection: { marginBottom: spacing.md },
  sectionTitle: { ...typography.footnote, fontWeight: '600', marginHorizontal: spacing.xl, marginTop: spacing.md, marginBottom: spacing.xs, textTransform: 'uppercase' },
  trustLimits: { paddingHorizontal: spacing.lg, paddingVertical: spacing.md, gap: spacing.sm },
  trustLimitsLabel: { ...typography.footnote },
  center: { paddingVertical: spacing.xxl, alignItems: 'center' },
  section: { marginTop: spacing.xl },
  summary: { ...typography.footnote, marginHorizontal: spacing.xl, marginBottom: spacing.xs },
  toolsRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.sm,
    marginHorizontal: spacing.lg,
    marginTop: spacing.sm,
    marginBottom: spacing.sm
  },
  search: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.sm,
    paddingHorizontal: spacing.md,
    minHeight: 44,
    borderRadius: radii.md
  },
  searchInput: { flex: 1, fontSize: 15, paddingVertical: 6 },
  toolButton: { minHeight: 44, justifyContent: 'center', paddingHorizontal: spacing.xs },
  toolText: { ...typography.subhead, fontWeight: '600' },
  chips: { paddingHorizontal: spacing.lg, paddingBottom: spacing.md },
  selectBar: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.sm,
    marginHorizontal: spacing.lg,
    marginBottom: spacing.md
  },
  selectCount: { ...typography.footnote, flex: 1 },
  siteTrailing: { flexDirection: 'row', alignItems: 'center', gap: spacing.sm },
  footer: { ...typography.footnote, marginHorizontal: spacing.xl, marginTop: -spacing.sm },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.md,
    marginHorizontal: spacing.xl,
    marginBottom: spacing.md
  },
  headerText: { flex: 1, gap: 2 },
  hostRow: { flexDirection: 'row', alignItems: 'center', gap: spacing.sm },
  host: { ...typography.title3, fontWeight: '700', flexShrink: 1 },
  intro: { ...typography.footnote },
  rowActions: { flexDirection: 'row', alignItems: 'center', gap: spacing.sm },
  notice: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.md,
    marginHorizontal: spacing.lg,
    marginBottom: spacing.lg,
    padding: spacing.md,
    borderRadius: radii.lg
  },
  noticeIcon: { alignSelf: 'flex-start', marginTop: 2 },
  noticeText: { flex: 1, gap: 2 },
  noticeTitle: { ...typography.subhead, fontWeight: '600' },
  noticeBody: { ...typography.footnote },
  revokeAll: { marginHorizontal: spacing.lg, gap: spacing.sm },
  revokeAllFooter: { ...typography.footnote, paddingHorizontal: spacing.xl }
})
