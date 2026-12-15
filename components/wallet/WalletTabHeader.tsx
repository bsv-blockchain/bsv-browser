import React from 'react'
import { ScreenHeader } from '@bsv/expo-wallet-toolbox/ui/components/ui/ScreenHeader'
import { BackToBrowserButton } from '@/components/wallet/BackToBrowserButton'

/**
 * The header of the app's own wallet tabs (Collectibles, Settings): the toolbox's shared
 * ScreenHeader with the way back to the Browser on the left, the title centred and
 * `trailing` on the right. The hairline shows once the content has scrolled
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
  return <ScreenHeader title={title} leading={<BackToBrowserButton />} trailing={trailing} scrolled={scrolled} />
}
