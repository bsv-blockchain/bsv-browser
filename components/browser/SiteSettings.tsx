/**
 * ••• → Site settings: everything the browser remembers for the site you're
 * on, in one place — what it may use (camera, microphone, location…), its
 * text size, desktop mode — with a reset. Same data as Settings → Site
 * permissions, filtered to this site.
 */
import React, { useCallback, useEffect, useState } from 'react'
import { ScrollView, StyleSheet, Switch, Text, TouchableOpacity, View } from 'react-native'
import { observer } from 'mobx-react-lite'
import { useTranslation } from 'react-i18next'
import { useTheme } from '@bsv/expo-wallet-toolbox/core/theme/ThemeContext'
import { radii, spacing, typography } from '@bsv/expo-wallet-toolbox/core/theme/tokens'
import { GroupedSection } from '@bsv/expo-wallet-toolbox/ui/components/ui/GroupedList'
import { ListRow } from '@bsv/expo-wallet-toolbox/ui/components/ui/ListRow'
import { showAlert } from '@bsv/expo-wallet-toolbox/ui/components/ui/AlertCard'
import { showToast } from '@bsv/expo-wallet-toolbox/ui/components/ui/Toast'
import tabStore from '@/stores/TabStore'
import contentBlockingStore from '@/stores/contentBlockingStore'
import { canBlockContent } from '@/modules/key-commands'
import textSizeStore, { DEFAULT_TEXT_SIZE, textSizeScript } from '@/stores/textSizeStore'
import {
  type DomainPermissions,
  type PermissionState,
  type PermissionType,
  getDomainPermissions,
  resetDomainPermissions,
  setDomainPermission
} from '@/utils/permissionsManager'
import { permissionLabel } from '@/utils/permissionLabels'
import { hostOf } from '@/utils/generalHelpers'
import { useSheet } from '@/context/SheetContext'
import { BlockedNotice, useGrantManager } from '@/components/browser/WalletAccess'
import { useBlockState, useRequestLog } from '@/components/permissions/useApprovalData'
import { readWalletGrants } from '@/utils/walletGrants'

function SiteSettingsBase() {
  const { t } = useTranslation()
  const { colors } = useTheme()
  const tab = tabStore.activeTab
  const host = tab ? hostOf(tab.url) : ''
  const [perms, setPerms] = useState<DomainPermissions | null>(null)
  const sheet = useSheet()
  const grantManager = useGrantManager()
  // standing wallet grants ("Always for this site"), counted; 0 hides the row unless the
  // site is blocked or has asked the wallet for something (its recent requests are there)
  const [walletGrants, setWalletGrants] = useState(0)
  const { blocked } = useBlockState(host)
  const requests = useRequestLog(host || undefined)

  useEffect(() => {
    let alive = true
    if (!grantManager || !host) return
    readWalletGrants(grantManager, { host }).then(
      sites => {
        if (alive) setWalletGrants(sites[0]?.grants.length ?? 0)
      },
      () => {}
    )
    return () => {
      alive = false
    }
  }, [grantManager, host])

  const reload = useCallback(async () => {
    if (host) setPerms(await getDomainPermissions(host))
  }, [host])

  useEffect(() => {
    let alive = true
    if (host)
      getDomainPermissions(host).then(p => {
        if (alive) setPerms(p)
      })
    return () => {
      alive = false
    }
  }, [host])

  if (!tab || !host) return null

  const stateLabel = (state: PermissionState) =>
    state === 'allow' ? t('allow') : state === 'deny' ? t('deny') : t('site_permissions_ask')

  const change = async (permission: PermissionType) => {
    const choice = await showAlert({
      title: permissionLabel(permission, t),
      message: host,
      buttons: [
        { text: t('allow'), key: 'allow' },
        { text: t('deny'), key: 'deny' },
        { text: t('site_permissions_ask'), key: 'ask' }
      ]
    })
    if (choice !== 'allow' && choice !== 'deny' && choice !== 'ask') return
    await setDomainPermission(host, permission, choice)
    await reload()
  }

  const resetSite = async () => {
    const choice = await showAlert({
      title: t('site_reset_title', { site: host }),
      message: t('site_reset_body'),
      buttons: [
        { text: t('cancel'), style: 'cancel', key: 'cancel' },
        { text: t('site_permissions_reset_site'), style: 'destructive', key: 'reset' }
      ]
    })
    if (choice !== 'reset') return
    await resetDomainPermissions(host)
    textSizeStore.set(host, DEFAULT_TEXT_SIZE)
    tab.webviewRef.current?.injectJavaScript(textSizeScript(DEFAULT_TEXT_SIZE))
    await reload()
    showToast(t('site_reset_done'), { type: 'success' })
  }

  const step = (direction: 1 | -1) => {
    const percent = textSizeStore.step(host, direction)
    tab.webviewRef.current?.injectJavaScript(textSizeScript(percent))
  }

  const entries = Object.entries(perms ?? {}) as [PermissionType, PermissionState][]
  const percent = textSizeStore.percentFor(host)

  return (
    <ScrollView contentContainerStyle={styles.content}>
      <Text style={[styles.host, { color: colors.textPrimary }]} accessibilityRole="header" numberOfLines={1}>
        {host}
      </Text>
      <Text style={[styles.scheme, { color: tab.url.startsWith('http:') ? colors.warning : colors.textSecondary }]}>
        {tab.url.startsWith('http:') ? t('perm_not_secure_title') : t('a11y_secure_connection')}
      </Text>

      <GroupedSection header={t('site_permissions')}>
        {entries.length === 0 ? (
          <ListRow label={t('site_no_permissions')} showChevron={false} isLast />
        ) : (
          entries.map(([permission, state], i) => (
            <ListRow
              key={permission}
              label={permissionLabel(permission, t)}
              value={stateLabel(state)}
              onPress={() => change(permission)}
              isLast={i === entries.length - 1}
            />
          ))
        )}
      </GroupedSection>

      {/* Blocked with "Don't allow and block": what it means, and Unblock */}
      <BlockedNotice host={host} />

      {grantManager && (walletGrants > 0 || blocked || requests.length > 0) ? (
        <GroupedSection>
          <ListRow
            label={t('wa_title')}
            subtitle={
              walletGrants > 0
                ? t('wa_permission_count', { count: walletGrants })
                : blocked
                  ? t('reqlog_outcome_blocked')
                  : t('reqlog_title')
            }
            icon="wallet-outline"
            onPress={() => sheet.push('wallet-access-site', { host })}
            isLast
          />
        </GroupedSection>
      ) : null}

      {canBlockContent && contentBlockingStore.enabled ? (
        <GroupedSection footer={t('site_trackers_footer')}>
          <ListRow
            label={t('site_block_trackers')}
            icon="shield-half-outline"
            showChevron={false}
            isLast
            trailing={
              <Switch
                value={contentBlockingStore.isBlockedOn(host)}
                onValueChange={v => contentBlockingStore.setSite(host, v)}
                trackColor={{ true: colors.info, false: undefined }}
                accessibilityLabel={t('site_block_trackers')}
              />
            }
          />
        </GroupedSection>
      ) : null}

      <GroupedSection header={t('site_display')}>
        <ListRow
          label={t('text_size')}
          icon="text-outline"
          showChevron={false}
          trailing={
            <View style={styles.stepper}>
              <TouchableOpacity
                onPress={() => step(-1)}
                style={[styles.stepButton, { backgroundColor: colors.fill }]}
                accessibilityRole="button"
                accessibilityLabel={t('text_smaller')}
              >
                <Text style={[styles.stepSmall, { color: colors.textPrimary }]}>A</Text>
              </TouchableOpacity>
              <Text style={[styles.stepValue, { color: colors.textPrimary }]} accessibilityLiveRegion="polite">
                {percent}%
              </Text>
              <TouchableOpacity
                onPress={() => step(1)}
                style={[styles.stepButton, { backgroundColor: colors.fill }]}
                accessibilityRole="button"
                accessibilityLabel={t('text_larger')}
              >
                <Text style={[styles.stepLarge, { color: colors.textPrimary }]}>A</Text>
              </TouchableOpacity>
            </View>
          }
        />
        <ListRow
          label={t('a11y_desktop_site')}
          icon="desktop-outline"
          showChevron={false}
          isLast
          trailing={
            <Switch
              value={!!tab.isDesktopMode}
              onValueChange={() => {
                tabStore.toggleDesktopMode(tab.id)
                setTimeout(() => tab.webviewRef.current?.reload(), 50)
              }}
              trackColor={{ true: colors.info, false: undefined }}
              accessibilityLabel={t('a11y_desktop_site')}
            />
          }
        />
      </GroupedSection>

      <GroupedSection>
        <ListRow
          label={t('site_permissions_reset_site')}
          icon="trash-outline"
          iconColor={colors.error}
          destructive
          showChevron={false}
          onPress={resetSite}
          isLast
        />
      </GroupedSection>
    </ScrollView>
  )
}

export const SiteSettings = observer(SiteSettingsBase)

const styles = StyleSheet.create({
  content: { paddingTop: spacing.sm, paddingBottom: spacing.xxxl },
  host: { ...typography.title3, fontWeight: '700', marginHorizontal: spacing.xl },
  scheme: { ...typography.footnote, marginHorizontal: spacing.xl, marginTop: 2, marginBottom: spacing.md },
  stepper: { flexDirection: 'row', alignItems: 'center', gap: spacing.sm },
  stepButton: {
    width: 36,
    height: 32,
    borderRadius: radii.sm,
    alignItems: 'center',
    justifyContent: 'center'
  },
  stepSmall: { fontSize: 13, fontWeight: '600' },
  stepLarge: { fontSize: 19, fontWeight: '600' },
  stepValue: { ...typography.footnote, fontWeight: '600', minWidth: 42, textAlign: 'center' }
})
