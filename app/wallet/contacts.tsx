import React from 'react'
import { ContactsScreen } from '@bsv/expo-wallet-toolbox/ui'
import { BackToBrowserButton } from '@/components/wallet/BackToBrowserButton'

/** The Contacts tab: saved people. Its top-left leaves the wallet, like every tab's. */
export default function ContactsTab() {
  return <ContactsScreen topLeft={<BackToBrowserButton />} inTabs />
}
