import React from 'react'
import { ScreenHeader } from '@bsv/expo-wallet-toolbox/ui/components/ui/ScreenHeader'
import ProfileButton from '@bsv/expo-wallet-toolbox/ui/components/wallet/ProfileButton'

/**
 * The header of the app's own wallet tabs (Messages, Settings): the toolbox's shared
 * ScreenHeader with the open profile's avatar on the left (it switches profile, as on every
 * wallet tab), the title centred and `trailing` on the right. The hairline shows once the content has scrolled
 * (`scrolled`, from useHeaderScroll), as on every other wallet screen. `center` replaces the title
 * with something pressable (Messages' view switcher).
 */
export function WalletTabHeader({
  title,
  center,
  trailing,
  scrolled
}: {
  title: string
  center?: React.ReactNode
  trailing?: React.ReactNode
  scrolled?: boolean
}) {
  return <ScreenHeader title={title} center={center} leading={<ProfileButton />} trailing={trailing} scrolled={scrolled} />
}
