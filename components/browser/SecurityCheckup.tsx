/**
 * Settings → Security → Security checkup: one place that says what is and
 * isn't protected, like 1Password's Watchtower or Bitwarden's reports. Every
 * row reads state the app already keeps (the backup attestation, the app lock,
 * the auto-pay limit) and links to where it's changed.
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
import { useSheet } from '@/context/SheetContext'
import securityStore from '@/stores/securityStore'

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

function SecurityCheckupBase() {
  const { t, i18n } = useTranslation()
  const { colors } = useTheme()
  const sheet = useSheet()
  const { managers, adminOriginator, walletBuilt } = useWallet()
  const [backup, setBackup] = useState<BackupState>('loading')
  const [autoPay, setAutoPay] = useState<number | null>(null)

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
  const checks: Status[] = [
    ...(hasWallet ? [backupStatus] : []),
    securityStore.appLockEnabled ? 'ok' : 'review',
    securityStore.hideInAppSwitcher ? 'ok' : 'review'
  ]
  const toReview = checks.filter(s => s === 'review').length

  const backupSubtitle =
    backup === 'loading'
      ? undefined
      : backup === 'missing'
        ? t('checkup_backup_missing')
        : t('checkup_backup_done', {
            date: new Date(backup.at).toLocaleDateString(i18n.language, { dateStyle: 'medium' })
          })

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
