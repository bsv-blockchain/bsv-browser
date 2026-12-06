/**
 * What a tab shows when its page couldn't load: a clear title for the cause,
 * one line on what to do, the site's address, and Try again (Back too when
 * there's somewhere to go back to). Drawn natively over the web view, so it
 * follows the app's theme and language. An insecure connection gets no
 * "continue anyway": the page stays unloaded to keep the person's data safe.
 */
import React from 'react'
import { StyleSheet, Text, TouchableOpacity, View } from 'react-native'
import { useTranslation } from 'react-i18next'
import { Ionicons } from '@expo/vector-icons'
import Animated, { FadeIn, useReducedMotion } from 'react-native-reanimated'
import { useTheme } from '@bsv/expo-wallet-toolbox/core/theme/ThemeContext'
import { radii, spacing, typography } from '@bsv/expo-wallet-toolbox/core/theme/tokens'
import type { LoadError, LoadErrorKind } from '@/stores/loadErrorStore'
import { hostOf } from '@/utils/generalHelpers'

const ICONS: Record<LoadErrorKind, React.ComponentProps<typeof Ionicons>['name']> = {
  offline: 'cloud-offline-outline',
  host: 'search-outline',
  timeout: 'hourglass-outline',
  lost: 'pulse-outline',
  insecure: 'shield-outline',
  generic: 'alert-circle-outline'
}

export function ErrorPage({
  error,
  topInset,
  bottomInset,
  canGoBack,
  onRetry,
  onBack
}: {
  error: LoadError
  topInset: number
  bottomInset: number
  canGoBack: boolean
  onRetry: () => void
  onBack: () => void
}) {
  const { t } = useTranslation()
  const { colors } = useTheme()
  const reduced = useReducedMotion()
  const host = hostOf(error.url)
  const insecure = error.kind === 'insecure'
  return (
    <Animated.View
      entering={reduced ? undefined : FadeIn.duration(180)}
      style={[
        StyleSheet.absoluteFill,
        styles.root,
        { backgroundColor: colors.background, paddingTop: topInset, paddingBottom: bottomInset, zIndex: 3 }
      ]}
    >
      <View
        style={[
          styles.badge,
          { backgroundColor: insecure ? colors.error + '1A' : colors.surfaceSunken, borderColor: colors.separator }
        ]}
      >
        <Ionicons name={ICONS[error.kind]} size={34} color={insecure ? colors.error : colors.textSecondary} />
      </View>
      <Text style={[styles.title, { color: colors.textPrimary }]} accessibilityRole="header">
        {t(`err_${error.kind}_title`)}
      </Text>
      <Text style={[styles.body, { color: colors.textSecondary }]}>{t(`err_${error.kind}_body`)}</Text>
      {host ? (
        <Text style={[styles.host, { color: colors.textTertiary }]} numberOfLines={1}>
          {host}
        </Text>
      ) : null}
      <TouchableOpacity
        onPress={onRetry}
        style={[styles.primary, { backgroundColor: colors.accent }]}
        accessibilityRole="button"
      >
        <Text style={[styles.primaryText, { color: colors.textOnAccent }]}>{t('err_try_again')}</Text>
      </TouchableOpacity>
      {canGoBack ? (
        <TouchableOpacity onPress={onBack} style={styles.secondary} accessibilityRole="button">
          <Text style={[styles.secondaryText, { color: colors.textSecondary }]}>{t('back')}</Text>
        </TouchableOpacity>
      ) : null}
    </Animated.View>
  )
}

const styles = StyleSheet.create({
  root: { alignItems: 'center', justifyContent: 'center', paddingHorizontal: spacing.xxl },
  badge: {
    width: 76,
    height: 76,
    borderRadius: 38,
    borderWidth: StyleSheet.hairlineWidth,
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: spacing.xl
  },
  title: { fontSize: 24, lineHeight: 29, fontWeight: '700', letterSpacing: -0.4, textAlign: 'center' },
  body: { ...typography.body, lineHeight: 23, textAlign: 'center', marginTop: spacing.sm, maxWidth: 320 },
  host: { ...typography.footnote, marginTop: spacing.md, maxWidth: 300 },
  primary: {
    marginTop: spacing.xxl,
    minHeight: 50,
    minWidth: 200,
    paddingHorizontal: spacing.xxl,
    borderRadius: radii.lg,
    alignItems: 'center',
    justifyContent: 'center'
  },
  primaryText: { ...typography.headline },
  secondary: { minHeight: 44, justifyContent: 'center', marginTop: spacing.xs, paddingHorizontal: spacing.lg },
  secondaryText: { ...typography.body, fontWeight: '600' }
})
