import React from 'react'
import { ActivityScreen } from '@bsv/expo-wallet-toolbox/ui'
import { BackToBrowserButton } from '@/components/wallet/BackToBrowserButton'

/** The Activity tab: every payment, with search, filters and CSV export. */
export default function ActivityTab() {
  return <ActivityScreen topLeft={<BackToBrowserButton />} />
}
