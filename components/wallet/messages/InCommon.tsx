/**
 * What you share with someone (core/spaces.ts `sharedSpaces`, the same as desktop), as Slack lists
 * it on a profile: the workspaces you're both in, each with its tile and name, and under it the
 * channels in it you're both in. A workspace opens its page, a channel opens the channel. Read only
 * from chats you're in, so it never says anything about a workspace or channel you aren't in, and
 * shows nothing when you share none.
 *
 * - `InCommon`: the list, in the person sheet (`compact`: at most COMPACT of each, then "N more")
 *   and on a contact's page (all of them).
 * - `InCommonLine`: "You're both in Agent Lab", where you decide about someone new (a chat request).
 */
import React, { useMemo } from 'react'
import { Pressable, StyleSheet, Text, View } from 'react-native'
import { router } from 'expo-router'
import { useTranslation } from 'react-i18next'
import { Ionicons } from '@expo/vector-icons'
import { useTheme } from '@bsv/expo-wallet-toolbox/core/theme/ThemeContext'
import { spacing, typography } from '@bsv/expo-wallet-toolbox/core/theme/tokens'
import { sharedSpaces, type SharedSpace } from './core/spaces'
import { useMessagesSelector } from './messagesStore'
import { SpaceTile } from './Avatars'

/** In the person sheet: this many workspaces, and this many channels under each, before "N more". */
const COMPACT = 3

/** The workspaces and channels you share with `person` (none for yourself, or before Messages is ready). */
export function useInCommon(person: string): SharedSpace[] {
  const me = useMessagesSelector(s => s.me?.w ?? '')
  const chats = useMessagesSelector(s => s.chats)
  // a saved contact's identifier may be written in capitals; the chats' people never are
  return useMemo(() => (me ? sharedSpaces(chats, person.toLowerCase(), me) : []), [chats, person, me])
}

/** "A, B and 2 more". Hermes has no Intl.ListFormat, so commas, and the last with "+". */
export function listOf(names: string[], max: number, more: (count: number) => string): string {
  return (names.length > max ? [...names.slice(0, max), more(names.length - max)] : names).join(', ')
}

export function InCommonLine({ person }: { person: string }) {
  const { t } = useTranslation()
  const { colors } = useTheme()
  const shared = useInCommon(person)
  if (!shared.length) return null
  return (
    <Text style={[typography.footnote, { color: colors.textSecondary, marginTop: spacing.sm, textAlign: 'center' }]} maxFontSizeMultiplier={1.8}>
      {t('msg_both_in', { list: listOf(shared.map(s => s.ws.name), 2, count => t('msg_in_common_more', { count })) })}
    </Text>
  )
}

export function InCommon({ person, compact = false, onNavigate }: { person: string; compact?: boolean; onNavigate?: () => void }) {
  const { t } = useTranslation()
  const { colors } = useTheme()
  const shared = useInCommon(person)
  if (!shared.length) return null
  const go = (to: Parameters<typeof router.push>[0]) => { onNavigate?.(); router.push(to) }
  const spaces = compact ? shared.slice(0, COMPACT) : shared
  const moreSpaces = shared.length - spaces.length
  return (
    // On a contact's page it lines up with the page's own section titles (GroupedSection); in the sheet it's a small label.
    <View style={{ gap: spacing.sm, paddingHorizontal: compact ? 0 : spacing.xl }}>
      <Text style={compact ? [typography.footnote, { color: colors.textSecondary, fontWeight: '600' }] : [typography.sectionHeader, { color: colors.textSecondary }]} accessibilityRole="header" maxFontSizeMultiplier={1.6}>{t('msg_in_common')}</Text>
      {spaces.map(s => {
        const channels = compact ? s.channels.slice(0, COMPACT) : s.channels
        const moreChannels = s.channels.length - channels.length
        return (
          <View key={s.ws.id} style={{ gap: spacing.xs }}>
            <Pressable onPress={() => go({ pathname: '/messages/workspace', params: { ws: s.ws.id } })} accessibilityRole="button" accessibilityLabel={s.ws.name} hitSlop={4}
              style={({ pressed }) => [styles.row, { opacity: pressed ? 0.6 : 1 }]}>
              <SpaceTile kind="workspace" id={s.ws.id} name={s.ws.name} icon={s.ws.icon} size={24} />
              <Text style={[typography.subhead, { color: colors.textPrimary, fontWeight: '600', flex: 1 }]} numberOfLines={1} maxFontSizeMultiplier={1.6}>{s.ws.name}</Text>
            </Pressable>
            {channels.length > 0 && (
              <View style={styles.channels}>
                {channels.map(c => (
                  <Pressable key={c.id} onPress={() => go({ pathname: '/messages/[chat]', params: { chat: c.id } })} accessibilityRole="button"
                    accessibilityLabel={c.private ? `${t('msg_in_common_private')} ${c.name}` : `#${c.name}`} hitSlop={6}
                    style={({ pressed }) => [styles.channel, { backgroundColor: colors.fillTertiary, opacity: pressed ? 0.6 : 1 }]}>
                    {c.private ? <Ionicons name="lock-closed" size={11} color={colors.textSecondary} /> : <Text style={[typography.footnote, { color: colors.textSecondary }]}>#</Text>}
                    <Text style={[typography.footnote, { color: colors.textPrimary }]} numberOfLines={1} maxFontSizeMultiplier={1.6}>{c.name}</Text>
                  </Pressable>
                ))}
                {moreChannels > 0 && <Text style={[typography.footnote, { color: colors.textSecondary, alignSelf: 'center' }]} maxFontSizeMultiplier={1.6}>{t('msg_in_common_more', { count: moreChannels })}</Text>}
              </View>
            )}
          </View>
        )
      })}
      {moreSpaces > 0 && <Text style={[typography.footnote, { color: colors.textSecondary }]} maxFontSizeMultiplier={1.6}>{t('msg_in_common_more', { count: moreSpaces })}</Text>}
    </View>
  )
}

const styles = StyleSheet.create({
  row: { flexDirection: 'row', alignItems: 'center', gap: spacing.sm, minHeight: 32 },
  channels: { flexDirection: 'row', flexWrap: 'wrap', gap: spacing.xs, paddingStart: 32 },
  channel: { flexDirection: 'row', alignItems: 'center', gap: 3, paddingHorizontal: spacing.sm, paddingVertical: 4, borderRadius: 999, maxWidth: 200 }
})
