import React from 'react'
import { router } from 'expo-router'
import { useTranslation } from 'react-i18next'
import { HeaderBackButton } from '@bsv/expo-wallet-toolbox/ui/components/ui/ScreenHeader'

/**
 * The wallet is a sub-screen here, not the app's home. `/` is the Browser, so
 * this is the one thing the library cannot supply: a way back out to it. The
 * wallet bar's Browser button, the edge swipe and the Browser's own screens call
 * leaveWallet; the round button is for any screen that needs it in its header.
 *
 * dismissTo, not replace: the Browser is already below the wallet (AddressBar
 * pushes /wallet), so popping back to it plays the pop animation — the Browser
 * comes in from the left, which is what leaving reads as. `replace` swaps the
 * top of the stack instead and animates forward, so going back looked like
 * going deeper. Same POP_TO reasoning as the deep-link handler (51d224e).
 */
export function BackToBrowserButton() {
  const { t } = useTranslation()
  return <HeaderBackButton onPress={leaveWallet} accessibilityLabel={t('back_to_browser')} />
}

/** Back to the Browser, from any wallet tab. */
export function leaveWallet() {
  router.dismissTo('/')
}
