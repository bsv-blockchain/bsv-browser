/** Settings → Blocked apps: the row, with how many apps are blocked (desktop's Settings row). */
import React from 'react'
import { useTranslation } from 'react-i18next'
import { ListRow } from '@bsv/expo-wallet-toolbox/ui/components/ui/ListRow'
import { useBlockedApps } from '@/components/permissions/useApprovalData'

export function BlockedAppsRow({ onPress, isLast = true }: { onPress: () => void; isLast?: boolean }) {
  const { t } = useTranslation()
  const apps = useBlockedApps()
  return (
    <ListRow
      label={t('prompts_blocked_apps_title')}
      subtitle={t('prompts_blocked_apps_hint')}
      value={apps.length ? String(apps.length) : t('prompts_blocked_apps_none')}
      icon="hand-left-outline"
      onPress={onPress}
      isLast={isLast}
    />
  )
}
