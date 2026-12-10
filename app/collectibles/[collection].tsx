import React from 'react'
import { useLocalSearchParams } from 'expo-router'
import { CollectiblesScreen } from '@/components/wallet/collectibles/CollectiblesScreen'

/**
 * One collection of collectibles, pushed from the Collectibles tab as `/collectibles/<id>`.
 * `?item=<txid.vout>` opens one item full screen, so it can be linked to.
 */
export default function CollectionRoute() {
  const { collection } = useLocalSearchParams<{ collection: string }>()
  return <CollectiblesScreen collectionId={typeof collection === 'string' ? collection : ''} />
}
