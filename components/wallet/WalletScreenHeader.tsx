import React from 'react'
import { I18nManager, StyleSheet, Text, TouchableOpacity, View } from 'react-native'
import { Ionicons } from '@expo/vector-icons'
import { router } from 'expo-router'
import { useTranslation } from 'react-i18next'
import { useTheme } from '@bsv/expo-wallet-toolbox/core/theme/ThemeContext'
import { spacing, typography } from '@bsv/expo-wallet-toolbox/core/theme/tokens'

/**
 * The header of a pushed wallet screen the app draws itself (e.g. /wallet-access): back on
 * the left, the title centred, a hairline under it. Same layout as the toolbox's own
 * pushed screens (Contacts, Trust, Connections).
 */
export function WalletScreenHeader({ title, onBack }: { title: string; onBack?: () => void }) {
  const { colors } = useTheme()
  const { t } = useTranslation()
  return (
    <View style={[styles.header, { borderBottomColor: colors.separator }]}>
      <TouchableOpacity
        onPress={onBack ?? (() => router.back())}
        style={styles.btn}
        accessibilityRole="button"
        accessibilityLabel={t('go_back')}
      >
        <Ionicons name={I18nManager.isRTL ? 'chevron-forward' : 'chevron-back'} size={24} color={colors.textPrimary} />
      </TouchableOpacity>
      <Text style={[styles.title, { color: colors.textPrimary }]} numberOfLines={1} accessibilityRole="header">
        {title}
      </Text>
      <View style={styles.btn} />
    </View>
  )
}

const styles = StyleSheet.create({
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: spacing.sm,
    paddingVertical: spacing.md,
    borderBottomWidth: StyleSheet.hairlineWidth
  },
  btn: { width: 44, height: 44, alignItems: 'center', justifyContent: 'center' },
  title: { ...typography.headline, flex: 1, textAlign: 'center' }
})
