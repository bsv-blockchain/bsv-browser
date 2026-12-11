import React from 'react'
import { ContactsScreen } from '@bsv/expo-wallet-toolbox/ui'
import ProfileButton from '@bsv/expo-wallet-toolbox/ui/components/wallet/ProfileButton'

/** The Contacts tab: saved people. Top-left, the profile's avatar (switch profile) in place of a back button. */
export default function ContactsTab() {
  return <ContactsScreen inTabs hideBack topLeft={<ProfileButton />} />
}
