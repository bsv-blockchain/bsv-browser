/**
 * "Opening your wallet": desktop's progress steps on the restore screen, from the wallet's own
 * build and backup replay (utils/openingSteps.ts). Done steps get a check, the current one a
 * spinner, the rest wait in quiet ink.
 */
import React from 'react'
import { ActivityIndicator, StyleSheet, Text, View } from 'react-native'
import { Ionicons } from '@expo/vector-icons'
import { useTranslation } from 'react-i18next'
import { useTheme } from '@bsv/expo-wallet-toolbox/core/theme/ThemeContext'
import { spacing, typography } from '@bsv/expo-wallet-toolbox/core/theme/tokens'
import type { BackupRestoreState } from '@bsv/expo-wallet-toolbox/core/context/WalletContext'
import { OPENING_STEPS, openingProgress } from '@/utils/openingSteps'

export function OpeningSteps({ restore, building }: { restore: BackupRestoreState; building: boolean }) {
  const { t } = useTranslation()
  const { colors } = useTheme()
  const progress = openingProgress({ phase: restore.phase, chunks: restore.chunks, total: restore.total, building })
  const label = (step: (typeof OPENING_STEPS)[number]) => {
    switch (step) {
      case 'keys':
        return t('greeter_opening_step_keys')
      case 'backup':
        return t('restore_backup_checking')
      case 'history':
        return progress.history
          ? t('restore_backup_progress', { chunks: progress.history.chunks, total: progress.history.total })
          : t('opening_step_history')
      default:
        return t('greeter_opening_step_connect')
    }
  }

  return (
    <View
      style={styles.wrap}
      accessibilityRole="progressbar"
      accessibilityLabel={t('greeter_opening_title')}
      accessibilityValue={{ min: 1, max: OPENING_STEPS.length, now: progress.current + 1 }}
      testID="opening-steps"
    >
      <Text style={[styles.title, { color: colors.textPrimary }]}>{t('greeter_opening_title')}</Text>
      {OPENING_STEPS.map((step, index) => {
        const done = index < progress.current
        const current = index === progress.current
        const tone = done || current ? colors.textPrimary : colors.textTertiary
        return (
          <View key={step} style={styles.row} accessibilityState={{ selected: current }}>
            <View style={styles.mark}>
              {done ? (
                <Ionicons name="checkmark-circle" size={18} color={colors.success} />
              ) : current && progress.failed ? (
                <Ionicons name="alert-circle" size={18} color={colors.error} />
              ) : current ? (
                <ActivityIndicator size="small" color={colors.textSecondary} />
              ) : (
                <View style={[styles.dot, { backgroundColor: colors.fill }]} />
              )}
            </View>
            <Text style={[styles.label, { color: tone, fontWeight: current ? '600' : '400' }]}>{label(step)}</Text>
          </View>
        )
      })}
    </View>
  )
}

const styles = StyleSheet.create({
  wrap: { marginTop: spacing.xl, gap: spacing.sm },
  title: { ...typography.headline, marginBottom: spacing.xs },
  row: { flexDirection: 'row', alignItems: 'center', gap: spacing.md, minHeight: 28 },
  mark: { width: 20, alignItems: 'center' },
  dot: { width: 8, height: 8, borderRadius: 4 },
  label: { ...typography.subhead, flex: 1 }
})
