/**
 * What a tab shows when its page couldn't load: a clear title for the cause,
 * one line on what to do, the site's address, and Try again (Back too when
 * there's somewhere to go back to). Drawn natively over the web view, so it
 * follows the app's theme and language. An insecure connection gets no
 * "continue anyway": the page stays unloaded to keep the person's data safe.
 */
import React from 'react'
import { BalancedText } from '@/components/ui/BalancedText'
import { StyleSheet, Text, TouchableOpacity } from 'react-native'
import { useTranslation } from 'react-i18next'
import Animated, { FadeIn, useReducedMotion } from 'react-native-reanimated'
import { useTheme } from '@bsv/expo-wallet-toolbox/core/theme/ThemeContext'
import { radii, spacing, typography } from '@bsv/expo-wallet-toolbox/core/theme/tokens'
import type { LoadError } from '@/stores/loadErrorStore'
import { hostOf } from '@/utils/generalHelpers'
import { ErrorArt } from '@/components/art/StatusArt'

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
  return (
    <Animated.View
      entering={reduced ? undefined : FadeIn.duration(180)}
      style={[
        StyleSheet.absoluteFill,
        styles.root,
        { backgroundColor: colors.background, paddingTop: topInset, paddingBottom: bottomInset, zIndex: 3 }
      ]}
    >
      <ErrorArt kind={error.kind} />
      <BalancedText style={[styles.title, { color: colors.textPrimary }]} accessibilityRole="header">
        {t(`err_${error.kind}_title`)}
      </BalancedText>
      <BalancedText style={[styles.body, { color: colors.textSecondary }]}>{t(`err_${error.kind}_body`)}</BalancedText>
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
  title: {
    marginTop: spacing.md,
    fontSize: 24,
    lineHeight: 29,
    fontWeight: '700',
    letterSpacing: -0.4,
    textAlign: 'center'
  },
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
