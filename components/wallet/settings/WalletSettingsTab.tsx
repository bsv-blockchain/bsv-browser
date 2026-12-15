/**
 * The wallet's Settings tab (app/wallet/settings.tsx), structured like desktop's
 * Settings / Wallet settings (pages/Dashboard/Settings, pages/Dashboard/WalletSettings):
 *
 *   Security check-up  "N of M done", the next step, a row per check (shared with the
 *                      Browser's check-up sheet: components/settings/SecurityCheckupCard)
 *   Wallet             profile, backup and recovery, your Identifier, trust network,
 *                      connected apps, sites with wallet access
 *   Payments           display currency, automatic payments
 *   Advanced           network, wallet diagnosis, wallet data files, and everything
 *                      else on the existing /wallet-config screen
 *   App settings       one row: the app's settings sheet (components/browser/BrowserSettings)
 *
 * This profile's settings only. App-wide ones (app lock, Face ID for payments, hide in app
 * switcher, logs) are the same for every profile, so they live in the app's settings sheet.
 * Later work adds its rows to these sections (approval controls, backup checks); keep
 * each section's rows in its own block below.
 */
import React, { useEffect, useMemo, useState } from 'react'
import { ActivityIndicator, ScrollView, StyleSheet, Text, TextInput, View } from 'react-native'
import { observer } from 'mobx-react-lite'
import { router } from 'expo-router'
import { Ionicons } from '@expo/vector-icons'
import { useTranslation } from 'react-i18next'
import { useSafeAreaInsets } from 'react-native-safe-area-context'
import { useTheme } from '@bsv/expo-wallet-toolbox/core/theme/ThemeContext'
import { radii, spacing, typography } from '@bsv/expo-wallet-toolbox/core/theme/tokens'
import { useWallet } from '@bsv/expo-wallet-toolbox/core/context/WalletContext'
import { DISPLAY_CURRENCY_OPTIONS } from '@bsv/expo-wallet-toolbox/core/displayCurrencies'
import { NETWORKS } from '@bsv/expo-wallet-toolbox/core/networks'
import type { AppChain } from '@bsv/expo-wallet-toolbox/core/networks'
import { profileLabel } from '@bsv/expo-wallet-toolbox/core/profiles/profileLabel'
import { GroupedSection } from '@bsv/expo-wallet-toolbox/ui/components/ui/GroupedList'
import { ListRow } from '@bsv/expo-wallet-toolbox/ui/components/ui/ListRow'
import { ChoiceRow } from '@bsv/expo-wallet-toolbox/ui/components/ui/ChoiceRow'
import ScreenGradient from '@bsv/expo-wallet-toolbox/ui/components/ui/ScreenGradient'
import { IdentifierHelpText } from '@bsv/expo-wallet-toolbox/ui/components/identifier/IdentifierSheet'
import { showToast } from '@bsv/expo-wallet-toolbox/ui/components/ui/Toast'
import { useExportWalletData } from '@bsv/expo-wallet-toolbox/ui/hooks/useExportWalletData'
import { importWalletDatabase } from '@bsv/expo-wallet-toolbox/ui/importDatabases'
import { SecurityCheckupCard } from '@/components/settings/SecurityCheckupCard'
import { openAppSettings } from '@/components/browser/appSettingsLink'
import { ActionMenuHost } from '@/components/browser/ActionMenu'
import { useAutoPay } from '@/components/wallet/settings/autoPay'
import { getBackupUrl } from '@bsv/expo-wallet-toolbox/core/toolboxConfig'
import { getBackupUploadState, type BackupUploadState } from '@bsv/expo-wallet-toolbox/core/backup/status'
import { useHeaderScroll } from '@bsv/expo-wallet-toolbox/ui/components/ui/ScreenHeader'
import { WalletTabHeader } from '@/components/wallet/WalletTabHeader'
import { WALLET_SETTINGS_ROUTES } from '@/components/wallet/settings/routes'
import { BlockedAppsRow } from '@/components/permissions/BlockedAppsRow'
import { WALLET_SETTINGS_INDEX, searchSettings } from '@/components/settings/settingsIndex'

const go = (path: string) => router.push(path as never)

function WalletSettingsTabBase() {
  const { t } = useTranslation()
  const { scrolled, onScroll, scrollEventThrottle } = useHeaderScroll()
  const { colors } = useTheme()
  const insets = useSafeAreaInsets()
  const {
    managers,
    adminOriginator,
    settings,
    updateSettings,
    selectedNetwork,
    switchNetwork,
    storage,
    rebuildWallet,
    profiles,
    activeProfile,
    profilesSupported,
    walletBuilt,
    getBackupPseudonym
  } = useWallet()
  const { exportData, exporting } = useExportWalletData()
  const autoPay = useAutoPay()
  // the encrypted cloud copy's state, for its row (null: no backup server in this build)
  const [cloud, setCloud] = useState<BackupUploadState | null>(null)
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
  const [importing, setImporting] = useState(false)
  const [switchingNetwork, setSwitchingNetwork] = useState(false)
  const hasWallet = walletBuilt && !!managers.permissionsManager

  const currency = settings?.currency || 'BSV'
  const selectCurrency = async (id: string) => {
    if (id === currency || !settings) return
    try {
      await updateSettings({ ...settings, currency: id })
    } catch (e) {
      console.error('[WalletSettings] currency switch failed:', e)
    }
  }

  // A network that is not available yet is offered to nobody, but stays listed for a
  // wallet already on it, so the row can still name it. Amber marks the test networks.
  const networkOptions = (
    [
      { id: 'main', label: t('mainnet'), color: colors.textTertiary },
      { id: 'test', label: t('testnet'), color: colors.warning },
      { id: 'teratest', label: t('teratest'), color: colors.warning },
      { id: 'scaletest', label: t('scaletest'), color: colors.warning }
    ] as { id: AppChain; label: string; color: string }[]
  ).filter(n => NETWORKS[n.id]?.available || n.id === selectedNetwork)
  const selectNetwork = async (target: AppChain) => {
    if (target === selectedNetwork) return
    setSwitchingNetwork(true)
    try {
      await switchNetwork(target)
    } catch (e) {
      console.error('[WalletSettings] network switch failed:', e)
    } finally {
      setSwitchingNetwork(false)
    }
  }

  const importData = async () => {
    if (importing) return
    setImporting(true)
    try {
      const result = await importWalletDatabase(storage)
      if (result.imported) {
        showToast(t('import_success'), { type: 'success' })
        // Same as Wallet config: a raw database import is reconciled, never replayed over.
        await rebuildWallet({ reviewImportedCoins: true })
      }
    } catch (e) {
      console.warn('[WalletSettings] import failed:', e)
    } finally {
      setImporting(false)
    }
  }

  /** Your Identifier as a QR, with copy and share. */
  const openIdentifier = async () => {
    const wallet = managers.permissionsManager
    if (!wallet) return
    try {
      const { publicKey } = await wallet.getPublicKey({ identityKey: true }, adminOriginator)
      router.push({ pathname: WALLET_SETTINGS_ROUTES.identifier, params: { identityKey: publicKey } } as never)
    } catch {
      showToast(t('unknown_error'), { type: 'error' })
    }
  }

  const activeProfileRecord = profiles.find(p => p.index === activeProfile) ?? { index: activeProfile }
  const liveProfileCount = profiles.filter(p => !p.deleted).length

  /* ── Search (desktop's Settings search): rows matched by name, subtitle or a synonym ── */
  const [query, setQuery] = useState('')
  const searching = query.trim().length > 0
  const matched = useMemo(
    () => (searching ? new Set(searchSettings(WALLET_SETTINGS_INDEX, query, t).map(entry => entry.key)) : null),
    [searching, query, t]
  )
  // Each section's rows, in order, as they are offered now (keys of settingsIndex.ts).
  const sectionRows: Record<'wallet' | 'payments' | 'advanced', string[]> = {
    wallet: [
      'profile',
      ...(profilesSupported && liveProfileCount > 1 ? ['manageprofiles'] : []),
      ...(hasWallet ? ['devices'] : []),
      'backup',
      // the encrypted copy, beside the recovery phrase: it was only on the Advanced screen
      ...(hasWallet && cloud !== null ? ['cloud'] : []),
      ...(hasWallet ? ['backupcheck', 'identifier'] : []),
      'trust',
      'connections',
      'walletaccess',
      'blocked'
    ],
    payments: ['currency', 'autopay', 'requests'],
    advanced: ['network', 'walletcheck', 'export', 'import', 'advanced']
  }
  const shownIn = (section: keyof typeof sectionRows) =>
    sectionRows[section].filter(key => !matched || matched.has(key))
  const show = (section: keyof typeof sectionRows, key: string) => shownIn(section).includes(key)
  const lastIn = (section: keyof typeof sectionRows, key: string) => shownIn(section).slice(-1)[0] === key
  const nothingFound =
    searching && (Object.keys(sectionRows) as (keyof typeof sectionRows)[]).every(s => !shownIn(s).length)

  return (
    <View style={[styles.container, { paddingTop: insets.top }]}>
      <ScreenGradient from={colors.canvasTop} to={colors.canvasBase} height={360} />
      {/* "Settings": the bar's tab and the avatar top-left already name the profile */}
      <WalletTabHeader title={t('nav_settings')} scrolled={scrolled} />
      <ScrollView
        onScroll={onScroll}
        scrollEventThrottle={scrollEventThrottle}
        contentContainerStyle={styles.content}
        showsVerticalScrollIndicator={false}
        keyboardShouldPersistTaps="handled"
        keyboardDismissMode="on-drag"
      >
        {/* ── Search ── */}
        <View style={[styles.search, { backgroundColor: colors.fillTertiary }]}>
          <Ionicons name="search" size={16} color={colors.textSecondary} />
          <TextInput
            value={query}
            onChangeText={setQuery}
            placeholder={t('settings_search')}
            placeholderTextColor={colors.textSecondary}
            style={[styles.searchInput, { color: colors.textPrimary }]}
            autoCorrect={false}
            autoCapitalize="none"
            clearButtonMode="while-editing"
            returnKeyType="search"
            accessibilityLabel={t('settings_search')}
          />
        </View>
        {nothingFound ? (
          <Text style={[styles.noResults, { color: colors.textSecondary }]} accessibilityLiveRegion="polite">
            {t('settings_no_results', { query: query.trim() })}
          </Text>
        ) : null}

        {/* ── Security check-up ── */}
        {searching ? null : (
          <View style={styles.checkup}>
            <SecurityCheckupCard
              onNavigate={go}
              onOpenWalletAccess={() => go(WALLET_SETTINGS_ROUTES.walletAccess)}
              onOpenAutoPay={autoPay.choose}
              onOpenCloudBackup={() => go(WALLET_SETTINGS_ROUTES.cloudBackup)}
            />
          </View>
        )}

        {/* ── Wallet ── */}
        {shownIn('wallet').length ? (
          <GroupedSection
            header={t('wallet')}
            footer={
              hasWallet && !searching ? (
                <IdentifierHelpText i18nKey="identity_key_explained" about="yours" />
              ) : undefined
            }
          >
            {show('wallet', 'profile') ? (
              <ListRow
                label={t('profile')}
                subtitle={profilesSupported ? profileLabel(activeProfileRecord, t) : undefined}
                icon="person-circle-outline"
                onPress={() => go(WALLET_SETTINGS_ROUTES.profile)}
                isLast={lastIn('wallet', 'profile')}
              />
            ) : null}
            {show('wallet', 'manageprofiles') ? (
              <ListRow
                label={t('profiles_manage')}
                icon="eye-off-outline"
                onPress={() => go('/manage-profiles')}
                isLast={lastIn('wallet', 'manageprofiles')}
              />
            ) : null}
            {/* Your devices: copy this wallet to or from BSV Desktop (app/your-devices). */}
            {show('wallet', 'devices') ? (
              <ListRow
                label={t('copyd_devices_title')}
                subtitle={t('copyd_devices_row_hint')}
                icon="phone-portrait-outline"
                onPress={() => go(WALLET_SETTINGS_ROUTES.devices)}
                isLast={lastIn('wallet', 'devices')}
              />
            ) : null}
            {show('wallet', 'backup') ? (
              <ListRow
                label={t('settings_v2_backup_title')}
                subtitle={t('settings_v2_backup_hint')}
                icon="key-outline"
                onPress={() => go(WALLET_SETTINGS_ROUTES.backup)}
                isLast={lastIn('wallet', 'backup')}
              />
            ) : null}
            {show('wallet', 'cloud') ? (
              <ListRow
                label={t('checkup_cloud')}
                subtitle={
                  cloud === null
                    ? undefined
                    : !cloud.enabled
                      ? t('checkup_cloud_off')
                      : cloud.uploaded
                        ? t('checkup_cloud_on')
                        : t('checkup_cloud_pending')
                }
                icon="cloud-upload-outline"
                onPress={() => go(WALLET_SETTINGS_ROUTES.cloudBackup)}
                isLast={lastIn('wallet', 'cloud')}
              />
            ) : null}
            {/* Check your backup: the word check or two shares, without showing the phrase (yearly). */}
            {show('wallet', 'backupcheck') ? (
              <ListRow
                label={t('sec_check_title')}
                subtitle={t('backup_check_row_hint')}
                icon="shield-checkmark-outline"
                onPress={() => go(WALLET_SETTINGS_ROUTES.backupCheck)}
                isLast={lastIn('wallet', 'backupcheck')}
              />
            ) : null}
            {show('wallet', 'identifier') ? (
              <ListRow
                label={t('profile_identifier_section')}
                subtitle={t('profile_show_qr_hint')}
                icon="qr-code-outline"
                onPress={() => void openIdentifier()}
                isLast={lastIn('wallet', 'identifier')}
              />
            ) : null}
            {show('wallet', 'trust') ? (
              <ListRow
                label={t('settings_v2_trust_title')}
                subtitle={t('settings_v2_trust_hint')}
                icon="ribbon-outline"
                onPress={() => go(WALLET_SETTINGS_ROUTES.trust)}
                isLast={lastIn('wallet', 'trust')}
              />
            ) : null}
            {show('wallet', 'connections') ? (
              <ListRow
                label={t('checkup_connected_apps')}
                subtitle={t('checkup_connected_apps_subtitle')}
                icon="link-outline"
                onPress={() => go(WALLET_SETTINGS_ROUTES.connections)}
                isLast={lastIn('wallet', 'connections')}
              />
            ) : null}
            {show('wallet', 'walletaccess') ? (
              <ListRow
                label={t('checkup_wallet_access')}
                subtitle={t('wa_settings_subtitle')}
                icon="wallet-outline"
                onPress={() => go(WALLET_SETTINGS_ROUTES.walletAccess)}
                isLast={lastIn('wallet', 'walletaccess')}
              />
            ) : null}
            {/* Approval controls: apps blocked with "Don't allow and block" */}
            {show('wallet', 'blocked') ? (
              <BlockedAppsRow
                onPress={() => go(WALLET_SETTINGS_ROUTES.blockedApps)}
                isLast={lastIn('wallet', 'blocked')}
              />
            ) : null}
          </GroupedSection>
        ) : null}

        {/* ── Payments ── */}
        {shownIn('payments').length ? (
          <GroupedSection header={t('a11y_page_payments')}>
            {show('payments', 'currency') ? (
              <ChoiceRow
                label={t('settings_v2_currency_title')}
                subtitle={t('settings_v2_currency_hint')}
                icon="cash-outline"
                value={currency}
                options={DISPLAY_CURRENCY_OPTIONS.map(cur => ({
                  key: cur.id,
                  label: cur.label,
                  leading: <Ionicons name={cur.icon} size={18} color={colors.textPrimary} />
                }))}
                onChange={id => void selectCurrency(id)}
                isLast={lastIn('payments', 'currency')}
              />
            ) : null}
            {show('payments', 'autopay') ? (
              // chosen in place from a short list, not three steps into Advanced
              <ListRow
                label={t('checkup_auto_pay')}
                subtitle={autoPay.description ?? t('wset_auto_pay_hint')}
                value={
                  autoPay.sats === null
                    ? undefined
                    : autoPay.sats > 0
                      ? t('checkup_auto_pay_amount', { amount: autoPay.sats.toLocaleString() })
                      : t('auto_pay_off')
                }
                icon="flash-outline"
                onPress={autoPay.choose}
                isLast={lastIn('payments', 'autopay')}
              />
            ) : null}
            {/* Who can send you payment requests (desktop's request permissions). */}
            {show('payments', 'requests') ? (
              <ListRow
                label={t('requests_who_title')}
                subtitle={t('requests_who_settings_hint')}
                icon="people-outline"
                onPress={() => go(WALLET_SETTINGS_ROUTES.requestPermissions)}
                isLast={lastIn('payments', 'requests')}
              />
            ) : null}
          </GroupedSection>
        ) : null}

        {/* ── Advanced ── */}
        {shownIn('advanced').length ? (
          <GroupedSection header={t('settings_v2_section_advanced')}>
            {show('advanced', 'network') ? (
              <ChoiceRow
                label={
                  switchingNetwork
                    ? `${t('settings_v2_network_title')} · ${t('switching')}`
                    : t('settings_v2_network_title')
                }
                icon="globe-outline"
                // on a test network the row's own icon turns amber too, not just the menu dots
                iconColor={selectedNetwork === 'main' ? undefined : colors.warning}
                value={selectedNetwork}
                options={networkOptions.map(net => ({
                  key: net.id,
                  label: net.label,
                  leading: <View style={[styles.networkDot, { backgroundColor: net.color }]} />
                }))}
                onChange={id => void selectNetwork(id)}
                isLast={lastIn('advanced', 'network')}
              />
            ) : null}
            {show('advanced', 'walletcheck') ? (
              <ListRow
                label={t('wallet_diagnosis_title')}
                subtitle={t('wallet_settings_diagnosis_hint')}
                icon="checkmark-done-circle-outline"
                onPress={() => go(WALLET_SETTINGS_ROUTES.walletCheck)}
                isLast={lastIn('advanced', 'walletcheck')}
              />
            ) : null}
            {show('advanced', 'export') ? (
              <ListRow
                label={t('export_wallet_data')}
                subtitle={t('settings_v2_wallet_data_hint')}
                icon="share-outline"
                onPress={() => void exportData()}
                showChevron={false}
                trailing={exporting ? <ActivityIndicator size="small" /> : undefined}
                isLast={lastIn('advanced', 'export')}
              />
            ) : null}
            {show('advanced', 'import') ? (
              <ListRow
                label={t('import_wallet_data')}
                icon="download-outline"
                onPress={() => void importData()}
                showChevron={false}
                trailing={importing ? <ActivityIndicator size="small" /> : undefined}
                isLast={lastIn('advanced', 'import')}
              />
            ) : null}
            {show('advanced', 'advanced') ? (
              <ListRow
                label={t('wallet_settings_advanced_title')}
                subtitle={t('wset_more_hint')}
                icon="options-outline"
                onPress={() => go(WALLET_SETTINGS_ROUTES.more)}
                isLast={lastIn('advanced', 'advanced')}
              />
            ) : null}
          </GroupedSection>
        ) : null}

        {/* ── App settings ── the app-wide ones: lock, privacy, language, the browser */}
        {searching ? null : (
          <GroupedSection>
            <ListRow
              label={t('app_settings_title')}
              subtitle={t('app_settings_row_subtitle')}
              icon="options-outline"
              onPress={openAppSettings}
              isLast
            />
          </GroupedSection>
        )}
      </ScrollView>
      {/* Automatic payments' list of amounts (and the check-up's) opens here, over the wallet */}
      <ActionMenuHost whileFocused />
    </View>
  )
}

export const WalletSettingsTab = observer(WalletSettingsTabBase)
export default WalletSettingsTab

const styles = StyleSheet.create({
  container: { flex: 1 },
  content: { paddingTop: spacing.lg, paddingBottom: spacing.xxxl },
  // Desktop: the check-up, then a 32 gap before the first section.
  checkup: { marginBottom: spacing.xxxl - spacing.sm },
  networkDot: { width: 8, height: 8, borderRadius: 4 },
  // The search field, as Browser settings draws its own.
  search: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: spacing.sm,
    marginHorizontal: spacing.lg,
    marginBottom: spacing.lg,
    paddingHorizontal: spacing.md,
    minHeight: 44,
    borderRadius: radii.lg
  },
  searchInput: { flex: 1, fontSize: 16, paddingVertical: 8 },
  noResults: { ...typography.subhead, textAlign: 'center', marginHorizontal: spacing.xl, marginTop: spacing.xl }
})
