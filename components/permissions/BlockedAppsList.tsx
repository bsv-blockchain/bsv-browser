/**
 * Settings → Blocked apps (desktop's components/permissions/BlockedAppsSheet.tsx): the apps
 * blocked on this profile, each with its icon, when it was blocked and how many of its requests
 * have been turned down since, and Unblock (with Undo). A blocked app's requests are turned down
 * without asking (the toolbox's core/permissions/requestGate.ts). A site is blocked from its page
 * in Sign-ins, or with "Don't allow and block" on a request.
 */
import React, { useMemo } from 'react'
import { ScrollView, StyleSheet, Text, type NativeScrollEvent, type NativeSyntheticEvent } from 'react-native'
import { useTranslation } from 'react-i18next'
import { useTheme } from '@bsv/expo-wallet-toolbox/core/theme/ThemeContext'
import { spacing, typography } from '@bsv/expo-wallet-toolbox/core/theme/tokens'
import { GroupedSection } from '@bsv/expo-wallet-toolbox/ui/components/ui/GroupedList'
import { ListRow } from '@bsv/expo-wallet-toolbox/ui/components/ui/ListRow'
import { Button } from '@bsv/expo-wallet-toolbox/ui/components/ui/Button'
import { showToast } from '@bsv/expo-wallet-toolbox/ui/components/ui/Toast'
import { blockAppNow, unblockAppNow, useBlockedApps, useRequestLog } from '@/components/permissions/useApprovalData'
import { SiteIcon } from '@/components/browser/SiteIcon'
import { EmptyState } from '@/components/art/EmptyState'
import { SitePermissionsArt } from '@/components/art/SitePermissionsArt'

export function BlockedAppsList({ onScroll }: { onScroll?: (e: NativeSyntheticEvent<NativeScrollEvent>) => void } = {}) {
  const { t, i18n } = useTranslation()
  const { colors } = useTheme()
  const apps = useBlockedApps()
  const log = useRequestLog()

  // requests each app has had turned down since it was blocked
  const turnedDown = useMemo(() => {
    const counts = new Map<string, number>()
    for (const app of apps) {
      counts.set(app.origin, log.filter(e => e.origin === app.origin && e.outcome === 'blocked' && e.at >= app.blockedAt).length)
    }
    return counts
  }, [apps, log])

  const unblock = (origin: string) => {
    unblockAppNow(origin)
    showToast(t('prompts_unblocked_toast', { site: origin }), {
      type: 'success',
      action: { label: t('undo'), onPress: () => void blockAppNow(origin) }
    })
  }

  const date = (at: number) => {
    try {
      return new Date(at).toLocaleDateString(i18n.language, { dateStyle: 'medium' })
    } catch {
      return new Date(at).toDateString()
    }
  }

  if (apps.length === 0) {
    return (
      <ScrollView contentContainerStyle={styles.content} onScroll={onScroll} scrollEventThrottle={16}>
        <EmptyState art={<SitePermissionsArt />} title={t('prompts_blocked_apps_empty_title')} body={t('prompts_blocked_apps_empty_body')} />
      </ScrollView>
    )
  }

  return (
    <ScrollView
      contentContainerStyle={styles.content}
      showsVerticalScrollIndicator={false}
      onScroll={onScroll}
      scrollEventThrottle={16}
    >
      <Text style={[styles.body, { color: colors.textSecondary }]}>{t('prompts_blocked_apps_body')}</Text>
      <GroupedSection>
        {apps.map((app, i) => {
          const count = turnedDown.get(app.origin) ?? 0
          const when = t('prompts_blocked_on', { date: date(app.blockedAt) })
          return (
            <ListRow
              key={app.origin}
              label={app.origin}
              subtitle={count > 0 ? `${when} · ${t('prompts_blocked_turned_down', { count })}` : when}
              leading={<SiteIcon url={`https://${app.origin}`} size={28} />}
              showChevron={false}
              isLast={i === apps.length - 1}
              trailing={
                <Button
                  label={t('prompts_unblock')}
                  variant="secondary"
                  size="small"
                  onPress={() => unblock(app.origin)}
                  accessibilityLabel={`${t('prompts_unblock')}, ${app.origin}`}
                />
              }
            />
          )
        })}
      </GroupedSection>
    </ScrollView>
  )
}

const styles = StyleSheet.create({
  content: { paddingTop: spacing.sm, paddingBottom: spacing.xxxl },
  body: { ...typography.footnote, marginHorizontal: spacing.xl, marginBottom: spacing.md }
})
