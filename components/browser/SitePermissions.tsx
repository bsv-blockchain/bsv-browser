/**
 * Settings → Site permissions: every site that has asked for the camera,
 * microphone, location and the like, and what was answered.
 *
 * Built entirely on utils/permissionsManager, which already stored these
 * decisions; until now there was no way to see or change one after the
 * prompt. Tapping a permission offers Allow / Deny / Ask; a site can be
 * reset on its own, or every site at once (confirmed first).
 */
import React, { useCallback, useEffect, useState } from 'react'
import { ScrollView, StyleSheet } from 'react-native'
import { useTranslation } from 'react-i18next'
import { useTheme } from '@bsv/expo-wallet-toolbox/core/theme/ThemeContext'
import { spacing } from '@bsv/expo-wallet-toolbox/core/theme/tokens'
import { GroupedSection } from '@bsv/expo-wallet-toolbox/ui/components/ui/GroupedList'
import { ListRow } from '@bsv/expo-wallet-toolbox/ui/components/ui/ListRow'
import { showAlert } from '@bsv/expo-wallet-toolbox/ui/components/ui/AlertCard'
import {
  type PermissionState,
  type PermissionType,
  type PermissionsStore,
  getPermissionsStore,
  resetAllPermissions,
  setDomainPermission
} from '@/utils/permissionsManager'
import { resetSitePermissionsWithUndo } from '@/utils/undoToasts'
import { permissionLabel } from '@/utils/permissionLabels'
import { EmptyState } from '@/components/art/EmptyState'
import { SitePermissionsArt } from '@/components/art/SitePermissionsArt'

export const SitePermissions: React.FC = () => {
  const { colors } = useTheme()
  const { t } = useTranslation()
  const [store, setStore] = useState<PermissionsStore | null>(null)

  const reload = useCallback(async () => {
    setStore(await getPermissionsStore())
  }, [])

  useEffect(() => {
    let alive = true
    getPermissionsStore().then(loaded => {
      if (alive) setStore(loaded)
    })
    return () => {
      alive = false
    }
  }, [])

  const stateLabel = (state: PermissionState) =>
    state === 'allow' ? t('allow') : state === 'deny' ? t('deny') : t('site_permissions_ask')

  const changePermission = async (domain: string, permission: PermissionType) => {
    const choice = await showAlert({
      title: permissionLabel(permission, t),
      message: domain,
      buttons: [
        { text: t('allow'), key: 'allow' },
        { text: t('deny'), key: 'deny' },
        { text: t('site_permissions_ask'), key: 'ask' }
      ]
    })
    if (choice !== 'allow' && choice !== 'deny' && choice !== 'ask') return
    await setDomainPermission(domain, permission, choice)
    await reload()
  }

  const resetSite = async (domain: string) => {
    await resetSitePermissionsWithUndo(domain, () => void reload())
  }

  const resetAll = async () => {
    const choice = await showAlert({
      title: t('site_permissions_reset_all_title'),
      message: t('site_permissions_reset_all_body'),
      buttons: [
        { text: t('cancel'), style: 'cancel', key: 'cancel' },
        { text: t('site_permissions_reset_all'), style: 'destructive', key: 'reset' }
      ]
    })
    if (choice !== 'reset') return
    await resetAllPermissions()
    await reload()
  }

  if (!store) return null

  const domains = Object.keys(store)
    .filter(domain => Object.keys(store[domain] ?? {}).length > 0)
    .sort((a, b) => a.localeCompare(b))

  if (domains.length === 0) {
    return (
      <EmptyState
        art={<SitePermissionsArt />}
        title={t('site_permissions_empty_title')}
        body={t('site_permissions_empty')}
      />
    )
  }

  return (
    <ScrollView contentContainerStyle={styles.content} showsVerticalScrollIndicator={false}>
      {domains.map(domain => {
        const entries = Object.entries(store[domain]) as [PermissionType, PermissionState][]
        return (
          <GroupedSection key={domain} header={domain}>
            {entries.map(([permission, state]) => (
              <ListRow
                key={permission}
                label={permissionLabel(permission, t)}
                value={stateLabel(state)}
                onPress={() => changePermission(domain, permission)}
              />
            ))}
            <ListRow
              label={t('site_permissions_reset_site')}
              destructive
              showChevron={false}
              onPress={() => resetSite(domain)}
              isLast
            />
          </GroupedSection>
        )
      })}

      <GroupedSection footer={t('site_permissions_applies')}>
        <ListRow
          label={t('site_permissions_reset_all')}
          icon="trash-outline"
          iconColor={colors.error}
          destructive
          showChevron={false}
          onPress={resetAll}
          isLast
        />
      </GroupedSection>
    </ScrollView>
  )
}

const styles = StyleSheet.create({
  content: {
    paddingTop: spacing.sm,
    paddingBottom: spacing.xxxl
  }
})
