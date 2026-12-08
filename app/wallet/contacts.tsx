import React from 'react'
import { ContactsScreen } from '@bsv/expo-wallet-toolbox/ui'
import { leaveWallet } from '@/components/wallet/BackToBrowserButton'

/** The Contacts tab: saved people. Its back button leaves the wallet, like every tab's. */
export default function ContactsTab() {
  return <ContactsScreen onBack={leaveWallet} inTabs />
}
