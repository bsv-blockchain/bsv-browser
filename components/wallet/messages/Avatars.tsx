/**
 * Faces in Messages. Other people are drawn as the Contacts screens draw them (ContactSigil: their
 * saved or certified photo, else their sigil); you are drawn as the wallet header draws the open
 * profile (UserAvatar). A group is a small stack of 2 or 3 of its members. Plain, memoised pieces:
 * the caller passes `avatarOf` (from usePeople) so no row reads contacts itself.
 */
import React from 'react'
import { StyleSheet, View } from 'react-native'
import { Ionicons } from '@expo/vector-icons'
import { useTheme } from '@bsv/expo-wallet-toolbox/core/theme/ThemeContext'
import ContactSigil from '@bsv/expo-wallet-toolbox/ui/components/wallet/ContactSigil'
import UserAvatar from '@bsv/expo-wallet-toolbox/ui/components/wallet/UserAvatar'

/** A face is decoration: the name is always written beside it, so screen readers skip it. */
const hidden = { accessibilityElementsHidden: true, importantForAccessibility: 'no-hide-descendants' } as const

export const Avatar = React.memo(function Avatar({ person, me, avatarUrl, size = 40 }: { person: string; me?: string; avatarUrl?: string; size?: number }) {
  return (
    <View {...hidden}>
      {me && person === me ? <UserAvatar size={size} /> : <ContactSigil identityKey={person} avatarUrl={avatarUrl} size={size} radius={size / 2} />}
    </View>
  )
})

/** Where each member sits in a stack of two or three, as fractions of the stack's size. */
const SPOTS: Record<number, { x: number; y: number }[]> = {
  2: [{ x: 0, y: 0 }, { x: 0.38, y: 0.38 }],
  3: [{ x: 0.19, y: 0 }, { x: 0, y: 0.38 }, { x: 0.38, y: 0.38 }]
}

/** A chat's face: the other person; you for a chat with just you; for a group, up to three members stacked. */
export const ChatAvatar = React.memo(function ChatAvatar({ chat, me, avatarOf, size = 44 }: { chat: { others: string[]; persons: string[]; name?: string }; me?: string; avatarOf: (key: string) => string | undefined; size?: number }) {
  const { colors } = useTheme()
  const group = chat.others.length > 1 || !!chat.name
  if (!group) {
    const person = chat.others[0] ?? me ?? ''
    return <Avatar person={person} me={me} avatarUrl={avatarOf(person)} size={size} />
  }
  const members = [...chat.others, ...chat.persons.filter(p => !chat.others.includes(p))].slice(0, 3)
  if (members.length < 2) return <View {...hidden} style={[styles.solo, { width: size, height: size, borderRadius: size / 2, backgroundColor: colors.fillSecondary }]}><Ionicons name="people-outline" size={size * 0.5} color={colors.textPrimary} /></View>
  const face = Math.round(size * 0.6)
  const spots = SPOTS[members.length]
  return (
    <View {...hidden} style={{ width: size, height: size }}>
      {members.map((person, i) => (
        <View key={person} style={[styles.ring, { left: spots[i].x * size, top: spots[i].y * size, width: face + 4, height: face + 4, borderRadius: (face + 4) / 2, backgroundColor: colors.background, marginLeft: -2, marginTop: -2, zIndex: members.length - i }]}>
          <Avatar person={person} me={me} avatarUrl={avatarOf(person)} size={face} />
        </View>
      ))}
    </View>
  )
})

const styles = StyleSheet.create({
  ring: { position: 'absolute', alignItems: 'center', justifyContent: 'center' },
  solo: { alignItems: 'center', justifyContent: 'center' }
})
