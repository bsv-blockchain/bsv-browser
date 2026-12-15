/**
 * Threads (/messages/threads): the threads you follow, with unread ones first and then the newest
 * reply first. Each row names where the thread is, shows the message it's under (when this device
 * has it loaded), the faces, the reply count and when the last reply came. No per-row async work:
 * everything comes from the snapshot and the chats' loaded messages.
 */
import React, { useMemo } from 'react'
import { FlatList, Pressable, StyleSheet, Text, View } from 'react-native'
import { router } from 'expo-router'
import { useTranslation } from 'react-i18next'
import { useSafeAreaInsets } from 'react-native-safe-area-context'
import { useTheme } from '@bsv/expo-wallet-toolbox/core/theme/ThemeContext'
import { radii, spacing, typography } from '@bsv/expo-wallet-toolbox/core/theme/tokens'
import ScreenGradient from '@bsv/expo-wallet-toolbox/ui/components/ui/ScreenGradient'
import { ChatArt } from '@/components/art/ChatArt'
import { EmptyState } from '@/components/art/EmptyState'
import { WalletScreenHeader } from '@/components/wallet/WalletScreenHeader'
import { relativeTime } from '@/utils/relativeTime'
import { Avatar } from './Avatars'
import { plain } from './core/format'
import { useMessages, useMessagesOnScreen } from './messagesStore'
import { chatTitle, usePeople } from './names'
import { orderThreads, threadKey } from './spaceModel'

interface Item {
  key: string
  chat: string
  parent: string
  where: string
  who: string
  excerpt: string
  faces: string[]
  count: number
  unread: number
  when: string
}

const ThreadRow = React.memo(function ThreadRow({ item, me, avatarOf }: { item: Item; me: string; avatarOf: (k: string) => string | undefined }) {
  const { t } = useTranslation()
  const { colors } = useTheme()
  const replies = item.count === 1 ? t('msg_one_reply') : t('msg_replies', { count: item.count })
  return (
    <Pressable
      onPress={() => router.push({ pathname: '/messages/thread', params: { chat: item.chat, parent: item.parent } })}
      accessibilityRole="button"
      accessibilityLabel={`${item.where}. ${item.who ? `${item.who}: ` : ''}${item.excerpt}. ${replies}. ${t('msg_last_reply', { time: item.when })}${item.unread ? `. ${t('msg_unread_count', { count: item.unread })}` : ''}`}
      style={({ pressed }) => [styles.row, { backgroundColor: pressed ? colors.fillTertiary : 'transparent' }]}
    >
      <View style={styles.faces} importantForAccessibility="no-hide-descendants">
        {item.faces.slice(0, 3).map((p, i) => (
          <View key={p} style={[styles.face, { backgroundColor: colors.canvasBase, marginStart: i ? -10 : 0 }]}><Avatar person={p} me={me} avatarUrl={avatarOf(p)} size={28} /></View>
        ))}
      </View>
      <View style={{ flex: 1, minWidth: 0, gap: 2 }}>
        <Text style={[typography.footnote, { color: colors.textSecondary }]} numberOfLines={1} maxFontSizeMultiplier={1.6}>{item.where}</Text>
        <Text style={[typography.headline, { color: colors.textPrimary, fontWeight: item.unread ? '700' : '600' }]} numberOfLines={2} maxFontSizeMultiplier={1.6}>{item.excerpt}</Text>
        <Text style={[typography.footnote, { color: colors.textSecondary }]} numberOfLines={1} maxFontSizeMultiplier={1.6}>{`${replies} · ${t('msg_last_reply', { time: item.when })}`}</Text>
      </View>
      {item.unread > 0 && <View style={[styles.badge, { backgroundColor: colors.textPrimary }]}><Text style={[styles.badgeText, { color: colors.background }]}>{item.unread}</Text></View>}
    </Pressable>
  )
})

/** The followed threads as a list: the Threads chip on the Messages tab shows it inline, and /messages/threads is the same list under a header. */
export function ThreadsList() {
  const { t, i18n } = useTranslation()
  const { messenger, snapshot } = useMessages()
  useMessagesOnScreen()
  const { nameOf, avatarOf } = usePeople()
  const me = snapshot.me?.w ?? ''

  const items = useMemo<Item[]>(() => {
    if (!messenger) return []
    return orderThreads(snapshot.threads).map((th, index) => {
      const chat = snapshot.chats.find(c => c.id === th.chat)
      // The chat's loaded messages (sync); an older parent that isn't loaded shows the place alone. Only the
      // first threads' chats start loading: messagesOf for every row would read pages of every chat at once.
      const parent = (index < 20 ? messenger.messagesOf(th.chat) : messenger.peekMessages(th.chat)).find(m => m.id === th.parent)
      const text = parent ? (parent.markdown ? plain(parent.markdown, nameOf) : parent.body).replace(/\s+/g, ' ').trim() : ''
      return {
        key: threadKey(th),
        chat: th.chat,
        parent: th.parent,
        where: chat ? chatTitle(chat, nameOf, t('msg_just_you')) : '',
        who: parent ? (parent.own ? t('msg_you') : nameOf(parent.person)) : '',
        excerpt: text || t('msg_thread'),
        faces: th.persons,
        count: th.count,
        unread: th.unread,
        when: th.lastAt ? (relativeTime(Date.parse(th.lastAt), i18n.language) ?? (new Date(th.lastAt).toDateString() === new Date().toDateString()
          ? new Date(th.lastAt).toLocaleTimeString(i18n.language, { hour: 'numeric', minute: '2-digit' })
          : new Date(th.lastAt).toLocaleDateString(i18n.language, { day: 'numeric', month: 'short' }))) : ''
      }
    })
    // snapshot.rev: loaded messages change with it
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [messenger, snapshot.threads, snapshot.chats, snapshot.rev, nameOf, t, i18n.language])

  return (
    <FlatList
      data={items}
      keyExtractor={i => i.key}
      renderItem={({ item }) => <ThreadRow item={item} me={me} avatarOf={avatarOf} />}
      contentContainerStyle={{ paddingHorizontal: spacing.sm, paddingBottom: spacing.xxxl, flexGrow: 1 }}
      ListEmptyComponent={<EmptyState art={<ChatArt mode="list" />} title={t('msg_threads_empty_title')} body={t('msg_threads_empty_body')} />}
    />
  )
}

export function ThreadsScreen() {
  const { t } = useTranslation()
  const { colors } = useTheme()
  const insets = useSafeAreaInsets()
  return (
    <View style={{ flex: 1, paddingTop: insets.top }}>
      <ScreenGradient from={colors.canvasTop} to={colors.canvasBase} height={360} />
      <WalletScreenHeader title={t('msg_threads')} />
      <ThreadsList />
    </View>
  )
}

const styles = StyleSheet.create({
  row: { flexDirection: 'row', alignItems: 'center', gap: spacing.md, paddingHorizontal: spacing.md, paddingVertical: spacing.md, borderRadius: radii.lg },
  faces: { flexDirection: 'row', minWidth: 28 },
  face: { borderRadius: 16, padding: 2 },
  badge: { minWidth: 20, height: 20, paddingHorizontal: 6, borderRadius: 10, alignItems: 'center', justifyContent: 'center' },
  badgeText: { fontSize: 11, fontWeight: '700' }
})

export default ThreadsScreen
