/**
 * Settings → Blocked apps (desktop's components/permissions/BlockedAppsSheet.tsx): the apps
 * blocked on this profile with "Don't allow and block", each with Unblock. A blocked app's
 * requests are turned down without asking (the toolbox's core/permissions/requestGate.ts).
 */
import React from 'react'
import { ScrollView, StyleSheet, Text, type NativeScrollEvent, type NativeSyntheticEvent } from 'react-native'
import { useTranslation } from 'react-i18next'
import { useTheme } from '@bsv/expo-wallet-toolbox/core/theme/ThemeContext'
import { spacing, typography } from '@bsv/expo-wallet-toolbox/core/theme/tokens'
import { GroupedSection } from '@bsv/expo-wallet-toolbox/ui/components/ui/GroupedList'
import { ListRow } from '@bsv/expo-wallet-toolbox/ui/components/ui/ListRow'
import { Button } from '@bsv/expo-wallet-toolbox/ui/components/ui/Button'
import { unblockAppNow, useBlockedApps } from '@/components/permissions/useApprovalData'

export function BlockedAppsList({ onScroll }: { onScroll?: (e: NativeSyntheticEvent<NativeScrollEvent>) => void } = {}) {
  const { t, i18n } = useTranslation()
  const { colors } = useTheme()
  const apps = useBlockedApps()

  // As desktop: the row goes, nothing else to say.
  const unblock = (origin: string) => unblockAppNow(origin)

  const date = (at: number) => {
    try {
      return new Date(at).toLocaleDateString(i18n.language, { dateStyle: 'medium' })
    } catch {
      return new Date(at).toDateString()
    }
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
        {apps.length === 0 ? (
          <ListRow label={t('prompts_blocked_apps_empty')} showChevron={false} isLast />
        ) : (
          apps.map((app, i) => (
            <ListRow
              key={app.origin}
              label={app.origin}
              subtitle={t('prompts_blocked_on', { date: date(app.blockedAt) })}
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
          ))
        )}
      </GroupedSection>
    </ScrollView>
  )
}

const styles = StyleSheet.create({
  content: { paddingTop: spacing.sm, paddingBottom: spacing.xxxl },
  body: { ...typography.footnote, marginHorizontal: spacing.xl, marginBottom: spacing.md }
})
