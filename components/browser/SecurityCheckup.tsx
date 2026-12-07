/**
 * Settings → Security → Security checkup: one place that says what is and
 * isn't protected, like 1Password's Watchtower or Bitwarden's reports. Every
 * row reads state the app already keeps (the backup attestation, the app lock,
 * the auto-pay limit, vault key coverage, the encrypted cloud backup, sites
 * holding standing wallet grants) and links to where it's changed.
 */
import React, { useEffect, useState } from 'react'
import { ScrollView, StyleSheet, Text, View } from 'react-native'
import { observer } from 'mobx-react-lite'
import { useTranslation } from 'react-i18next'
import { router } from 'expo-router'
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
import { useSheet } from '@/context/SheetContext'
import securityStore from '@/stores/securityStore'
import { useGrantManager } from '@/components/browser/WalletAccess'
import { readWalletGrants } from '@/utils/walletGrants'
import { relativeTime } from '@/utils/relativeTime'

type Status = 'ok' | 'review' | 'info'

/** 'loading' until read. */
type BackupState = BackupAttestation | 'missing' | 'loading'

function StatusIcon({ status }: { status: Status }) {
  const { colors } = useTheme()
  if (status === 'info') return null
  return status === 'ok' ? (
    <Ionicons name="checkmark-circle" size={22} color={colors.success} />
  ) : (
    <Ionicons name="alert-circle" size={22} color={colors.warning} />
  )
}

/**
 * Vault key coverage: whether every key can open every deposit. Its own
 * component so the vault scan only runs when a vault is enrolled; it reports
 * its status up for the summary count.
 */
function VaultCoverageRow({ onStatus, onPress }: { onStatus: (status: Status) => void; onPress: () => void }) {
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

  let status: Status = 'info'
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
      subtitle =
        keys === null ? t('checkup_vault_covered') : t('checkup_vault_keys_covered', { count: keys })
    }
  }

  useEffect(() => {
    onStatus(status)
  }, [status, onStatus])

  return (
    <ListRow
      label={t('checkup_vault')}
      subtitle={subtitle}
      icon="safe-square-outline"
      iconFamily="material-community"
      onPress={onPress}
      trailing={<StatusIcon status={status} />}
    />
  )
}

function SecurityCheckupBase() {
  const { t, i18n } = useTranslation()
  const { colors } = useTheme()
  const sheet = useSheet()
  const { managers, adminOriginator, walletBuilt, selectedNetwork, getBackupPseudonym, activeProfile } = useWallet()
  const { hasVaultMeta } = useVault()
  const grantManager = useGrantManager()
  const [backup, setBackup] = useState<BackupState>('loading')
  const [autoPay, setAutoPay] = useState<number | null>(null)
  const [vaultStatus, setVaultStatus] = useState<Status>('info')
  /** null while reading or when no backup server is configured (row hidden). */
  const [cloud, setCloud] = useState<BackupUploadState | null>(null)
  /** Sites holding standing wallet grants; null until read. */
  const [grantSites, setGrantSites] = useState<number | null>(null)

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
      sites => {
        if (!cancelled) setGrantSites(sites.length)
      },
      () => {}
    )
    return () => {
      cancelled = true
    }
  }, [grantManager])

  const leaveTo = (path: string) => {
    sheet.close()
    router.push(path as never)
  }

  const toggleAppLock = async () => {
    if (securityStore.appLockEnabled) return
    const result = await securityStore.enableAppLock(t('app_lock_enable_prompt'))
    if (result === 'unavailable') showToast(t('private_lock_unavailable'), { type: 'error' })
  }

  const backupStatus: Status = backup === 'loading' ? 'info' : backup === 'missing' ? 'review' : 'ok'
  // Cloud backup is an opt-out, not a weakness: only "on and uploaded" scores.
  const cloudStatus: Status = cloud?.enabled && cloud.uploaded ? 'ok' : 'info'
  const showVault = hasWallet && hasVaultMeta
  const showCloud = hasWallet && cloud !== null
  const checks: Status[] = [
    ...(hasWallet ? [backupStatus] : []),
    ...(showVault ? [vaultStatus] : []),
    ...(showCloud ? [cloudStatus] : []),
    securityStore.appLockEnabled ? 'ok' : 'review',
    securityStore.hideInAppSwitcher ? 'ok' : 'review'
  ]
  const toReview = checks.filter(s => s === 'review').length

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
    <ScrollView contentContainerStyle={styles.content}>
      <View style={styles.summary} accessibilityRole="summary">
        <Ionicons
          name={toReview === 0 ? 'shield-checkmark' : 'shield-half'}
          size={44}
          color={toReview === 0 ? colors.success : colors.warning}
        />
        <Text style={[styles.summaryTitle, { color: colors.textPrimary }]}>
          {toReview === 0 ? t('checkup_all_good') : t('checkup_to_review', { count: toReview })}
        </Text>
        <Text style={[styles.summaryBody, { color: colors.textSecondary }]}>{t('checkup_intro')}</Text>
      </View>

      {hasWallet ? (
        <GroupedSection header={t('wallet')}>
          <ListRow
            label={t('checkup_backup')}
            subtitle={backupSubtitle}
            icon="key-outline"
            onPress={backup === 'missing' ? () => leaveTo('/auth/mnemonic?flow=backup') : undefined}
            showChevron={backup === 'missing'}
            trailing={<StatusIcon status={backupStatus} />}
          />
          {showVault ? <VaultCoverageRow onStatus={setVaultStatus} onPress={() => leaveTo('/vault')} /> : null}
          {showCloud ? (
            <ListRow
              label={t('checkup_cloud')}
              subtitle={cloudSubtitle}
              icon="cloud-upload-outline"
              onPress={() => leaveTo('/wallet-config')}
              trailing={<StatusIcon status={cloudStatus} />}
            />
          ) : null}
          <ListRow
            label={t('checkup_auto_pay')}
            subtitle={
              autoPay === null
                ? undefined
                : autoPay > 0
                  ? t('checkup_auto_pay_on', { amount: autoPay.toLocaleString(i18n.language) })
                  : t('checkup_auto_pay_off')
            }
            icon="flash-outline"
            onPress={() => leaveTo('/wallet-config')}
          />
          <ListRow
            label={t('checkup_wallet_access')}
            subtitle={
              grantSites === null
                ? undefined
                : grantSites === 0
                  ? t('checkup_wallet_access_none')
                  : t('checkup_wallet_access_count', { count: grantSites })
            }
            icon="wallet-outline"
            onPress={() => sheet.push('wallet-access')}
          />
          <ListRow
            label={t('checkup_connected_apps')}
            subtitle={t('checkup_connected_apps_subtitle')}
            icon="link-outline"
            onPress={() => leaveTo('/connections')}
            isLast
          />
        </GroupedSection>
      ) : null}

      <GroupedSection header={t('settings_security_section')}>
        <ListRow
          label={t('app_lock')}
          subtitle={securityStore.appLockEnabled ? t('checkup_app_lock_on') : t('checkup_app_lock_off')}
          icon="finger-print-outline"
          onPress={securityStore.appLockEnabled ? undefined : () => void toggleAppLock()}
          showChevron={false}
          trailing={<StatusIcon status={securityStore.appLockEnabled ? 'ok' : 'review'} />}
        />
        <ListRow
          label={t('hide_in_app_switcher')}
          subtitle={securityStore.hideInAppSwitcher ? t('checkup_switcher_on') : t('checkup_switcher_off')}
          icon="apps-outline"
          onPress={securityStore.hideInAppSwitcher ? undefined : () => securityStore.setHideInAppSwitcher(true)}
          showChevron={false}
          trailing={<StatusIcon status={securityStore.hideInAppSwitcher ? 'ok' : 'review'} />}
        />
        <ListRow
          label={t('site_permissions')}
          subtitle={t('site_permissions_subtitle')}
          icon="shield-checkmark-outline"
          onPress={() => sheet.push('permissions')}
          isLast
        />
      </GroupedSection>
    </ScrollView>
  )
}

export const SecurityCheckup = observer(SecurityCheckupBase)

const styles = StyleSheet.create({
  content: { paddingBottom: spacing.xxl },
  summary: { alignItems: 'center', paddingHorizontal: spacing.xl, paddingTop: spacing.lg, paddingBottom: spacing.xl, gap: spacing.sm },
  summaryTitle: { ...typography.title3, textAlign: 'center' },
  summaryBody: { ...typography.subhead, textAlign: 'center' }
})
