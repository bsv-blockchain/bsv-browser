import React from 'react'
import { I18nManager, StyleSheet, TouchableOpacity } from 'react-native'
import { Ionicons } from '@expo/vector-icons'
import { router } from 'expo-router'
import { useTranslation } from 'react-i18next'
import { useTheme } from '@bsv/expo-wallet-toolbox/core/theme/ThemeContext'

/**
 * The wallet is a sub-screen here, not the app's home. `/` is the Browser, so
 * this is the one thing the library cannot supply: a way back out to it. Every
 * wallet tab carries it in its header's top-left.
 *
 * dismissTo, not replace: the Browser is already below the wallet (AddressBar
 * pushes /wallet), so popping back to it plays the pop animation — the Browser
 * comes in from the left, which is what leaving reads as. `replace` swaps the
 * top of the stack instead and animates forward, so going back looked like
 * going deeper. Same POP_TO reasoning as the deep-link handler (51d224e).
 */
export function BackToBrowserButton() {
  const { colors } = useTheme()
  const { t } = useTranslation()
  return (
    <TouchableOpacity
      onPress={leaveWallet}
      style={[styles.back, { backgroundColor: colors.surfaceRaised }]}
      accessibilityRole="button"
      accessibilityLabel={t('back_to_browser')}
      hitSlop={6}
    >
      <Ionicons name={I18nManager.isRTL ? 'chevron-forward' : 'chevron-back'} size={22} color={colors.textPrimary} />
    </TouchableOpacity>
  )
}

/** Back to the Browser, from any wallet tab. */
export function leaveWallet() {
  router.dismissTo('/')
}

const styles = StyleSheet.create({
  back: {
    width: 40,
    height: 40,
    borderRadius: 20,
    alignItems: 'center',
    justifyContent: 'center'
  }
})
