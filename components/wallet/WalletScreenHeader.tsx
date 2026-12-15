import React from 'react'
import { router } from 'expo-router'
import { ScreenHeader } from '@bsv/expo-wallet-toolbox/ui/components/ui/ScreenHeader'

/**
 * The header of a pushed wallet screen the app draws itself (Wallet access, Blocked apps,
 * a collection, Backup check): the toolbox's shared ScreenHeader, with the round back
 * button, the title centred and `trailing` on the right. The hairline shows once the
 * content has scrolled (`scrolled`, from useHeaderScroll).
 */
export function WalletScreenHeader({
  title,
  onBack,
  trailing,
  scrolled
}: {
  title: string
  onBack?: () => void
  trailing?: React.ReactNode
  scrolled?: boolean
}) {
  return <ScreenHeader title={title} onBack={onBack ?? (() => router.back())} trailing={trailing} scrolled={scrolled} />
}
