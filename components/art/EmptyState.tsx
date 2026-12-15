/**
 * An empty screen, the way BSV Wallet draws one: a picture, a line that says
 * which kind of empty this is (nothing yet / nothing matches), and the single
 * most useful thing to do about it. The picture is decoration; the title and
 * body carry the meaning, so the title is announced as a heading. The action is
 * desktop's empty-state button: a tonal pill (the shared Button, secondary).
 */
import React from 'react'
import { BalancedText } from '@/components/ui/BalancedText'
import { StyleSheet, View } from 'react-native'
import Animated, { FadeIn, useReducedMotion } from 'react-native-reanimated'
import { useTheme } from '@bsv/expo-wallet-toolbox/core/theme/ThemeContext'
import { spacing, typography, radii } from '@bsv/expo-wallet-toolbox/core/theme/tokens'
import { Button } from '@bsv/expo-wallet-toolbox/ui/components/ui/Button'

export interface EmptyStateAction {
  label: string
  onPress: () => void
}

export function EmptyState({
  art,
  title,
  body,
  action,
  compact = false,
  children
}: {
  art?: React.ReactNode
  title: string
  body?: string
  action?: EmptyStateAction
  /** less vertical room, for an empty state inside a sheet section */
  compact?: boolean
  /** More than one action (a request's Accept and Decline): drawn under the title, body and `action` */
  children?: React.ReactNode
}) {
  const { colors } = useTheme()
  const reduced = useReducedMotion()
  return (
    <Animated.View
      entering={reduced ? undefined : FadeIn.duration(260)}
      style={[styles.container, compact && styles.compact]}
    >
      {art ? <View style={[styles.art, compact && styles.artCompact]}>{art}</View> : null}
      {/* balanced: lines of near-equal length beside the picture */}
      <BalancedText style={[styles.title, { color: colors.textPrimary }]} accessibilityRole="header">
        {title}
      </BalancedText>
      {body ? <BalancedText style={[styles.body, { color: colors.textSecondary }]}>{body}</BalancedText> : null}
      {action ? (
        <Button
          label={action.label}
          onPress={action.onPress}
          variant="secondary"
          size="medium"
          haptic="tap"
          style={[styles.button, compact && styles.buttonCompact]}
        />
      ) : null}
      {children}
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
  artCompact: {
    marginBottom: spacing.lg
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
  // desktop: mt 3 (24), a pill
  button: {
    marginTop: spacing.xxl,
    borderRadius: radii.pill
  },
  buttonCompact: {
    marginTop: spacing.lg
  }
})
