import React from 'react'
import { useLocalSearchParams } from 'expo-router'
import { ContactScreen } from '@bsv/expo-wallet-toolbox/ui'
import { View } from 'react-native'
import { spacing } from '@bsv/expo-wallet-toolbox/core/theme/tokens'
import { MessageContactButton } from '@/components/wallet/messages/MessageContactButton'
import { InCommon } from '@/components/wallet/messages/InCommon'

/**
 * One saved contact. Pushed as `/contact?identityKey=…` by Contacts, Activity rows and New contact.
 * A person (not a saved address) also gets a Message button under Pay, and the workspaces and
 * channels you share with them (InCommon).
 */
export default function ContactRoute() {
  const { identityKey, address } = useLocalSearchParams<{ identityKey?: string | string[]; address?: string | string[] }>()
  const key = Array.isArray(identityKey) ? identityKey[0] : identityKey
  return <ContactScreen extraActions={key && !address ? <View style={{ gap: spacing.xl }}><MessageContactButton identityKey={key} /><InCommon person={key} /></View> : undefined} />
}
