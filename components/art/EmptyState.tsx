/**
 * An empty screen, the way BSV Wallet draws one: a picture, a line that says
 * which kind of empty this is (nothing yet / nothing matches), and the single
 * most useful thing to do about it. The picture is decoration; the title and
 * body carry the meaning, so the title is announced as a heading.
 */
import React from 'react'
import { BalancedText } from '@/components/ui/BalancedText'
import { StyleSheet, Text, View } from 'react-native'
import Animated, { FadeIn, useReducedMotion } from 'react-native-reanimated'
import { useTheme } from '@bsv/expo-wallet-toolbox/core/theme/ThemeContext'
import { spacing, typography, radii } from '@bsv/expo-wallet-toolbox/core/theme/tokens'
import PressableScale from '@bsv/expo-wallet-toolbox/ui/components/ui/PressableScale'

export interface EmptyStateAction {
  label: string
  onPress: () => void
}

export function EmptyState({
  art,
  title,
  body,
  action,
  compact = false
}: {
  art?: React.ReactNode
  title: string
  body?: string
  action?: EmptyStateAction
  /** less vertical room, for an empty state inside a sheet section */
  compact?: boolean
}) {
  const { colors } = useTheme()
  const reduced = useReducedMotion()
  return (
    <Animated.View
      entering={reduced ? undefined : FadeIn.duration(260)}
      style={[styles.container, compact && styles.compact]}
    >
      {art ? <View style={styles.art}>{art}</View> : null}
      {/* balanced: lines of near-equal length beside the picture */}
      <BalancedText style={[styles.title, { color: colors.textPrimary }]} accessibilityRole="header">
        {title}
      </BalancedText>
      {body ? <BalancedText style={[styles.body, { color: colors.textSecondary }]}>{body}</BalancedText> : null}
      {action ? (
        <PressableScale
          onPress={action.onPress}
          haptic="tap"
          style={[styles.button, { borderColor: colors.separator, backgroundColor: colors.backgroundElevated }]}
        >
          <Text style={[styles.buttonLabel, { color: colors.textPrimary }]}>{action.label}</Text>
        </PressableScale>
      ) : null}
    </Animated.View>
  )
}

const styles = StyleSheet.create({
  container: {
    flexGrow: 1,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: spacing.xxl,
    paddingVertical: spacing.xxxl
  },
  compact: {
    paddingVertical: spacing.xl
  },
  art: {
    marginBottom: spacing.xl
  },
  title: {
    ...typography.headline,
    textAlign: 'center'
  },
  body: {
    ...typography.subhead,
    textAlign: 'center',
    marginTop: spacing.xs,
    maxWidth: 300
  },
  button: {
    marginTop: spacing.xl,
    minHeight: 44,
    paddingHorizontal: spacing.xl,
    justifyContent: 'center',
    borderRadius: radii.pill,
    borderWidth: StyleSheet.hairlineWidth
  },
  buttonLabel: {
    ...typography.subhead,
    fontWeight: '600'
  }
})
