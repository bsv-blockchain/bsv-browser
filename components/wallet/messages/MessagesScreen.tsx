/**
 * The Messages tab: requests from people who aren't contacts first, then chats, latest first.
 * New chat and a "More" menu (your devices, how long to keep messages, mark all as read, link a
 * device) in the header; touch and hold a chat for Mute, Mark as read and Leave. A port of
 * desktop's Messages list.
 */
import React, { useEffect, useMemo, useState } from 'react'
import { AccessibilityInfo, FlatList, Pressable, RefreshControl, StyleSheet, Text, TextInput, View } from 'react-native'
import { router } from 'expo-router'
import { Ionicons } from '@expo/vector-icons'
import { useTranslation } from 'react-i18next'
import { useSafeAreaInsets } from 'react-native-safe-area-context'
import { useTheme } from '@bsv/expo-wallet-toolbox/core/theme/ThemeContext'
import { radii, spacing, typography } from '@bsv/expo-wallet-toolbox/core/theme/tokens'
import { Button } from '@bsv/expo-wallet-toolbox/ui/components/ui/Button'
import ScreenGradient from '@bsv/expo-wallet-toolbox/ui/components/ui/ScreenGradient'
import { HeaderIconButton } from '@bsv/expo-wallet-toolbox/ui/components/ui/ScreenHeader'
import { showToast } from '@bsv/expo-wallet-toolbox/ui/components/ui/Toast'
import { ChatArt } from '@/components/art/ChatArt'
import { EmptyState } from '@/components/art/EmptyState'
import { NoMatchArt } from '@/components/art/NoMatchArt'
import { WalletTabHeader } from '@/components/wallet/WalletTabHeader'
import { ChatAvatar } from './Avatars'
import { keepOptions, setKeep } from './keepMessages'
import { confirmDestructive, MessagesMenuHost, showMessagesMenu, type MenuItem } from './menus'
import { useMessages } from './messagesStore'
import { chatTitle, usePeople, waitsForDevice } from './names'
import type { ChatSummary } from './core/messenger'

type Row = { kind: 'heading'; title: string } | { kind: 'chat'; chat: ChatSummary }

export function MessagesScreen() {
  const { t, i18n } = useTranslation()
  const { colors } = useTheme()
  const insets = useSafeAreaInsets()
  const { messenger, snapshot } = useMessages()
  const { nameOf, avatarOf } = usePeople()
  const [query, setQuery] = useState('')
  const [refreshing, setRefreshing] = useState(false)

  const incoming = snapshot.incoming
  const bringing = incoming ? (incoming.from ? t('msg_incoming_device', { device: incoming.from }) : t('msg_incoming_other')) : ''
  const me = snapshot.me?.w
  const percent = incoming && incoming.of > 0 ? Math.min(100, Math.round((incoming.got / incoming.of) * 100)) : 0
  // Said once when it starts (the bar itself is a polite live region too), not on every part that arrives.
  useEffect(() => {
    if (bringing) AccessibilityInfo.announceForAccessibility(bringing)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [!!incoming])

  const rows = useMemo<Row[]>(() => {
    const q = query.trim().toLowerCase()
    const match = (c: ChatSummary) => !q || chatTitle(c, nameOf, t('msg_just_you')).toLowerCase().includes(q) || (c.last?.body ?? '').toLowerCase().includes(q)
    const requests = snapshot.requests.filter(match)
    const chats = snapshot.chats.filter(match)
    const out: Row[] = []
    if (requests.length) out.push({ kind: 'heading', title: t('msg_requests', { count: requests.length }) }, ...requests.map(chat => ({ kind: 'chat' as const, chat })))
    if (requests.length && chats.length) out.push({ kind: 'heading', title: t('msg_chats') })
    out.push(...chats.map(chat => ({ kind: 'chat' as const, chat })))
    return out
  }, [snapshot, query, nameOf, t])

  const when = (iso: string) => {
    const d = new Date(iso)
    return d.toDateString() === new Date().toDateString()
      ? d.toLocaleTimeString(i18n.language, { hour: 'numeric', minute: '2-digit' })
      : d.toLocaleDateString(i18n.language, { day: 'numeric', month: 'short' })
  }

  const fail = (error: unknown) => showToast((error as Error).message, { type: 'error' })
  const rowMenu = (c: ChatSummary) => {
    if (!messenger) return
    const open = c.state !== 'left' && c.state !== 'declined'
    const items: MenuItem[] = []
    if (c.unread > 0) items.push({ key: 'read', label: t('msg_mark_read'), icon: 'checkmark-done-outline', onPress: () => void messenger.markRead(c.id).catch(fail) })
    if (open && c.state !== 'request') items.push({ key: 'mute', label: c.muted ? t('msg_unmute') : t('msg_mute'), icon: c.muted ? 'notifications-outline' : 'notifications-off-outline', onPress: () => void messenger.setMuted(c.id, !c.muted).catch(fail) })
    if (c.state === 'request') items.push({ key: 'decline', label: t('msg_decline'), icon: 'close-circle-outline', destructive: true, onPress: () => void messenger.decline(c.id).catch(fail) })
    else if (open) items.push({ key: 'leave', label: t('msg_leave'), icon: 'log-out-outline', destructive: true, onPress: () => confirmDestructive({ title: t('msg_leave_title'), message: t('msg_leave_confirm'), action: t('msg_leave'), onConfirm: () => void messenger.leave(c.id).catch(fail) }) })
    if (items.length) showMessagesMenu({ title: chatTitle(c, nameOf, t('msg_just_you')), items })
  }
  const keepMenu = () => {
    const keeping = snapshot.retentionDays
    showMessagesMenu({
      title: t('msg_keep_title'),
      subtitle: t('msg_keep_body'),
      items: keepOptions(t).map(o => ({ key: String(o.days), label: o.days === keeping ? `✓ ${o.label}` : o.label, icon: o.days === keeping ? 'checkmark-circle' : 'time-outline', onPress: () => setKeep(messenger, t, keeping, o.days, o.label) }))
    })
  }
  const moreMenu = () => {
    const items: MenuItem[] = [
      { key: 'devices', label: t('msg_your_devices'), icon: 'phone-portrait-outline', onPress: () => router.push('/messages/devices') },
      { key: 'keep', label: t('msg_keep_title'), icon: 'time-outline', onPress: keepMenu },
      { key: 'link', label: t('msg_link_device'), icon: 'link-outline', onPress: () => router.push('/your-devices' as never) }
    ]
    if (messenger && snapshot.unread > 0) items.splice(2, 0, { key: 'all', label: t('msg_mark_all_read'), icon: 'checkmark-done-outline', onPress: () => void Promise.all([...snapshot.chats, ...snapshot.requests].filter(c => c.unread > 0).map(c => messenger.markRead(c.id))).then(() => showToast(t('msg_all_read'))).catch(fail) })
    showMessagesMenu({ title: t('msg_title'), items })
  }

  const renderRow = ({ item }: { item: Row }) => {
    if (item.kind === 'heading') return <Text style={[styles.heading, { color: colors.textSecondary }]} accessibilityRole="header">{item.title}</Text>
    const c = item.chat
    const title = chatTitle(c, nameOf, t('msg_just_you'))
    const group = c.others.length > 1 || !!c.name
    const preview =
      c.state === 'request' ? t('msg_request_preview')
      : !c.last && waitsForDevice(c, snapshot.me?.d) ? t('msg_waiting_device')
      : c.state === 'waiting' || c.state === 'joining' ? t('msg_waiting_preview')
      : c.last ? `${c.last.own ? `${t('msg_you')}: ` : group ? `${nameOf(c.last.person)}: ` : ''}${c.last.kind === 'payment' ? t('msg_payment_preview') : c.last.body}`
      : t('msg_no_messages_preview')
    return (
      <Pressable
        onPress={() => router.push({ pathname: '/messages/[chat]', params: { chat: c.id } })}
        onLongPress={() => rowMenu(c)}
        delayLongPress={350}
        accessibilityHint={t('msg_row_hint')}
        accessibilityActions={[{ name: 'actions', label: t('msg_more') }]}
        onAccessibilityAction={() => rowMenu(c)}
        style={({ pressed }) => [styles.row, { backgroundColor: pressed ? colors.fillTertiary : 'transparent' }]}
        accessibilityRole="button"
        accessibilityLabel={`${title}. ${preview}${c.unread ? `. ${t('msg_unread_count', { count: c.unread })}` : ''}`}
      >
        <ChatAvatar chat={c} me={me} avatarOf={avatarOf} size={44} />
        <View style={styles.rowText}>
          <View style={styles.rowTop}>
            <Text style={[typography.headline, { color: colors.textPrimary, flex: 1, fontWeight: c.unread ? '700' : '600' }]} numberOfLines={1}>{title}</Text>
            <Text style={[typography.footnote, { color: colors.textSecondary }]}>{when(c.lastAt)}</Text>
          </View>
          <View style={styles.rowTop}>
            <Text style={[typography.subhead, { color: c.unread ? colors.textPrimary : colors.textSecondary, flex: 1 }]} numberOfLines={1}>{preview}</Text>
            {c.unread > 0 && <View style={[styles.badge, { backgroundColor: c.muted ? colors.textQuaternary : colors.textPrimary }]}><Text style={[styles.badgeText, { color: colors.background }]}>{c.unread}</Text></View>}
          </View>
        </View>
      </Pressable>
    )
  }

  return (
    <View style={{ flex: 1, paddingTop: insets.top }}>
      <ScreenGradient from={colors.canvasTop} to={colors.canvasBase} height={360} />
      <WalletTabHeader
        title={t('msg_title')}
        trailing={
          <HeaderIconButton icon="ellipsis-horizontal" onPress={moreMenu} accessibilityLabel={t('msg_more')} />
        }
      />
      <View style={[styles.search, { backgroundColor: colors.fillSecondary }]}>
        <Ionicons name="search" size={16} color={colors.textSecondary} />
        <TextInput value={query} onChangeText={setQuery} placeholder={t('msg_search')} placeholderTextColor={colors.textTertiary} style={[typography.body, { flex: 1, color: colors.textPrimary, paddingVertical: spacing.sm }]} accessibilityLabel={t('msg_search')} />
      </View>
      {snapshot.status === 'error' && <Text style={[typography.footnote, { color: colors.error, marginHorizontal: spacing.lg }]}>{t('msg_error', { message: snapshot.error ?? '' })}</Text>}
      {incoming && (
        <View style={[styles.incoming, { backgroundColor: colors.fillTertiary }]} accessible accessibilityRole="progressbar" accessibilityLabel={bringing} accessibilityValue={{ min: 0, max: 100, now: percent }} accessibilityLiveRegion="polite">
          <View style={styles.incomingTop}>
            <View style={[styles.incomingIcon, { backgroundColor: colors.fillSecondary }]}><Ionicons name="download-outline" size={18} color={colors.textPrimary} /></View>
            <View style={{ flex: 1 }}>
              <Text style={[typography.subhead, { color: colors.textPrimary, fontWeight: '600' }]} maxFontSizeMultiplier={1.8}>{bringing}</Text>
              <Text style={[typography.footnote, { color: colors.textSecondary }]} maxFontSizeMultiplier={1.6}>{t('msg_percent_done', { percent })}</Text>
            </View>
          </View>
          <View style={[styles.track, { backgroundColor: colors.fillSecondary }]}>
            <View style={[styles.fill, { backgroundColor: colors.textPrimary, width: `${Math.max(percent, 4)}%` }]} />
          </View>
        </View>
      )}
      <FlatList
        data={rows}
        keyExtractor={(row, index) => (row.kind === 'chat' ? row.chat.id : `h${index}`)}
        renderItem={renderRow}
        contentContainerStyle={{ paddingHorizontal: spacing.sm, paddingBottom: spacing.xxxl, flexGrow: 1 }}
        refreshControl={<RefreshControl refreshing={refreshing} onRefresh={() => { setRefreshing(true); void messenger?.refresh().finally(() => setRefreshing(false)) }} />}
        ListEmptyComponent={
          query ? <EmptyState art={<NoMatchArt />} title={t('msg_no_match')} />
          : <EmptyState art={<ChatArt />} title={t('msg_empty_title')} body={t('msg_empty_body')} />
        }
      />
      {/* Pinned like Contacts' New contact: the one way into a new chat */}
      <View style={styles.footer}>
        <Button label={t('msg_new_chat')} icon="create-outline" haptic="tap" fullWidth disabled={!messenger} onPress={() => router.push('/messages/new')} />
      </View>
      <MessagesMenuHost />
    </View>
  )
}

const styles = StyleSheet.create({
  heading: { ...typography.footnote, fontWeight: '700', textTransform: 'uppercase', letterSpacing: 0.4, marginTop: spacing.lg, marginBottom: spacing.xs, marginHorizontal: spacing.md },
  row: { flexDirection: 'row', alignItems: 'center', gap: spacing.md, paddingHorizontal: spacing.md, paddingVertical: spacing.md, borderRadius: radii.lg },
  rowText: { flex: 1, minWidth: 0, gap: 2 },
  rowTop: { flexDirection: 'row', alignItems: 'center', gap: spacing.sm },
  badge: { minWidth: 20, height: 20, paddingHorizontal: 6, borderRadius: 10, alignItems: 'center', justifyContent: 'center' },
  badgeText: { fontSize: 11, fontWeight: '700' },
  incoming: { marginHorizontal: spacing.lg, marginBottom: spacing.sm, padding: spacing.md, borderRadius: radii.lg, gap: spacing.md },
  incomingTop: { flexDirection: 'row', alignItems: 'center', gap: spacing.md },
  incomingIcon: { width: 36, height: 36, borderRadius: 18, alignItems: 'center', justifyContent: 'center' },
  track: { height: 4, borderRadius: 2, overflow: 'hidden' },
  fill: { height: 4, borderRadius: 2 },
  // Rounded like the Activity tab's search field
  search: { flexDirection: 'row', alignItems: 'center', gap: spacing.sm, marginHorizontal: spacing.lg, marginBottom: spacing.sm, paddingHorizontal: spacing.md, minHeight: 40, borderRadius: radii.md },
  footer: { paddingHorizontal: spacing.lg, paddingTop: spacing.sm, paddingBottom: spacing.md }
})

export default MessagesScreen
