/**
 * The security check-up, in one place: the top of the wallet's Settings tab and the
 * Browser's "Security check-up" sheet both render this.
 *
 * Desktop's design (pages/Dashboard/Settings/index.tsx → SecurityCheckup): a header
 * "Security check-up" with "{{done}} of {{total}} done", a status line with a shield (the
 * one thing to do next, or "Your wallet is protected"), then a card of rows, each with its
 * status on the right and its fix one tap away.
 *
 * Every row reads state the app already keeps (the backup attestation, vault key coverage,
 * the encrypted cloud backup, the app lock and app-switcher cover, the auto-pay limit,
 * sites holding standing wallet grants). Where each fix lives differs by host, so the host
 * passes how to get there.
 */
import React, { useCallback, useEffect, useState } from 'react'
import { Pressable, StyleSheet, Text, View } from 'react-native'
import { observer } from 'mobx-react-lite'
import { useTranslation } from 'react-i18next'
import { Ionicons } from '@expo/vector-icons'
import AsyncStorage from '@react-native-async-storage/async-storage'
import { useTheme } from '@bsv/expo-wallet-toolbox/core/theme/ThemeContext'
import { spacing, typography } from '@bsv/expo-wallet-toolbox/core/theme/tokens'
import { useWallet } from '@bsv/expo-wallet-toolbox/core/context/WalletContext'
import { profileScopedKey } from '@bsv/expo-wallet-toolbox/core/profiles/profileStore'
import { AUTO_APPROVE_STORAGE_KEY, DEFAULT_AUTO_APPROVE_THRESHOLD } from '@bsv/expo-wallet-toolbox/core/constants'
import {
  readBackupAttestation,
  type BackupAttestation
} from '@bsv/expo-wallet-toolbox/core/services/vault/backupAttestation'
import { GroupedSection } from '@bsv/expo-wallet-toolbox/ui/components/ui/GroupedList'
import { ListRow } from '@bsv/expo-wallet-toolbox/ui/components/ui/ListRow'
import { showToast } from '@bsv/expo-wallet-toolbox/ui/components/ui/Toast'
import { useVault } from '@bsv/expo-wallet-toolbox/core/context/VaultContext'
import { useVaultCoverage } from '@bsv/expo-wallet-toolbox/ui/hooks/useVaultCoverage'
import { vaultStore } from '@bsv/expo-wallet-toolbox/core/services/vault/vaultStore'
import { getBackupUrl } from '@bsv/expo-wallet-toolbox/core/toolboxConfig'
import { getBackupUploadState, type BackupUploadState } from '@bsv/expo-wallet-toolbox/core/backup/status'
import securityStore from '@/stores/securityStore'
import { SwitchRow } from '@/components/settings/SwitchRow'
import { useSecurityControls } from '@/components/settings/useSecurityControls'
import { useGrantManager } from '@/components/browser/WalletAccess'
import { readWalletGrants, siteKey, type SiteGrants } from '@/utils/walletGrants'
import { lastUsedIndex, reviewApps, type AppsReview } from '@/utils/appPermissions'
import { listRequestsNow } from '@bsv/expo-wallet-toolbox/core/permissions/requestLog'
import { relativeTime } from '@/utils/relativeTime'
import { securityOverview, type Check, type CheckId, type CheckStatus } from '@/utils/securityCheckup'
import { backupCheckDue } from '@/utils/backupCheck'
import { onAutoPayChange, readAutoPay } from '@/components/wallet/settings/autoPay'

/** 'loading' until read. */
type BackupState = BackupAttestation | 'missing' | 'loading'

export interface SecurityCheckupCardProps {
  /** Go to an app route ('/auth/mnemonic?flow=backup', '/vault', '/connections', …). */
  onNavigate: (path: string) => void
  /** Open "Sites with wallet access". */
  onOpenWalletAccess: () => void
  /** Where the auto-pay limit is changed. */
  onOpenAutoPay: () => void
  /** Where the encrypted cloud backup is switched. */
  onOpenCloudBackup: () => void
  /** Open the Browser's site permissions. Without it the row is left out (a wallet-only host). */
  onOpenSitePermissions?: () => void
}

/** The status on a row's right: what's done in quiet ink, what's left as its action, in warning. */
function StatusValue({ status, ok, todo }: { status: CheckStatus; ok: string; todo: string }) {
  const { colors } = useTheme()
  if (status === 'info') return null
  return (
    <Text style={[styles.value, { color: status === 'ok' ? colors.textSecondary : colors.warning }]} numberOfLines={1}>
      {status === 'ok' ? ok : todo}
    </Text>
  )
}

/**
 * Vault key coverage: whether every key can open every deposit. Its own component so the
 * vault scan only runs when a vault is enrolled; it reports its status up for the count.
 */
function VaultCoverageRow({ onStatus, onPress }: { onStatus: (status: CheckStatus) => void; onPress: () => void }) {
  const { t } = useTranslation()
  const { coverage } = useVaultCoverage()
  const [keys, setKeys] = useState<number | null>(null)

  useEffect(() => {
    let alive = true
    vaultStore
      .getMeta()
      .then(meta => {
        if (alive) setKeys(meta ? meta.keys.length : null)
      })
      .catch(() => {})
    return () => {
      alive = false
    }
  }, [coverage])

  let status: CheckStatus = 'info'
  let subtitle: string | undefined
  if (coverage) {
    const missing = coverage.missingKeys.length
    if (missing > 0) {
      status = 'review'
      subtitle = t('checkup_vault_missing', { count: missing })
    } else if (coverage.unreachableOutputs > 0 || coverage.removedKeyOutputs > 0) {
      status = 'review'
      subtitle = t('checkup_vault_attention')
    } else {
      status = 'ok'
      subtitle = keys === null ? t('checkup_vault_covered') : t('checkup_vault_keys_covered', { count: keys })
    }
  }

  useEffect(() => {
    onStatus(status)
  }, [status, onStatus])

  // Not counted until its coverage is known, so not shown either: the count matches the rows.
  if (status === 'info') return null

  return (
    <ListRow
      subtitleLines={1}
      label={t('checkup_vault')}
      subtitle={subtitle}
      icon="safe-square-outline"
      iconFamily="material-community"
      onPress={onPress}
      trailing={<StatusValue status={status} ok={t('sec_value_done')} todo={t('sec_value_review')} />}
    />
  )
}

function SecurityCheckupCardBase({
  onNavigate,
  onOpenWalletAccess,
  onOpenAutoPay,
  onOpenCloudBackup,
  onOpenSitePermissions
}: SecurityCheckupCardProps) {
  const { t, i18n } = useTranslation()
  const { setAppLock } = useSecurityControls()
  const { colors } = useTheme()
  const { managers, adminOriginator, walletBuilt, selectedNetwork, getBackupPseudonym, activeProfile, profilesSupported } =
    useWallet()
  const { hasVaultMeta } = useVault()
  const grantManager = useGrantManager()
  const [backup, setBackup] = useState<BackupState>('loading')
  const [autoPay, setAutoPay] = useState<number | null>(null)
  const [vaultStatus, setVaultStatus] = useState<CheckStatus>('info')
  /** null while reading or when no backup server is configured (row hidden). */
  const [cloud, setCloud] = useState<BackupUploadState | null>(null)
  /** Sites holding standing wallet grants; null until read. */
  const [grantSites, setGrantSites] = useState<number | null>(null)
  /** Desktop's two app rows: unused spending limits, apps that can see who you are; null until read. */
  const [apps, setApps] = useState<AppsReview | null>(null)

  // No wallet yet: nothing to back up, so the wallet rows are hidden.
  const hasWallet = walletBuilt && !!managers.permissionsManager

  useEffect(() => {
    const wallet = managers.permissionsManager
    if (!walletBuilt || !wallet) return
    let cancelled = false
    ;(async () => {
      const attestation = await readBackupAttestation(wallet as never, adminOriginator)
      let limit: number | null = null
      try {
        const stored = await AsyncStorage.getItem(profileScopedKey(AUTO_APPROVE_STORAGE_KEY))
        limit = stored !== null ? Number(stored) || 0 : DEFAULT_AUTO_APPROVE_THRESHOLD
      } catch {}
      if (cancelled) return
      setBackup(attestation ?? 'missing')
      setAutoPay(limit)
    })()
    return () => {
      cancelled = true
    }
  }, [walletBuilt, managers.permissionsManager, adminOriginator])
  // chosen from the list (components/wallet/settings/autoPay): show the new amount
  useEffect(
    () =>
      onAutoPayChange(() => {
        void readAutoPay().then(setAutoPay)
      }),
    []
  )

  useEffect(() => {
    if (!walletBuilt) return
    let hasServer = false
    try {
      hasServer = getBackupUrl() !== ''
    } catch {}
    if (!hasServer) return
    let cancelled = false
    getBackupUploadState(selectedNetwork, getBackupPseudonym(selectedNetwork) ?? '', activeProfile)
      .then(state => {
        if (!cancelled) setCloud(state)
      })
      .catch(() => {})
    return () => {
      cancelled = true
    }
  }, [walletBuilt, selectedNetwork, getBackupPseudonym, activeProfile])

  useEffect(() => {
    if (!grantManager) return
    let cancelled = false
    readWalletGrants(grantManager).then(
      async sites => {
        if (cancelled) return
        setGrantSites(sites.length)
        const review = await reviewSites(sites)
        if (!cancelled) setApps(review)
      },
      () => {}
    )
    return () => {
      cancelled = true
    }
  }, [grantManager])

  const turnOnAppLock = useCallback(async () => {
    if (securityStore.appLockEnabled) return
    const result = await securityStore.enableAppLock(t('app_lock_enable_prompt'))
    if (result === 'unavailable') showToast(t('private_lock_unavailable'), { type: 'error' })
  }, [t])

  const backupStatus: CheckStatus = backup === 'loading' ? 'info' : backup === 'missing' ? 'review' : 'ok'
  // Desktop's yearly "Check your backup": once there's a backup of a recovery phrase to check.
  const showBackupCheck = hasWallet && profilesSupported && backup !== 'loading' && backup !== 'missing'
  const backupCheckStatus: CheckStatus = showBackupCheck && backupCheckDue(backup.at) ? 'review' : 'ok'
  const staleStatus: CheckStatus = apps === null ? 'info' : apps.staleSpending === 0 ? 'ok' : 'review'
  const showApps = hasWallet && apps !== null
  // Cloud backup is an opt-out, not a weakness: only "on and uploaded" scores.
  const cloudStatus: CheckStatus = cloud?.enabled && cloud.uploaded ? 'ok' : 'info'
  const appLockStatus: CheckStatus = securityStore.appLockEnabled ? 'ok' : 'review'
  const switcherStatus: CheckStatus = securityStore.hideInAppSwitcher ? 'ok' : 'review'
  const showVault = hasWallet && hasVaultMeta
  const showCloud = hasWallet && cloud !== null
  const checks: Check[] = [
    ...(hasWallet ? [{ id: 'backup' as const, status: backupStatus }] : []),
    ...(showBackupCheck ? [{ id: 'backup-check' as const, status: backupCheckStatus }] : []),
    ...(showVault ? [{ id: 'vault' as const, status: vaultStatus }] : []),
    { id: 'app-lock', status: appLockStatus },
    { id: 'switcher', status: switcherStatus },
    // Desktop's "Unused spending limits": counted once the sites are read.
    ...(showApps ? [{ id: 'stale-spending' as const, status: staleStatus }] : [])
  ]
  const overview = securityOverview(checks)
  const left = overview.total - overview.done

  /** What the next step does, so the status line is a shortcut to it. */
  const fixes: Record<CheckId, (() => void) | undefined> = {
    backup: () => onNavigate('/auth/mnemonic?flow=backup'),
    'backup-check': () => onNavigate('/backup-check'),
    vault: () => onNavigate('/vault'),
    'app-lock': () => void turnOnAppLock(),
    switcher: () => securityStore.setHideInAppSwitcher(true),
    cloud: onOpenCloudBackup,
    'stale-spending': onOpenWalletAccess,
    'identity-apps': onOpenWalletAccess
  }
  const nextBody: Record<CheckId, string> = {
    backup: t('checkup_backup_missing'),
    'backup-check': t('sec_check_due'),
    vault: t('checkup_vault_attention'),
    'app-lock': t('checkup_app_lock_off'),
    switcher: t('checkup_switcher_off'),
    cloud: t('checkup_cloud_off'),
    'stale-spending': t('sec_status_stale_body'),
    'identity-apps': t('sec_item_identity_title')
  }
  const statusTitle =
    overview.next === null
      ? t('settings_v2_status_done')
      : left === 1
        ? t('settings_v2_status_one')
        : t('settings_v2_status_many', { count: left })
  // Under "N things to do": the next check by its row's name, on one line ("Next: App lock").
  // The full explanation stays for a screen reader.
  const nextLabel: Record<CheckId, string> = {
    backup: t('checkup_backup'),
    'backup-check': t('sec_check_title'),
    vault: t('checkup_vault'),
    'app-lock': t('app_lock'),
    switcher: t('hide_in_app_switcher'),
    cloud: t('checkup_cloud'),
    'stale-spending': t('sec_item_stale_title'),
    'identity-apps': t('sec_item_identity_title')
  }
  const statusBody = overview.next === null ? t('checkup_intro') : t('sec_next_step', { step: nextLabel[overview.next] })
  const statusExplained = overview.next === null ? statusBody : nextBody[overview.next]
  const nextFix = overview.next ? fixes[overview.next] : undefined
  const allDone = overview.next === null

  const backupWhen =
    backup === 'loading' || backup === 'missing'
      ? ''
      : relativeTime(backup.at, i18n.language) ||
        new Date(backup.at).toLocaleDateString(i18n.language, { dateStyle: 'medium' })

  const backupSubtitle =
    backup === 'loading'
      ? undefined
      : backup === 'missing'
        ? t('checkup_backup_missing')
        : (() => {
            const when = relativeTime(backup.at, i18n.language)
            return when
              ? t('checkup_backup_ago', { when })
              : t('checkup_backup_done', {
                  date: new Date(backup.at).toLocaleDateString(i18n.language, { dateStyle: 'medium' })
                })
          })()

  const cloudSubtitle = !cloud
    ? undefined
    : !cloud.enabled
      ? t('checkup_cloud_off')
      : cloud.uploaded
        ? t('checkup_cloud_on')
        : t('checkup_cloud_pending')

  return (
    <View accessibilityRole="summary">
      <View style={styles.head}>
        <Text style={[styles.headTitle, { color: colors.textPrimary }]} accessibilityRole="header">
          {t('checkup_title')}
        </Text>
        {overview.total > 0 ? (
          <Text style={[styles.headProgress, { color: colors.textSecondary }]}>
            {t('sec_overview_progress', { done: overview.done, total: overview.total })}
          </Text>
        ) : null}
      </View>

      <Pressable
        onPress={nextFix}
        disabled={!nextFix}
        style={styles.status}
        accessibilityRole={nextFix ? 'button' : undefined}
        accessibilityLabel={`${statusTitle}. ${statusExplained}`}
      >
        <Ionicons
          name={allDone ? 'shield-checkmark-outline' : 'warning-outline'}
          size={22}
          color={allDone ? colors.success : colors.warning}
          style={styles.statusIcon}
        />
        <View style={styles.statusText}>
          <Text style={[styles.statusTitle, { color: colors.textPrimary }]}>{statusTitle}</Text>
          <Text style={[styles.statusBody, { color: colors.textSecondary }]} numberOfLines={allDone ? undefined : 1}>
            {statusBody}
          </Text>
        </View>
      </Pressable>

      {/* The check-up's own card: one row per counted check, so "N of M done" counts exactly the
          rows it sits over (desktop's SecurityCheckup). A row whose state is still being read
          waits rather than showing uncounted. */}
      <GroupedSection>
        {hasWallet && backup !== 'loading' ? (
          <ListRow
            subtitleLines={1}
            label={t('checkup_backup')}
            subtitle={backupSubtitle}
            icon="key-outline"
            onPress={backup === 'missing' ? fixes.backup : undefined}
            showChevron={false}
            trailing={<StatusValue status={backupStatus} ok={t('sec_value_done')} todo={t('sec_value_back_up')} />}
          />
        ) : null}
        {showBackupCheck ? (
          <ListRow
            subtitleLines={1}
            label={t('sec_check_title')}
            subtitle={
              backupCheckStatus === 'review'
                ? t('sec_item_check_due', { when: backupWhen })
                : t('sec_item_check_ok', { when: backupWhen })
            }
            icon="shield-checkmark-outline"
            onPress={fixes['backup-check']}
            trailing={
              <StatusValue status={backupCheckStatus} ok={t('sec_value_up_to_date')} todo={t('sec_value_check_now')} />
            }
          />
        ) : null}
        {showVault ? <VaultCoverageRow onStatus={setVaultStatus} onPress={() => onNavigate('/vault')} /> : null}
        <SwitchRow
          subtitleLines={1}
          label={t('app_lock')}
          subtitle={securityStore.appLockEnabled ? t('checkup_app_lock_on') : t('checkup_app_lock_off')}
          icon="finger-print-outline"
          value={securityStore.appLockEnabled}
          onChange={v => void setAppLock(v)}
        />
        <SwitchRow
          subtitleLines={1}
          label={t('hide_in_app_switcher')}
          subtitle={securityStore.hideInAppSwitcher ? t('checkup_switcher_on') : t('checkup_switcher_off')}
          icon="apps-outline"
          value={securityStore.hideInAppSwitcher}
          onChange={v => securityStore.setHideInAppSwitcher(v)}
          isLast={!showApps}
        />
        {showApps ? (
          <ListRow
            subtitleLines={1}
            label={t('sec_item_stale_title')}
            subtitle={
              apps.staleSpending === 0
                ? t('sec_item_stale_none')
                : apps.staleSpending === 1
                  ? t('sec_item_stale_one')
                  : t('sec_item_stale_many', { count: apps.staleSpending })
            }
            icon="hourglass-outline"
            onPress={onOpenWalletAccess}
            trailing={<StatusValue status={staleStatus} ok={t('sec_value_done')} todo={t('sec_value_review')} />}
            isLast
          />
        ) : null}
      </GroupedSection>

      {/* Worth knowing, never scored: the cloud backup (an opt-out), automatic payments and who
          holds wallet access. Their own card, so they don't read as checks left to do. */}
      {showCloud || hasWallet || onOpenSitePermissions ? (
        <GroupedSection>
          {showCloud ? (
            <ListRow
              subtitleLines={1}
              label={t('checkup_cloud')}
              subtitle={cloudSubtitle}
              icon="cloud-upload-outline"
              onPress={onOpenCloudBackup}
              trailing={<StatusValue status={cloudStatus} ok={t('sec_value_on')} todo={t('sec_value_turn_on')} />}
              isLast={!hasWallet && !onOpenSitePermissions}
            />
          ) : null}
          {hasWallet ? (
            <ListRow
              subtitleLines={1}
              label={t('checkup_auto_pay')}
              subtitle={
                autoPay === null
                  ? undefined
                  : autoPay > 0
                    ? t('checkup_auto_pay_on', { amount: autoPay.toLocaleString(i18n.language) })
                    : t('checkup_auto_pay_off')
              }
              icon="flash-outline"
              onPress={onOpenAutoPay}
            />
          ) : null}
          {hasWallet ? (
            <ListRow
              subtitleLines={1}
              label={t('checkup_wallet_access')}
              subtitle={
                grantSites === null
                  ? undefined
                  : grantSites === 0
                    ? t('checkup_wallet_access_none')
                    : t('checkup_wallet_access_count', { count: grantSites })
              }
              icon="wallet-outline"
              onPress={onOpenWalletAccess}
              isLast={!onOpenSitePermissions && !showApps}
            />
          ) : null}
          {/* Desktop's "Apps that can see who you are": worth a look, often on purpose, never scored. */}
          {showApps ? (
            <ListRow
              subtitleLines={1}
              label={t('sec_item_identity_title')}
              subtitle={
                apps.identity === 0
                  ? t('sec_item_identity_none')
                  : apps.identity === 1
                    ? t('sec_item_identity_one')
                    : t('sec_item_identity_many', { count: apps.identity })
              }
              icon="id-card-outline"
              onPress={onOpenWalletAccess}
              isLast={!onOpenSitePermissions}
              trailing={
                <Text style={[styles.value, { color: colors.textSecondary }]} numberOfLines={1}>
                  {apps.identity === 0 ? t('sec_value_none') : t('sec_value_review')}
                </Text>
              }
            />
          ) : null}
          {onOpenSitePermissions ? (
            <ListRow
              subtitleLines={1}
              label={t('site_permissions')}
              subtitle={t('site_permissions_subtitle')}
              icon="shield-checkmark-outline"
              onPress={onOpenSitePermissions}
              isLast
            />
          ) : null}
        </GroupedSection>
      ) : null}
    </View>
  )
}

export const SecurityCheckupCard = observer(SecurityCheckupCardBase)

/**
 * Desktop's app review: sites with a spending limit not used for three months (no request in
 * the request log, no visit in the browser's history), and sites that can see your identity.
 */
async function reviewSites(sites: SiteGrants[]): Promise<AppsReview> {
  let visits: { url: string; timestamp: number }[] = []
  try {
    const raw = await AsyncStorage.getItem('history')
    const parsed = raw ? JSON.parse(raw) : []
    if (Array.isArray(parsed)) visits = parsed.filter(v => v && typeof v.url === 'string')
  } catch {}
  const index = lastUsedIndex(listRequestsNow(), visits, siteKey)
  return reviewApps(sites, host => index.get(host))
}

const styles = StyleSheet.create({
  // Lined up with the cards' inner edge, like desktop's px 0.5 inside the page column.
  head: {
    flexDirection: 'row',
    alignItems: 'baseline',
    justifyContent: 'space-between',
    gap: spacing.lg,
    paddingHorizontal: spacing.lg + spacing.xs,
    marginBottom: spacing.sm
  },
  headTitle: { ...typography.sectionHeader },
  headProgress: { ...typography.footnote },
  status: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: spacing.md,
    paddingHorizontal: spacing.lg + spacing.xs,
    marginBottom: spacing.md
  },
  statusIcon: { marginTop: 1 },
  statusText: { flex: 1, gap: 2 },
  statusTitle: { ...typography.subhead, fontWeight: '600' },
  statusBody: { ...typography.footnote },
  value: { ...typography.subhead, fontWeight: '600', maxWidth: 140 }
})
