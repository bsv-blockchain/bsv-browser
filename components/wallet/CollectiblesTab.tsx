/**
 * The Collectibles tab (app/wallet/collectibles.tsx): every 1Sat Ordinal in the wallet, grouped
 * into collections. The screen itself is components/wallet/collectibles/CollectiblesScreen.tsx,
 * shared with a collection's own screen (app/collectibles/[collection].tsx).
 */
import React from 'react'
import { CollectiblesScreen } from '@/components/wallet/collectibles/CollectiblesScreen'

export function CollectiblesTab() {
  return <CollectiblesScreen />
}

export default CollectiblesTab
