/**
 * One conversation (/messages/<chat>): the messages by day, grouped by sender, replies quoted,
 * reactions, payment cards; the composer above the keyboard. A request, a chat still being set up
 * or ended, and an empty chat each show a centred state (ThreadStates.tsx). Touch and hold a
 * message to react, reply or copy it. "…" opens the chat's menu. Pay opens the Pay screen filled in,
 * and the payment's card appears here once it goes through. A port of desktop's Thread.tsx.
 */
import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { ActivityIndicator, FlatList, KeyboardAvoidingView, Platform, Pressable, ScrollView, StyleSheet, Text, TextInput, View } from 'react-native'
import { router, useLocalSearchParams } from 'expo-router'
import { useSafeAreaInsets } from 'react-native-safe-area-context'
import { Ionicons } from '@expo/vector-icons'
import { useTranslation } from 'react-i18next'
import * as Clipboard from 'expo-clipboard'
import { useTheme } from '@bsv/expo-wallet-toolbox/core/theme/ThemeContext'
import { radii, spacing, typography } from '@bsv/expo-wallet-toolbox/core/theme/tokens'
import ScreenGradient from '@bsv/expo-wallet-toolbox/ui/components/ui/ScreenGradient'
import { HeaderIconButton, ScreenHeader } from '@bsv/expo-wallet-toolbox/ui/components/ui/ScreenHeader'
import { showToast } from '@bsv/expo-wallet-toolbox/ui/components/ui/Toast'
import { WalletScreenHeader } from '@/components/wallet/WalletScreenHeader'
import { Avatar, ChatAvatar } from './Avatars'
import { confirmDestructive, MessagesMenuHost, showMessagesMenu, type MenuItem } from './menus'
import { ThreadState, threadStateOf } from './ThreadStates'
import { payInChat, setOpenChat, useMessages } from './messagesStore'
import { addContactRoute, chatTitle, usePeople } from './names'
import type { ChatMessage } from './core/messenger'

const REACTIONS = ['👍', '❤️', '😂', '🎉', '🙏']
const GROUP_GAP_MS = 5 * 60_000

/** One message as the list draws it: everything the row shows, worked out once, so a row only redraws when its own fields change. */
interface RowItem {
  id: string
  m: ChatMessage
  newDay: boolean
  first: boolean
  last: boolean
  day: string
  time: string
  sender: string
  avatar?: string
  quoteName?: string
  quoteBody?: string
  payHead?: string
}

const sameItem = (a: { item: RowItem; group: boolean }, b: { item: RowItem; group: boolean }) => {
  if (a.group !== b.group) return false
  const x = a.item as unknown as Record<string, unknown>
  const y = b.item as unknown as Record<string, unknown>
  return Object.keys(x).every(k => x[k] === y[k])
}

const MessageRow = React.memo(function MessageRow({ item, group, onActions }: { item: RowItem; group: boolean; onActions: (m: ChatMessage) => void }) {
  const { t } = useTranslation()
  const { colors } = useTheme()
  const { m, first, last, newDay } = item
  const own = m.own
  const bubbleBg = m.kind === 'payment' ? colors.surfaceRaised : own ? colors.textPrimary : colors.fillSecondary
  const fg = m.kind === 'payment' ? colors.textPrimary : own ? colors.background : colors.textPrimary
  const reactions = Object.entries(m.reactions ?? {})
  const text = m.kind === 'payment' && m.payment ? `${item.payHead}, ${m.payment.sats.toLocaleString()} sats` : m.body || t('msg_unsupported')
  const spoken = [
    own ? t('msg_you') : item.sender,
    item.quoteName ? `${t('msg_replying_to', { name: item.quoteName })}: ${item.quoteBody}` : '',
    text,
    m.failed ? t('msg_not_delivered') : item.time,
    reactions.map(([emoji, people]) => `${emoji} ${people.length}`).join(', ')
  ].filter(Boolean).join('. ')
  return (
    <View>
      {newDay && <Text style={[typography.footnote, styles.day, { color: colors.textSecondary }]} accessibilityRole="header" maxFontSizeMultiplier={1.6}>{item.day}</Text>}
      <View style={[styles.line, { justifyContent: own ? 'flex-end' : 'flex-start', marginTop: first ? spacing.md : 2 }]}>
        {!own && group && <View style={{ width: 28 }}>{last && <Avatar person={m.person} avatarUrl={item.avatar} size={28} />}</View>}
        <View style={{ maxWidth: '78%', alignItems: own ? 'flex-end' : 'flex-start' }}>
          {first && !own && group && <Text style={[typography.footnote, { color: colors.textSecondary, marginLeft: spacing.md, marginBottom: 2, fontWeight: '600' }]} importantForAccessibility="no" maxFontSizeMultiplier={1.6}>{item.sender}</Text>}
          <Pressable
            onLongPress={() => onActions(m)}
            delayLongPress={350}
            accessibilityLabel={spoken}
            accessibilityHint={t('msg_hold_hint')}
            accessibilityActions={[{ name: 'actions', label: t('msg_message_actions') }]}
            onAccessibilityAction={() => onActions(m)}
            style={[styles.bubble, { backgroundColor: bubbleBg, borderBottomRightRadius: own && !last ? 6 : 20, borderBottomLeftRadius: !own && !last ? 6 : 20 }, m.kind === 'payment' && { borderWidth: 1, borderColor: colors.successStrong }]}
          >
            {item.quoteName !== undefined && (
              <View style={[styles.quote, { borderLeftColor: fg }]}>
                <Text style={[typography.footnote, { color: fg, fontWeight: '700' }]} maxFontSizeMultiplier={1.6}>{item.quoteName}</Text>
                <Text style={[typography.footnote, { color: fg, opacity: 0.8 }]} numberOfLines={2} maxFontSizeMultiplier={1.6}>{item.quoteBody}</Text>
              </View>
            )}
            {m.kind === 'payment' && m.payment ? (
              <>
                <Text style={[typography.footnote, { color: colors.textSecondary, fontWeight: '600' }]} maxFontSizeMultiplier={1.6}>{item.payHead}</Text>
                <Text style={[typography.title2, { color: colors.textPrimary, fontVariant: ['tabular-nums'] }]} maxFontSizeMultiplier={1.4}>{m.payment.sats.toLocaleString()} sats</Text>
              </>
            ) : (
              <Text style={[typography.body, { color: fg }]} maxFontSizeMultiplier={1.8}>{text}</Text>
            )}
          </Pressable>
          {reactions.length > 0 && (
            <View style={styles.reactions} importantForAccessibility="no-hide-descendants">
              {reactions.map(([emoji, people]) => <Text key={emoji} style={[styles.reaction, { backgroundColor: colors.fillSecondary }]}>{emoji}{people.length > 1 ? ` ${people.length}` : ''}</Text>)}
            </View>
          )}
          {last && <Text style={[styles.time, { color: m.failed ? colors.warning : colors.textSecondary }]} importantForAccessibility="no" maxFontSizeMultiplier={1.6}>{m.failed ? t('msg_not_delivered') : item.time}</Text>}
        </View>
      </View>
    </View>
  )
}, sameItem)

const keyOf = (item: RowItem) => item.id

export function ThreadScreen() {
  const { chat: chatId } = useLocalSearchParams<{ chat: string }>()
  const { t, i18n } = useTranslation()
  const { colors } = useTheme()
  const insets = useSafeAreaInsets()
  const { messenger, snapshot } = useMessages()
  const people = usePeople()
  const { nameOf, avatarOf, isContact } = people
  const [draft, setDraft] = useState('')
  const [replyTo, setReplyTo] = useState<ChatMessage | null>(null)
  const [sending, setSending] = useState(false)
  const [loadingOlder, setLoadingOlder] = useState(false)
  const olderBusy = useRef(false)
  const chat = [...snapshot.requests, ...snapshot.chats].find(c => c.id === chatId)
  const me = snapshot.me?.w ?? ''
  const group = !!chat && (chat.others.length > 1 || !!chat.name)

  useEffect(() => {
    setOpenChat(chatId ?? '')
    return () => setOpenChat('')
  }, [chatId])
  useEffect(() => {
    if (chat?.unread && messenger) void messenger.markRead(chat.id)
  }, [chat?.id, chat?.unread, messenger])

  // The loaded messages change only when the snapshot does (not on every keystroke in the composer).
  // eslint-disable-next-line react-hooks/exhaustive-deps
  const messages = useMemo(() => (messenger && chat ? messenger.messagesOf(chat.id) : []), [messenger, chat?.id, snapshot.rev])
  // Newest first: the list is inverted, so the newest sits at the bottom and older pages add at the top.
  const rows = useMemo<RowItem[]>(() => {
    const byId = new Map(messages.map(m => [m.id, m]))
    const dayOf = (iso: string) => new Date(iso).toLocaleDateString(i18n.language, { weekday: 'long', day: 'numeric', month: 'long' })
    const days = messages.map(m => dayOf(m.at))
    const out = messages.map((m, i): RowItem => {
      const prev = messages[i - 1]
      const next = messages[i + 1]
      const newDay = !prev || days[i - 1] !== days[i]
      const quoted = m.replyTo ? byId.get(m.replyTo) : undefined
      return {
        id: m.id,
        m,
        newDay,
        first: newDay || prev.person !== m.person || Date.parse(m.at) - Date.parse(prev.at) > GROUP_GAP_MS,
        last: !next || next.person !== m.person || Date.parse(next.at) - Date.parse(m.at) > GROUP_GAP_MS || days[i + 1] !== days[i],
        day: days[i],
        time: new Date(m.at).toLocaleTimeString(i18n.language, { hour: 'numeric', minute: '2-digit' }),
        sender: nameOf(m.person),
        avatar: avatarOf(m.person),
        quoteName: quoted ? (quoted.own ? t('msg_you') : nameOf(quoted.person)) : undefined,
        quoteBody: quoted?.body,
        payHead: m.kind === 'payment' && m.payment
          ? m.own ? t('msg_payment_you_paid', { name: nameOf(m.payment.to) }) : m.payment.to === me ? t('msg_payment_paid_you', { name: nameOf(m.person) }) : t('msg_payment_paid_other', { name: nameOf(m.person), to: nameOf(m.payment.to) })
          : undefined
      }
    })
    return out.reverse()
  }, [messages, nameOf, avatarOf, me, i18n.language, t])

  const loadOlder = useCallback(async () => {
    if (!messenger || !chatId || olderBusy.current || !messenger.hasOlder(chatId)) return
    olderBusy.current = true
    setLoadingOlder(true)
    try {
      await messenger.loadOlder(chatId)
    } catch (error) {
      showToast((error as Error).message, { type: 'error' })
    } finally {
      olderBusy.current = false
      setLoadingOlder(false)
    }
  }, [messenger, chatId])

  // Long-press (or the screen reader's action) reads the latest chat and reply state through a ref, so the rows' callback never changes.
  const actions = useRef<(m: ChatMessage) => void>(() => {})
  const onActions = useCallback((m: ChatMessage) => actions.current(m), [])
  const renderItem = useCallback(({ item }: { item: RowItem }) => <MessageRow item={item} group={group} onActions={onActions} />, [group, onActions])

  if (!chat || !messenger) {
    return (
      <View style={{ flex: 1, paddingTop: insets.top }}>
        <ScreenGradient from={colors.canvasTop} to={colors.canvasBase} height={360} />
        <WalletScreenHeader title={t('msg_title')} onBack={() => router.back()} />
      </View>
    )
  }
  const title = chatTitle(chat, nameOf, t('msg_just_you'))
  const devices = group ? 0 : messenger.devicesOf(chat.others[0] ?? '').length
  const stranger = !group && chat.state !== 'request' && chat.others.length === 1 && !isContact(chat.others[0])
  const state = threadStateOf(chat, me, snapshot.me?.d, messages.length > 0)
  const subtitle = group ? t('msg_people_count', { count: chat.persons.length }) : devices > 1 ? t('msg_devices_count', { count: devices }) : ''
  const open = chat.state !== 'left' && chat.state !== 'declined'

  const send = async () => {
    const text = draft.trim()
    if (!text || sending) return
    setSending(true)
    try {
      await messenger.send(chat.id, text, replyTo?.id)
      setDraft('')
      setReplyTo(null)
    } catch (error) {
      showToast((error as Error).message || t('msg_send_failed'), { type: 'error' })
    } finally {
      setSending(false)
    }
  }
  const pay = (person: string) => {
    payInChat(chat.id, person)
    router.push({ pathname: '/pay', params: { identityKey: person } })
  }
  const choosePay = () => {
    if (chat.others.length === 1) return pay(chat.others[0])
    showMessagesMenu({ items: chat.others.map(p => ({ key: p, label: t('msg_pay_person', { name: nameOf(p) }), icon: 'arrow-up-outline' as const, onPress: () => pay(p) })) })
  }
  const fail = (error: unknown) => showToast((error as Error).message, { type: 'error' })
  const details = (focus?: 'name' | 'add') => router.push({ pathname: '/messages/details', params: focus ? { chat: chat.id, focus } : { chat: chat.id } })
  const chatMenu = () => {
    const other = chat.others[0]
    const items: MenuItem[] = [{ key: 'details', label: t('msg_details'), icon: 'information-circle-outline', onPress: () => details() }]
    if (!group && other) items.push(isContact(other)
      ? { key: 'contact', label: t('msg_view_contact'), icon: 'person-circle-outline', onPress: () => router.push({ pathname: '/contact', params: { identityKey: other } }) }
      : { key: 'add', label: t('msg_add_to_contacts'), icon: 'person-add-outline', onPress: () => router.push(addContactRoute(other, nameOf)) })
    if (chat.state === 'active' && chat.others.length > 0) items.push({ key: 'pay', label: t('msg_pay'), icon: 'arrow-up-outline', onPress: choosePay })
    if (open && chat.state !== 'request') items.push({ key: 'mute', label: chat.muted ? t('msg_unmute') : t('msg_mute'), icon: chat.muted ? 'notifications-outline' : 'notifications-off-outline', onPress: () => void messenger.setMuted(chat.id, !chat.muted).catch(fail) })
    if (group && chat.state === 'active') items.push(
      { key: 'rename', label: t('msg_rename'), icon: 'create-outline', onPress: () => details('name') },
      { key: 'people', label: t('msg_add_people'), icon: 'person-add-outline', onPress: () => details('add') }
    )
    if (open && chat.state !== 'request') items.push({ key: 'leave', label: t('msg_leave'), icon: 'log-out-outline', destructive: true, onPress: () => confirmDestructive({ title: t('msg_leave_title'), message: t('msg_leave_confirm'), action: t('msg_leave'), onConfirm: () => void messenger.leave(chat.id).then(() => router.dismissTo('/wallet/messages')).catch(fail) }) })
    showMessagesMenu({ title, subtitle: subtitle || undefined, items })
  }
  actions.current = (m: ChatMessage) => {
    const items: MenuItem[] = [{ key: 'reply', label: t('msg_reply'), icon: 'arrow-undo-outline', onPress: () => setReplyTo(m) }]
    if (m.body && m.kind !== 'payment') items.push({ key: 'copy', label: t('msg_copy_text'), icon: 'copy-outline', onPress: () => void Clipboard.setStringAsync(m.body).then(() => showToast(t('msg_copied'), { type: 'success' })).catch(() => {}) })
    showMessagesMenu({
      chips: REACTIONS.map(emoji => ({ key: emoji, label: emoji, name: t('msg_react_with', { emoji }), onPress: () => void messenger.react(chat.id, m.id, emoji).catch(fail) })),
      items
    })
  }

  // In an inverted list the footer is the top of the conversation: the loading spinner, then the state when messages sit below it.
  const top = (
    <View>
      {loadingOlder && <ActivityIndicator style={{ marginVertical: spacing.md }} color={colors.textSecondary} accessibilityLabel={t('msg_loading_older')} />}
      {state && messages.length > 0 && <ThreadState kind={state} chat={chat} group={group} people={people} compact />}
    </View>
  )

  return (
    <KeyboardAvoidingView style={{ flex: 1, paddingTop: insets.top }} behavior={Platform.OS === 'ios' ? 'padding' : undefined}>
      <ScreenGradient from={colors.canvasTop} to={colors.canvasBase} height={360} />
      <ScreenHeader
        onBack={() => router.back()}
        center={
          <Pressable onPress={() => details()} accessibilityRole="button" accessibilityLabel={[title, subtitle, t('msg_details')].filter(Boolean).join('. ')} style={styles.headTitle}>
            <ChatAvatar chat={chat} me={me} avatarOf={avatarOf} size={34} />
            <View style={{ flexShrink: 1 }}>
              <Text style={[typography.headline, { color: colors.textPrimary }]} numberOfLines={1} maxFontSizeMultiplier={1.4}>{title}</Text>
              {!!subtitle && <Text style={[typography.footnote, { color: colors.textSecondary }]} numberOfLines={1} maxFontSizeMultiplier={1.4}>{subtitle}</Text>}
            </View>
          </Pressable>
        }
        trailing={
          <View style={{ flexDirection: 'row', gap: spacing.sm }}>
            {chat.state === 'active' && chat.others.length > 0 && <HeaderIconButton icon="arrow-up-outline" onPress={choosePay} accessibilityLabel={t('msg_pay')} />}
            <HeaderIconButton icon="ellipsis-horizontal" onPress={chatMenu} accessibilityLabel={t('msg_more')} />
          </View>
        }
      />
      {stranger && (
        <View style={[styles.strangerBar, { backgroundColor: colors.fillTertiary ?? colors.backgroundSecondary }]}>
          <Ionicons name="person-outline" size={16} color={colors.textSecondary} />
          <Text style={[typography.footnote, { color: colors.textSecondary, flex: 1 }]} numberOfLines={1} maxFontSizeMultiplier={1.6}>{t('msg_not_contact')}</Text>
          <Pressable onPress={() => router.push(addContactRoute(chat.others[0], nameOf))} accessibilityRole="button" accessibilityLabel={t('msg_add_to_contacts')} hitSlop={10} style={styles.strangerAdd}>
            <Text style={[typography.footnote, { color: colors.textPrimary, fontWeight: '600' }]} maxFontSizeMultiplier={1.6}>{t('msg_add_to_contacts')}</Text>
          </Pressable>
        </View>
      )}
      {state && messages.length === 0 ? (
        <ScrollView contentContainerStyle={styles.stateBox} keyboardShouldPersistTaps="handled">
          <ThreadState kind={state} chat={chat} group={group} people={people} />
        </ScrollView>
      ) : (
      <FlatList
        inverted
        data={rows}
        keyExtractor={keyOf}
        renderItem={renderItem}
        ListFooterComponent={top}
        onEndReached={() => void loadOlder()}
        onEndReachedThreshold={0.4}
        initialNumToRender={14}
        maxToRenderPerBatch={8}
        updateCellsBatchingPeriod={40}
        windowSize={7}
        removeClippedSubviews={Platform.OS === 'android'}
        keyboardShouldPersistTaps="handled"
        keyboardDismissMode={Platform.OS === 'ios' ? 'interactive' : 'on-drag'}
        style={{ flex: 1 }}
        contentContainerStyle={{ paddingHorizontal: spacing.md, paddingVertical: spacing.lg, flexGrow: 1 }}
        accessibilityLabel={t('msg_conversation_with', { name: title })}
      />
      )}
      <MessagesMenuHost />
      {chat.state === 'active' && (
        <View style={{ paddingHorizontal: spacing.md, paddingTop: spacing.sm, paddingBottom: Math.max(insets.bottom, spacing.md) }}>
          {replyTo && (
            <View style={[styles.replyBar, { borderLeftColor: colors.textPrimary }]}>
              <View style={{ flex: 1 }}>
                <Text style={[typography.footnote, { color: colors.textPrimary, fontWeight: '700' }]} maxFontSizeMultiplier={1.6}>{t('msg_replying_to', { name: replyTo.own ? t('msg_you') : nameOf(replyTo.person) })}</Text>
                <Text style={[typography.footnote, { color: colors.textSecondary }]} numberOfLines={1} maxFontSizeMultiplier={1.6}>{replyTo.body}</Text>
              </View>
              <Pressable onPress={() => setReplyTo(null)} accessibilityRole="button" accessibilityLabel={t('msg_cancel_reply')} hitSlop={14} style={styles.replyClose}><Ionicons name="close" size={18} color={colors.textSecondary} /></Pressable>
            </View>
          )}
          <View style={styles.composer}>
            <TextInput
              value={draft}
              onChangeText={setDraft}
              placeholder={t('msg_placeholder', { name: group ? title : nameOf(chat.others[0] ?? '') })}
              placeholderTextColor={colors.textTertiary}
              multiline
              maxLength={4000}
              maxFontSizeMultiplier={1.8}
              accessibilityLabel={t('msg_message_label')}
              style={[typography.body, styles.input, { color: colors.textPrimary, backgroundColor: colors.fillSecondary }]}
            />
            <Pressable onPress={() => void send()} disabled={!draft.trim() || sending} accessibilityRole="button" accessibilityLabel={t('msg_send')} accessibilityState={{ disabled: !draft.trim() || sending }} hitSlop={2}
              style={[styles.send, { backgroundColor: draft.trim() ? colors.textPrimary : colors.fillSecondary }]}>
              <Ionicons name="arrow-up" size={20} color={draft.trim() ? colors.background : colors.textTertiary} />
            </Pressable>
          </View>
        </View>
      )}
    </KeyboardAvoidingView>
  )
}

const styles = StyleSheet.create({
  strangerBar: { flexDirection: 'row', alignItems: 'center', gap: spacing.sm, marginHorizontal: spacing.md, marginTop: spacing.xs, paddingHorizontal: spacing.md, minHeight: 44, borderRadius: radii.lg },
  strangerAdd: { minHeight: 44, justifyContent: 'center' },
  stateBox: { flexGrow: 1 },
  headTitle: { flexDirection: 'row', alignItems: 'center', gap: spacing.sm, minHeight: 44, maxWidth: '100%' },
  day: { textAlign: 'center', marginVertical: spacing.md, fontWeight: '600' },
  line: { flexDirection: 'row', alignItems: 'flex-end', gap: spacing.sm },
  bubble: { paddingHorizontal: 14, paddingVertical: 9, borderRadius: 20 },
  quote: { borderLeftWidth: 2, paddingLeft: spacing.sm, marginBottom: 6, opacity: 0.85 },
  reactions: { flexDirection: 'row', gap: 4, marginTop: 2 },
  reaction: { paddingHorizontal: 6, paddingVertical: 1, borderRadius: 999, overflow: 'hidden', fontSize: 13 },
  time: { fontSize: 11, marginTop: 2, marginHorizontal: spacing.sm },
  composer: { flexDirection: 'row', alignItems: 'flex-end', gap: spacing.sm },
  input: { flex: 1, minHeight: 44, maxHeight: 140, borderRadius: 20, paddingHorizontal: 16, paddingTop: 9, paddingBottom: 9 },
  send: { width: 44, height: 44, borderRadius: 22, alignItems: 'center', justifyContent: 'center' },
  replyClose: { minWidth: 44, minHeight: 44, alignItems: 'center', justifyContent: 'center' },
  replyBar: { flexDirection: 'row', alignItems: 'center', gap: spacing.sm, borderLeftWidth: 3, paddingLeft: spacing.sm, marginBottom: spacing.sm }
})

export default ThreadScreen
