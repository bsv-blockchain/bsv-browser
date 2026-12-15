/**
 * The layout every full-screen step of a wallet copy uses (copy from computer, copy to computer):
 * a close button where leaving is safe, the picture, a title and a line under it, then the step's
 * own content, scrolling at large text sizes, and the buttons kept at the bottom.
 *
 * MatchCode: the 4-digit matching code, one digit to a tile, read out digit by digit (the title
 * names the computer to compare with).
 */
import React from 'react'
import { ScrollView, StyleSheet, Text, View } from 'react-native'
import { StatusBar } from 'expo-status-bar'
import { useTranslation } from 'react-i18next'
import { useSafeAreaInsets } from 'react-native-safe-area-context'
import { useTheme } from '@bsv/expo-wallet-toolbox/core/theme/ThemeContext'
import { spacing, typography } from '@bsv/expo-wallet-toolbox/core/theme/tokens'
import { IconButton } from '@bsv/expo-wallet-toolbox/ui/components/ui/IconButton'
import { BalancedText } from '@/components/ui/BalancedText'

export function CopyStage ({ art, title, body, children, actions, onClose, live }: {
  art?: React.ReactNode
  title: string
  body?: React.ReactNode
  children?: React.ReactNode
  /** the buttons, primary first */
  actions?: React.ReactNode
  /** shows a close button (top corner) when leaving this step is safe */
  onClose?: () => void
  /** announce the line under the title as it changes (progress) */
  live?: boolean
}) {
  const { t } = useTranslation()
  const { colors, isDark } = useTheme()
  const insets = useSafeAreaInsets()
  return (
    <View style={[styles.root, { backgroundColor: colors.background, paddingTop: insets.top }]}>
      <StatusBar style={isDark ? 'light' : 'dark'} />
      <View style={styles.top}>
        {onClose ? <IconButton name="close" onPress={onClose} accessibilityLabel={t('copyd_cancel')} /> : null}
      </View>
      <ScrollView contentContainerStyle={styles.scroll} bounces={false}>
        {art ? <View style={styles.art}>{art}</View> : null}
        <BalancedText style={[styles.title, { color: colors.textPrimary }]} accessibilityRole="header" maxFontSizeMultiplier={1.6}>{title}</BalancedText>
        {body ? <BalancedText style={[styles.body, { color: colors.textSecondary }]} accessibilityLiveRegion={live ? 'polite' : undefined} maxFontSizeMultiplier={1.8}>{body}</BalancedText> : null}
        {children}
      </ScrollView>
      {actions ? <View style={[styles.actions, { paddingBottom: insets.bottom + spacing.lg }]}>{actions}</View> : <View style={{ height: insets.bottom + spacing.lg }} />}
    </View>
  )
}

export function MatchCode ({ code }: { code: string }) {
  const { t } = useTranslation()
  const { colors } = useTheme()
  return (
    <View style={styles.codeWrap}>
      <View style={styles.codeRow} accessible accessibilityRole="text" accessibilityLabel={t('copyd_code_a11y', { digits: code.split('').join(', ') })}>
        {code.split('').map((digit, i) => (
          <View key={i} style={[styles.digit, { backgroundColor: colors.fill, borderColor: colors.separator }]}>
            <Text style={[styles.digitText, { color: colors.textPrimary }]} allowFontScaling={false}>{digit}</Text>
          </View>
        ))}
      </View>
    </View>
  )
}

const styles = StyleSheet.create({
  root: { flex: 1 },
  top: { height: 52, paddingHorizontal: spacing.sm, flexDirection: 'row', alignItems: 'center' },
  scroll: { flexGrow: 1, alignItems: 'center', justifyContent: 'center', paddingHorizontal: spacing.xl, paddingBottom: spacing.lg, gap: spacing.sm },
  art: { marginBottom: spacing.sm },
  title: { ...typography.title2, textAlign: 'center' },
  body: { ...typography.body, textAlign: 'center', maxWidth: 340 },
  actions: { paddingHorizontal: spacing.xl, paddingTop: spacing.md, gap: spacing.sm },
  codeWrap: { alignItems: 'center', gap: spacing.md, marginVertical: spacing.lg },
  codeRow: { flexDirection: 'row', gap: 10, direction: 'ltr' },
  digit: { width: 58, height: 72, borderRadius: 14, borderWidth: StyleSheet.hairlineWidth, alignItems: 'center', justifyContent: 'center' },
  digitText: { fontSize: 40, fontWeight: '700', fontVariant: ['tabular-nums'] },
})
