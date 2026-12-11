import React from 'react'
import { useLocalSearchParams } from 'expo-router'
import { ContactScreen } from '@bsv/expo-wallet-toolbox/ui'
import { MessageContactButton } from '@/components/wallet/messages/MessageContactButton'

/**
 * One saved contact. Pushed as `/contact?identityKey=…` by Contacts, Activity rows and New contact.
 * A person (not a saved address) also gets a Message button under Pay.
 */
export default function ContactRoute() {
  const { identityKey, address } = useLocalSearchParams<{ identityKey?: string | string[]; address?: string | string[] }>()
  const key = Array.isArray(identityKey) ? identityKey[0] : identityKey
  return <ContactScreen extraActions={key && !address ? <MessageContactButton identityKey={key} /> : undefined} />
}
