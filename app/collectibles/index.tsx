import React from 'react'
import { CollectiblesScreen } from '@/components/wallet/collectibles/CollectiblesScreen'

/**
 * Every collection of collectibles, pushed over the wallet from Activity's Collectibles row, so
 * back returns there. A collection is /collectibles/<id> (app/collectibles/[collection].tsx).
 */
export default function CollectiblesRoute() {
  return <CollectiblesScreen />
}
