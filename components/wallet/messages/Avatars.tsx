/**
 * Faces in Messages. Other people are drawn as the Contacts screens draw them (ContactSigil: their
 * saved or certified photo, else their sigil); you are drawn as the wallet header draws the open
 * profile (UserAvatar). A group is a small stack of 2 or 3 of its members. Plain, memoised pieces:
 * the caller passes `avatarOf` (from usePeople) so no row reads contacts itself.
 */
import React from 'react'
import { Image, StyleSheet, Text, View } from 'react-native'
import { useTranslation } from 'react-i18next'
import { Ionicons } from '@expo/vector-icons'
import { useTheme } from '@bsv/expo-wallet-toolbox/core/theme/ThemeContext'
import ContactSigil from '@bsv/expo-wallet-toolbox/ui/components/wallet/ContactSigil'
import { initials, spaceHue } from './spaceModel'
import type { NameKind } from './nameModel'
import UserAvatar from '@bsv/expo-wallet-toolbox/ui/components/wallet/UserAvatar'
import { counterpartyHue } from '@bsv/expo-wallet-toolbox/core/pay/counterparty'
import { sigilPalette } from '@bsv/expo-wallet-toolbox/core/theme/sigilPalette'

/**
 * A person's sigil hue as a thin decorative accent (a quote's bar), never on text: the palette's
 * symbol tone for the surface it sits on (`dark`: a dark surface, so the bright tone).
 */
/** A person's name in the theme's colours: a generated name is secondary, everything else primary. Never a hue. */
export const nameColour = (kind: NameKind | undefined, colors: { textPrimary: string; textSecondary: string }): string => (kind === 'generated' ? colors.textSecondary : colors.textPrimary)

export const personAccent = (person: string, dark: boolean): string => sigilPalette(counterpartyHue({ kind: 'identityKey', value: person }), dark).foreground

/** A face is decoration: the name is always written beside it, so screen readers skip it. */
const hidden = { accessibilityElementsHidden: true, importantForAccessibility: 'no-hide-descendants' } as const

/** A small circle with sparkles at an agent's avatar corner. */
function AgentMark({ size }: { size: number }) {
  const { colors } = useTheme()
  const d = Math.max(14, Math.round(size * 0.4))
  return (
    <View style={[styles.agentMark, { width: d, height: d, borderRadius: d / 2, backgroundColor: colors.textPrimary, borderColor: colors.background }]}>
      <Ionicons name="sparkles" size={Math.round(d * 0.6)} color={colors.background} />
    </View>
  )
}

export const Avatar = React.memo(function Avatar({ person, me, avatarUrl, size = 40, agent = false }: { person: string; me?: string; avatarUrl?: string; size?: number; agent?: boolean }) {
  return (
    <View {...hidden}>
      {me && person === me ? <UserAvatar size={size} /> : <ContactSigil identityKey={person} avatarUrl={avatarUrl} size={size} radius={size / 2} />}
      {agent && !(me && person === me) && <AgentMark size={size} />}
    </View>
  )
})

/** "Agent" beside a name: a small tag. Spoken names carry it too: "Name, agent" (see agentLabel). */
export const AgentTag = React.memo(function AgentTag() {
  const { t } = useTranslation()
  const { colors } = useTheme()
  return (
    <View style={[styles.tag, { backgroundColor: colors.fillSecondary }]} importantForAccessibility="no-hide-descendants" accessibilityElementsHidden>
      <Ionicons name="sparkles" size={10} color={colors.textSecondary} />
      <Text style={{ color: colors.textSecondary, fontSize: 11, fontWeight: '700' }} maxFontSizeMultiplier={1.4}>{t('msg_agent')}</Text>
    </View>
  )
})

/** Where each member sits in a stack of two or three, as fractions of the stack's size. */
const SPOTS: Record<number, { x: number; y: number }[]> = {
  2: [{ x: 0, y: 0 }, { x: 0.38, y: 0.38 }],
  3: [{ x: 0.19, y: 0 }, { x: 0, y: 0.38 }, { x: 0.38, y: 0.38 }]
}

/**
 * A workspace is its picture, else a rounded tile with its initials in the workspace's own colour (from
 * its id, toned like people's faces, so tiles side by side tell apart); a channel is a tile with # (a
 * padlock when private).
 */
export const SpaceTile = React.memo(function SpaceTile({ kind, id, name, isPrivate, icon, size = 44 }: { kind: 'workspace' | 'channel'; id?: string; name?: string; isPrivate?: boolean; icon?: string; size?: number }) {
  const { colors, isDark } = useTheme()
  const workspace = kind === 'workspace'
  const tone = workspace ? sigilPalette(spaceHue(id ?? name ?? ''), isDark) : undefined
  const fg = tone ? tone.foreground : colors.textPrimary
  return (
    <View {...hidden} style={[styles.solo, { width: size, height: size, borderRadius: size * 0.28, backgroundColor: tone ? tone.background : colors.fillSecondary }]}>
      {workspace && icon ? (
        <Image source={{ uri: icon }} style={{ width: size, height: size, borderRadius: size * 0.28 }} resizeMode="cover" />
      ) : workspace ? (
        <Text style={{ color: fg, fontSize: size * 0.4, fontWeight: '700' }} allowFontScaling={false}>{initials(name ?? '')}</Text>
      ) : isPrivate ? (
        <Ionicons name="lock-closed" size={size * 0.4} color={fg} />
      ) : (
        <Text style={{ color: fg, fontSize: size * 0.5, fontWeight: '600' }} allowFontScaling={false}>#</Text>
      )}
    </View>
  )
})

/** A chat's face: the other person; you for a chat with just you; for a group, up to three members stacked; a tile for a workspace or channel. */
export const ChatAvatar = React.memo(function ChatAvatar({ chat, me, avatarOf, size = 44, agent = false }: { chat: { id?: string; others: string[]; persons: string[]; name?: string; kind?: string; x?: { private?: boolean; icon?: string } }; me?: string; avatarOf: (key: string) => string | undefined; size?: number; agent?: boolean }) {
  const { colors } = useTheme()
  if (chat.kind === 'workspace' || chat.kind === 'channel') return <SpaceTile kind={chat.kind} id={chat.id} name={chat.name} isPrivate={chat.x?.private} icon={chat.x?.icon} size={size} />
  const group = chat.others.length > 1 || !!chat.name
  if (!group) {
    const person = chat.others[0] ?? me ?? ''
    return <Avatar person={person} me={me} avatarUrl={avatarOf(person)} size={size} agent={agent} />
  }
  const members = [...chat.others, ...chat.persons.filter(p => !chat.others.includes(p))].slice(0, 3)
  if (members.length < 2) return <View {...hidden} style={[styles.solo, { width: size, height: size, borderRadius: size / 2, backgroundColor: colors.fillSecondary }]}><Ionicons name="people-outline" size={size * 0.5} color={colors.textPrimary} /></View>
  const face = Math.round(size * 0.6)
  const spots = SPOTS[members.length]
  return (
    <View {...hidden} style={{ width: size, height: size }}>
      {members.map((person, i) => (
        <View key={person} style={[styles.ring, { start: spots[i].x * size, top: spots[i].y * size, width: face + 4, height: face + 4, borderRadius: (face + 4) / 2, backgroundColor: colors.background, marginStart: -2, marginTop: -2, zIndex: members.length - i }]}>
          <Avatar person={person} me={me} avatarUrl={avatarOf(person)} size={face} />
        </View>
      ))}
    </View>
  )
})

const styles = StyleSheet.create({
  agentMark: { position: 'absolute', end: -2, bottom: -2, alignItems: 'center', justifyContent: 'center', borderWidth: 1.5 },
  tag: { flexDirection: 'row', alignItems: 'center', gap: 3, paddingHorizontal: 6, paddingVertical: 1, borderRadius: 999 },
  ring: { position: 'absolute', alignItems: 'center', justifyContent: 'center' },
  solo: { alignItems: 'center', justifyContent: 'center' }
})
