/**
 * What a tab shows when its page couldn't load: a clear title for the cause,
 * one line on what to do, the site's address, Try again at the bottom (under
 * the thumb) and a back chevron in the top-left when there's somewhere to go. Drawn natively over the web view, so it
 * follows the app's theme and language. An insecure connection gets no
 * "continue anyway": the page stays unloaded to keep the person's data safe.
 * A site on the phishing list (Settings → Warn about dangerous sites) offers a way back to safety
 * first and "Continue anyway" second.
 */
import React from 'react'
import { BalancedText } from '@/components/ui/BalancedText'
import { StyleSheet, Text, TouchableOpacity, View } from 'react-native'
import { Ionicons } from '@expo/vector-icons'
import { useTranslation } from 'react-i18next'
import Animated, { FadeIn, useReducedMotion } from 'react-native-reanimated'
import { useTheme } from '@bsv/expo-wallet-toolbox/core/theme/ThemeContext'
import { spacing, typography } from '@bsv/expo-wallet-toolbox/core/theme/tokens'
import type { LoadError } from '@/stores/loadErrorStore'
import { hostOf } from '@/utils/generalHelpers'
import { ErrorArt } from '@/components/art/StatusArt'
import { Button } from '@bsv/expo-wallet-toolbox/ui/components/ui/Button'

export function ErrorPage({
  error,
  topInset,
  bottomInset,
  canGoBack,
  onRetry,
  onBack,
  onLeave,
  onContinue
}: {
  error: LoadError
  topInset: number
  bottomInset: number
  canGoBack: boolean
  onRetry: () => void
  onBack: () => void
  /** a dangerous site: leave (back, or the start page) */
  onLeave?: () => void
  /** a dangerous site: open it anyway */
  onContinue?: () => void
}) {
  const { t } = useTranslation()
  const { colors } = useTheme()
  const reduced = useReducedMotion()
  const host = hostOf(error.url)
  return (
    // The background is there at once and only the contents fade in: a fading background let
    // Android's own error page show through for its first frames.
    <View style={[StyleSheet.absoluteFill, { backgroundColor: colors.background, zIndex: 3 }]}>
      <Animated.View
        entering={reduced ? undefined : FadeIn.duration(180)}
        style={[StyleSheet.absoluteFill, styles.root, { paddingTop: topInset, paddingBottom: bottomInset }]}
      >
        {/* Back: a chevron in the top-left corner, where back always is */}
        {canGoBack && error.kind !== 'dangerous' ? (
          <TouchableOpacity
            onPress={onBack}
            style={[styles.back, { top: topInset + spacing.sm }]}
            hitSlop={8}
            accessibilityRole="button"
            accessibilityLabel={t('back')}
          >
            <Ionicons name="chevron-back" size={26} color={colors.textPrimary} />
          </TouchableOpacity>
        ) : null}

        <View style={styles.content}>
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
        </View>

        {/* the action sits at the bottom, under the thumb */}
        <View style={styles.footer}>
          {error.kind === 'dangerous' ? (
            <>
              <Button label={t('err_dangerous_leave')} onPress={onLeave ?? onBack} style={styles.primary} />
              {onContinue ? (
                <Button
                  label={t('err_dangerous_continue')}
                  variant="plain"
                  size="medium"
                  onPress={onContinue}
                  style={styles.secondary}
                />
              ) : null}
            </>
          ) : (
            <Button label={t('err_try_again')} onPress={onRetry} style={styles.primary} />
          )}
        </View>
      </Animated.View>
    </View>
  )
}

const styles = StyleSheet.create({
  root: { paddingHorizontal: spacing.xl },
  back: {
    position: 'absolute',
    left: spacing.sm,
    width: 44,
    height: 44,
    alignItems: 'center',
    justifyContent: 'center',
    zIndex: 1
  },
  content: { flex: 1, alignItems: 'center', justifyContent: 'center', paddingHorizontal: spacing.md },
  footer: { alignSelf: 'stretch', paddingBottom: spacing.lg },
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
  primary: { alignSelf: 'stretch' },
  secondary: { marginTop: spacing.xs, alignSelf: 'center' }
})
