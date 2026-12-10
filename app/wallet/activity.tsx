import React from 'react'
import { useLocalSearchParams } from 'expo-router'
import { ActivityScreen } from '@bsv/expo-wallet-toolbox/ui'
import { BackToBrowserButton } from '@/components/wallet/BackToBrowserButton'

/**
 * The Activity tab: every payment, with search, filters and CSV export. `?open=<txid>` (the
 * browser's search) opens that payment's detail once it is listed.
 */
export default function ActivityTab() {
  const { open } = useLocalSearchParams<{ open?: string }>()
  return <ActivityScreen topLeft={<BackToBrowserButton />} openTxid={typeof open === 'string' && open ? open : undefined} />
}
