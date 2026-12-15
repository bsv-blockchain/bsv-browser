/**
 * Pick people from your contacts (several allowed), or paste an identifier: New chat and Invite
 * people share it. It tells its screen who is picked (`onChange`); `children(persons)` draws
 * anything the screen wants under the search field (a group's name).
 */
import React, { useEffect, useMemo, useState } from 'react'
import { Pressable, StyleSheet, Text, TextInput, View } from 'react-native'
import { Ionicons } from '@expo/vector-icons'
import { useTranslation } from 'react-i18next'
import { useTheme } from '@bsv/expo-wallet-toolbox/core/theme/ThemeContext'
import { radii, spacing, typography } from '@bsv/expo-wallet-toolbox/core/theme/tokens'
import { useContactNames } from '@bsv/expo-wallet-toolbox/ui/hooks/useContactNames'
import { ContactsArt } from '@/components/art/ContactsArt'
import { EmptyState } from '@/components/art/EmptyState'
import { NoMatchArt } from '@/components/art/NoMatchArt'
import { Avatar } from './Avatars'
import { isPerson } from './core/spaces'
import { shortKey, usePeople } from './names'

export function PeoplePicker({ exclude = [], onChange, autoFocus = true, children }: { exclude?: string[]; onChange: (persons: string[]) => void; autoFocus?: boolean; children?: (persons: string[]) => React.ReactNode }) {
  const { t } = useTranslation()
  const { colors } = useTheme()
  const { contacts } = useContactNames()
  const { nameOf, avatarOf } = usePeople()
  const [picked, setPicked] = useState<string[]>([])
  const [search, setSearch] = useState('')
  const people = useMemo(() => contacts.filter(c => c.kind !== 'address' && !exclude.includes(c.identityKey)), [contacts, exclude])
  const q = search.trim().toLowerCase()
  const pasted = isPerson(search.trim()) && !exclude.includes(search.trim().toLowerCase()) ? search.trim().toLowerCase() : ''
  const shown = people.filter(c => !q || (c.name ?? '').toLowerCase().includes(q) || c.identityKey.toLowerCase().includes(q))
  const persons = useMemo(() => [...new Set([...picked, ...(pasted ? [pasted] : [])])], [picked, pasted])
  useEffect(() => onChange(persons), [persons]) // eslint-disable-line react-hooks/exhaustive-deps
  const toggle = (key: string) => setPicked(list => (list.includes(key) ? list.filter(k => k !== key) : [...list, key]))

  return (
    <View style={{ gap: spacing.md }}>
      <View style={[styles.field, { backgroundColor: colors.fillSecondary }]}>
        <Ionicons name="search" size={16} color={colors.textSecondary} />
        <TextInput value={search} onChangeText={setSearch} autoFocus={autoFocus} autoCapitalize="none" autoCorrect={false} placeholder={t('msg_new_chat_search')} placeholderTextColor={colors.textTertiary} style={[typography.body, { flex: 1, color: colors.textPrimary, paddingVertical: 10 }]} accessibilityLabel={t('msg_new_chat_search')} />
      </View>
      {pasted !== '' && picked.length > 0 && <Text style={[typography.footnote, { color: colors.textSecondary }]}>{t('msg_new_chat_pasted', { key: shortKey(pasted) })}</Text>}
      {children?.(persons)}
      <View>
        {shown.map(c => {
          const on = picked.includes(c.identityKey)
          return (
            <Pressable key={c.identityKey} onPress={() => toggle(c.identityKey)} accessibilityRole="checkbox" accessibilityLabel={c.name || nameOf(c.identityKey)} accessibilityState={{ checked: on }} style={({ pressed }) => [styles.row, pressed && { backgroundColor: colors.fillTertiary }]}>
              <Avatar person={c.identityKey} avatarUrl={c.cachedAvatarUrl || avatarOf(c.identityKey)} size={36} />
              <Text style={[typography.headline, { color: colors.textPrimary, flex: 1 }]} numberOfLines={1} maxFontSizeMultiplier={1.6}>{c.name || nameOf(c.identityKey)}</Text>
              <Ionicons name={on ? 'checkmark-circle' : 'ellipse-outline'} size={24} color={on ? colors.textPrimary : colors.textQuaternary} />
            </Pressable>
          )
        })}
        {!shown.length && !pasted && (people.length
          ? <EmptyState compact art={<NoMatchArt scale={0.7} />} title={t('msg_new_chat_no_match')} />
          : <EmptyState compact art={<ContactsArt scale={0.7} />} title={t('msg_no_contacts_title')} body={t('msg_no_contacts_body')} />)}
      </View>
    </View>
  )
}

const styles = StyleSheet.create({
  field: { flexDirection: 'row', alignItems: 'center', gap: spacing.sm, paddingHorizontal: spacing.md, borderRadius: radii.pill },
  row: { flexDirection: 'row', alignItems: 'center', gap: spacing.md, paddingVertical: spacing.sm, paddingHorizontal: spacing.sm, borderRadius: radii.md, minHeight: 52 }
})
