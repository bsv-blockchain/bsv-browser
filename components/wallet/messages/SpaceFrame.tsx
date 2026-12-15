/**
 * The frame and fields shared by the workspace and channel screens: the wallet's screen header
 * on the canvas gradient, a keyboard-aware scroll, a labelled text field, and a pinned button.
 */
import React, { useCallback, useRef } from 'react'
import { useFocusEffect } from 'expo-router'
import { InteractionManager, KeyboardAvoidingView, Platform, ScrollView, StyleSheet, Text, TextInput, View, type TextInputProps } from 'react-native'
import { useSafeAreaInsets } from 'react-native-safe-area-context'
import { useTheme } from '@bsv/expo-wallet-toolbox/core/theme/ThemeContext'
import { radii, spacing, typography } from '@bsv/expo-wallet-toolbox/core/theme/tokens'
import ScreenGradient from '@bsv/expo-wallet-toolbox/ui/components/ui/ScreenGradient'
import { WalletScreenHeader } from '@/components/wallet/WalletScreenHeader'

/**
 * The keyboard lifts the footer: iOS pads; Android pads too from 15 on (edge to edge, where
 * adjustResize no longer resizes the window), and earlier versions resize the window themselves.
 */
export const KEYBOARD_PADS = Platform.OS === 'ios' || (Platform.OS === 'android' && Number(Platform.Version) >= 35)

/**
 * A ref for the screen's first field, focused once the screen has finished arriving (autoFocus alone
 * can be lost to the entering transition on Android), so the keyboard is up with the cursor in it.
 */
export function useAutoFocus(enabled = true) {
  const ref = useRef<TextInput>(null)
  useFocusEffect(
    useCallback(() => {
      if (!enabled) return undefined
      let timer: ReturnType<typeof setTimeout> | undefined
      const task = InteractionManager.runAfterInteractions(() => {
        timer = setTimeout(() => ref.current?.focus(), 120)
      })
      return () => {
        task.cancel()
        if (timer) clearTimeout(timer)
      }
    }, [enabled])
  )
  return ref
}

export function Frame({ title, trailing, onBack, footer, scroll = true, children }: { title: string; trailing?: React.ReactNode; onBack?: () => void; footer?: React.ReactNode; scroll?: boolean; children: React.ReactNode }) {
  const { colors } = useTheme()
  const insets = useSafeAreaInsets()
  return (
    <KeyboardAvoidingView style={{ flex: 1, paddingTop: insets.top }} behavior={KEYBOARD_PADS ? 'padding' : undefined}>
      <ScreenGradient from={colors.canvasTop} to={colors.canvasBase} height={360} />
      <WalletScreenHeader title={title} trailing={trailing} onBack={onBack} />
      {scroll ? (
        <ScrollView contentContainerStyle={{ padding: spacing.lg, gap: spacing.lg, flexGrow: 1 }} keyboardShouldPersistTaps="handled">{children}</ScrollView>
      ) : (
        <View style={{ flex: 1 }}>{children}</View>
      )}
      {footer ? <View style={{ paddingHorizontal: spacing.lg, paddingTop: spacing.sm, paddingBottom: Math.max(insets.bottom, spacing.md) }}>{footer}</View> : null}
    </KeyboardAvoidingView>
  )
}

export function Field({ label, hint, inputRef, ...props }: TextInputProps & { label: string; hint?: string; inputRef?: React.Ref<TextInput> }) {
  const { colors } = useTheme()
  return (
    <View style={{ gap: spacing.xs }}>
      <Text style={[typography.footnote, { color: colors.textSecondary, fontWeight: '600', marginHorizontal: spacing.xs }]} maxFontSizeMultiplier={1.6}>{label}</Text>
      <TextInput ref={inputRef} accessibilityLabel={label} placeholderTextColor={colors.textTertiary} maxFontSizeMultiplier={1.8} {...props} style={[typography.body, styles.input, { color: colors.textPrimary, backgroundColor: colors.surfaceRaised }, props.style]} />
      {hint ? <Text style={[typography.footnote, { color: colors.textTertiary, marginHorizontal: spacing.xs }]} maxFontSizeMultiplier={1.6}>{hint}</Text> : null}
    </View>
  )
}

const styles = StyleSheet.create({
  input: { borderRadius: radii.lg, paddingHorizontal: spacing.lg, paddingVertical: spacing.md, minHeight: 48 }
})
