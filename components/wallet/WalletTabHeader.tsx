import React from 'react'
import { ScreenHeader } from '@bsv/expo-wallet-toolbox/ui/components/ui/ScreenHeader'

/**
 * The header of the app's own wallet tabs (Messages, Settings): the toolbox's shared
 * ScreenHeader with the title centred and `trailing` on the right. The way back to the
 * Browser is the bar's Browser button, so the left is empty. The hairline shows once the content has scrolled
 * (`scrolled`, from useHeaderScroll), as on every other wallet screen.
 */
export function WalletTabHeader({
  title,
  trailing,
  scrolled
}: {
  title: string
  trailing?: React.ReactNode
  scrolled?: boolean
}) {
  return <ScreenHeader title={title} trailing={trailing} scrolled={scrolled} />
}
