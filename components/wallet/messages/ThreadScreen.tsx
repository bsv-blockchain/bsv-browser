/**
 * One conversation (/messages/<chat>): a DM, a group or a channel. Messages by day, grouped by
 * sender (bubbles in DMs, flat lines in channels), reactions, replies lines, payment cards; the
 * composer above the keyboard. A request, a chat still being set up, ended or archived, and an
 * empty chat each show a centred state (ThreadStates.tsx). Touch and hold a message to react, reply
 * in a thread or copy it. "…" opens the chat's menu. Pay opens the Pay screen filled in, and the
 * payment's card appears here once it goes through. A port of desktop's Thread.tsx.
 */
import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { ActivityIndicator, FlatList, KeyboardAvoidingView, Platform, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native'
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
import { AgentTag, ChatAvatar, nameColour } from './Avatars'
import { Composer } from './Composer'
import { MessageRow, type RowItem } from './MessageRow'
import { useReactionTools } from './Reactions'
import { confirmDestructive, MessagesMenuHost, showMessagesMenu, type MenuItem } from './menus'
import { ThreadState, threadStateOf } from './ThreadStates'
import { payInChat, paymentsCheckable, setOpenChat, useMessages, useMessagesOnScreen } from './messagesStore'
import { addContactRoute, chatTitle, usePeople } from './names'
import { usePersonSheet } from './PersonSheet'
import { openInBrowser } from './openInBrowser'
import { buildRows } from './rowItems'
import { useChatCommands } from './useChatCommands'
import { KEYBOARD_PADS } from './SpaceFrame'
import { useAmountText } from './useAmountText'
import { canEditMessage, canPost, canRemoveMessage, chipForChat, isAdmin, isAgent, workspacesOf } from './spaceModel'
import { decodeMentions } from './core/format'
import { useSelectedChip } from './messagesPrefs'
import { confirmArchive, confirmLeaveChannel, toggleMute, useBackToMessages } from './spaceActions'
import type { AskChoice, ChatMessage, ChatSummary } from './core/messenger'
import { friendlyError } from './errors'
import { isOneToOne, sendAskAnswer } from './askModel'

const keyOf = (item: RowItem) => item.id

/** A chat that has ended (left, removed or declined) is not in the snapshot: this describes it from the core's own record. */
function endedChat(messenger: NonNullable<ReturnType<typeof useMessages>['messenger']>, id: string, me: string): ChatSummary | undefined {
  const meta = messenger.chat(id)
  if (!meta || (meta.state !== 'left' && meta.state !== 'declined')) return undefined
  return { ...meta, kind: meta.x?.kind ?? meta.space?.kind ?? 'dm', others: meta.persons.filter(p => p !== me), unread: 0, lastAt: meta.createdAt }
}

export function ThreadScreen() {
  const backToMessages = useBackToMessages()
  // focus: a message to go to (from Pinned)
  const { chat: chatId, focus } = useLocalSearchParams<{ chat: string; focus?: string }>()
  const { t, i18n } = useTranslation()
  const { colors } = useTheme()
  const insets = useSafeAreaInsets()
  const { messenger, snapshot } = useMessages()
  useMessagesOnScreen()
  const people = usePeople()
  const amountText = useAmountText()
  const { nameOf, kindOf, avatarOf, isContact } = people
  const personSheet = usePersonSheet(people)
  const openPerson = personSheet.openPerson
  const [loadingOlder, setLoadingOlder] = useState(false)
  const [editing, setEditing] = useState<ChatMessage | null>(null)
  const olderBusy = useRef(false)
  const live = [...snapshot.requests, ...snapshot.chats].find(c => c.id === chatId)
  const me = snapshot.me?.w ?? ''
  const chat = live ?? (messenger && chatId ? endedChat(messenger, chatId, me) : undefined)
  const channel = chat?.kind === 'channel'
  const group = !!chat && (chat.others.length > 1 || !!chat.name)
  const reactions = useReactionTools(chat?.id, people)

  useEffect(() => {
    setOpenChat(chatId ?? '')
    return () => setOpenChat('')
  }, [chatId])
  useEffect(() => {
    if (live?.unread && messenger) void messenger.markRead(live.id)
  }, [live?.id, live?.unread, messenger])
  // Opening a chat (from a notification, a link or the list) puts its chip under Messages: Direct messages or its workspace.
  const [, selectChip] = useSelectedChip(snapshot.me?.w)
  useEffect(() => {
    if (live) selectChip(chipForChat(live, workspacesOf(snapshot.chats).map(w => w.id)))
    // only when another chat opens, not on every snapshot
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [live?.id, live?.state, selectChip])
  // A workspace has no conversation of its own: its screen is its settings.
  useEffect(() => {
    if (live?.kind === 'workspace' && live.state === 'active') router.replace({ pathname: '/messages/workspace', params: { ws: live.id } })
  }, [live?.kind, live?.state, live?.id])

  // The loaded messages change only when the snapshot does (not on every keystroke in the composer).
  // eslint-disable-next-line react-hooks/exhaustive-deps
  const messages = useMemo(() => (messenger && live ? messenger.messagesOf(live.id) : []), [messenger, live?.id, snapshot.rev])
  // Newest first: the list is inverted, so the newest sits at the bottom and older pages add at the top.
  // Worked out again when this chat's messages, threads or pins change (and each minute, for "5 min
  // ago"), not on every message in every chat: on the phone this shares the JS thread with the messages.
  const threadIndex = messenger && live ? messenger.threadsOf(live.id) : undefined
  const [minute, setMinute] = useState(0)
  useEffect(() => {
    const timer = setInterval(() => setMinute(n => n + 1), 60_000)
    return () => clearInterval(timer)
  }, [])
  const rows = useMemo<RowItem[]>(() => {
    if (!messenger || !live) return []
    return buildRows(messages, { amountText, me, locale: i18n.language, nameOf, kindOf, avatarOf, t: t as never, threadInfo: id => messenger.threadInfo(live.id, id), isAgent: p => isAgent(x => messenger.devicesOf(x), p, me), pins: live.pins, checkable: paymentsCheckable() }).reverse()
    // threadIndex: replies arrive without the chat's own messages changing; minute: the "last reply" times
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [messages, messenger, live?.id, threadIndex, live?.pins, minute, nameOf, kindOf, avatarOf, me, i18n.language, t])

  const list = useRef<FlatList<RowItem>>(null)
  const loadOlder = useCallback(async () => {
    if (!messenger || !chatId || olderBusy.current || !messenger.hasOlder(chatId)) return
    olderBusy.current = true
    setLoadingOlder(true)
    try {
      await messenger.loadOlder(chatId)
    } catch (error) {
      showToast(friendlyError(error), { type: 'error' })
    } finally {
      olderBusy.current = false
      setLoadingOlder(false)
    }
  }, [messenger, chatId])

  // Going to a message (from Pinned): scroll to it once it is loaded, loading older pages for it (ten at most).
  const focusTries = useRef(0)
  useEffect(() => {
    const id = live?.id
    if (!focus || !messenger || !id) return
    const index = rows.findIndex(r => r.id === focus)
    const finish = () => {
      focusTries.current = 0
      router.setParams({ focus: undefined } as never)
    }
    if (index >= 0) {
      requestAnimationFrame(() => list.current?.scrollToIndex({ index, viewPosition: 0.5, animated: false }))
      finish()
    } else if (messenger.hasOlder(id) && focusTries.current < 10) {
      if (!olderBusy.current) {
        focusTries.current++
        void loadOlder()
      }
    } else if (!olderBusy.current) finish()
  }, [focus, rows, messenger, live?.id, loadOlder])
  const onScrollToIndexFailed = useCallback((info: { index: number; averageItemLength: number }) => {
    // rows have different heights: get near it first, then exactly
    list.current?.scrollToOffset({ offset: info.averageItemLength * info.index, animated: false })
    setTimeout(() => list.current?.scrollToIndex({ index: info.index, viewPosition: 0.5, animated: false }), 120)
  }, [])

  // Callbacks the rows hold read the latest chat state through a ref, so they never change.
  const actions = useRef<(m: ChatMessage) => void>(() => {})
  const onActions = useCallback((m: ChatMessage) => actions.current(m), [])
  const openThread = useCallback((m: ChatMessage) => router.push({ pathname: '/messages/thread', params: { chat: chatId, parent: m.thread ?? m.id } }), [chatId])
  const mentionable = useMemo(() => (chat ? chat.persons.filter(p => p !== me).map(p => ({ person: p, name: nameOf(p) })) : []), [chat, me, nameOf])
  const commands = useChatCommands({ chat, me, people, mentionable })
  // the rows call these through a ref so they never change
  const commandsRef = useRef(commands)
  useEffect(() => {
    commandsRef.current = commands
  })
  const onPayRequest = useCallback((m: ChatMessage) => commandsRef.current.payRequest(m), [])
  const onCancelRequest = useCallback((m: ChatMessage) => void commandsRef.current.cancelRequest(m), [])
  // An agent's question in your DM with it is a card; its buttons answer through here (a reaction or the thread reply "always").
  const askChat = !!chat && isOneToOne(chat)
  const askCanAnswer = !!chat && canPost(chat)
  const askRef = useRef({ messenger, chatId: chat?.id, me })
  askRef.current = { messenger, chatId: chat?.id, me }
  const onAsk = useCallback(async (m: ChatMessage, choice: AskChoice) => {
    const { messenger: current, chatId: id, me: self } = askRef.current
    if (current && id) await sendAskAnswer(current, id, m, self, choice)
  }, [])
  const { toggle, showWho, openPicker } = reactions
  const renderItem = useCallback(
    ({ item }: { item: RowItem }) => (
      <MessageRow item={item} variant={channel ? 'flat' : 'bubble'} group={group} me={me} nameOf={nameOf} avatarOf={avatarOf} onActions={onActions} onOpenThread={openThread} onToggle={toggle} onWho={showWho} onAdd={openPicker} onLink={openInBrowser} onPayRequest={onPayRequest} onCancelRequest={onCancelRequest} askChat={askChat} onAsk={askCanAnswer ? onAsk : undefined} onPerson={openPerson} />
    ),
    [channel, group, me, nameOf, avatarOf, onActions, openThread, toggle, showWho, openPicker, onPayRequest, onCancelRequest, askChat, askCanAnswer, onAsk, openPerson]
  )

  if (!chat || !messenger) {
    return (
      <View style={{ flex: 1, paddingTop: insets.top }}>
        <ScreenGradient from={colors.canvasTop} to={colors.canvasBase} height={360} />
        <WalletScreenHeader title={t('msg_title')} onBack={() => router.back()} />
      </View>
    )
  }
  const title = chatTitle(chat, nameOf, t('msg_just_you'))
  const agentChat = !group && chat.others.length === 1 && isAgent(x => messenger.devicesOf(x), chat.others[0], me)
  const devices = group ? 0 : messenger.devicesOf(chat.others[0] ?? '').length
  const stranger = !group && chat.state !== 'request' && chat.others.length === 1 && !isContact(chat.others[0])
  // a DM's other person: their face in the header opens who they are, and a generated name is drawn quieter
  const dmPerson = !group && !channel && chat.others.length === 1 ? chat.others[0] : undefined
  const titleColour = dmPerson ? nameColour(kindOf(dmPerson), colors) : colors.textPrimary
  const state = threadStateOf(chat, me, snapshot.me?.d, messages.length > 0)
  const topic = chat.x?.topic
  const subtitle = channel
    ? [t('msg_members_count', { count: chat.persons.length }), topic].filter(Boolean).join(' · ')
    : group ? t('msg_people_count', { count: chat.persons.length }) : devices > 1 ? t('msg_devices_count', { count: devices }) : ''
  const open = chat.state !== 'left' && chat.state !== 'declined'
  const archived = !!chat.x?.archived
  const admin = isAdmin(chat, me)

  // What was typed: a command runs here (and sends nothing as a message); "//x" sends "/x"; anything else is a message
  const send = async (text: string): Promise<boolean | void> => {
    const result = await commands.interpret(text)
    if ('send' in result) await messenger.send(chat.id, result.send)
    else return result.handled
  }
  const pay = (person: string) => {
    payInChat(chat.id, person)
    router.push({ pathname: '/pay', params: { identityKey: person } })
  }
  const choosePay = () => {
    if (chat.others.length === 1) return pay(chat.others[0])
    showMessagesMenu({ items: chat.others.map(p => ({ key: p, label: t('msg_pay_person', { name: nameOf(p) }), icon: 'arrow-up-outline' as const, onPress: () => pay(p) })) })
  }
  const fail = (error: unknown) => showToast(friendlyError(error), { type: 'error' })
  const details = (focus?: 'name' | 'add') => router.push({ pathname: '/messages/details', params: focus ? { chat: chat.id, focus } : { chat: chat.id } })
  const chatMenu = () => {
    const other = chat.others[0]
    const items: MenuItem[] = []
    if (channel) {
      items.push(
        { key: 'details', label: t('msg_channel_details'), icon: 'information-circle-outline', onPress: () => details() },
        { key: 'members', label: t('msg_members'), icon: 'people-outline', onPress: () => router.push({ pathname: '/messages/members', params: { chat: chat.id } }) }
      )
      items.push({ key: 'pinned', label: `${t('msg_pinned')} (${chat.pins?.length ?? 0})`, icon: 'pin-outline', onPress: () => router.push({ pathname: '/messages/pinned', params: { chat: chat.id } }) })
      if (chat.state === 'active') items.push({ key: 'invite', label: t('msg_invite_people'), icon: 'person-add-outline', onPress: () => router.push({ pathname: '/messages/invite', params: { chat: chat.id } }) })
      items.push({ key: 'mute', label: chat.muted ? t('msg_unmute') : t('msg_mute'), icon: chat.muted ? 'notifications-outline' : 'notifications-off-outline', onPress: () => toggleMute(messenger, chat) })
      if (admin) items.push({ key: 'archive', label: archived ? t('msg_unarchive_channel') : t('msg_archive_channel'), icon: archived ? 'archive-outline' : 'archive-outline', onPress: () => confirmArchive(messenger, chat, t) })
      if (open && chat.state !== 'request') items.push({ key: 'leave', label: t('msg_leave_channel'), icon: 'log-out-outline', destructive: true, onPress: () => confirmLeaveChannel(messenger, chat, t, backToMessages) })
      showMessagesMenu({ title, subtitle: subtitle || undefined, items })
      return
    }
    items.push({ key: 'details', label: t('msg_details'), icon: 'information-circle-outline', onPress: () => details() })
    if (!group && other) items.push(isContact(other)
      ? { key: 'contact', label: t('msg_view_contact'), icon: 'person-circle-outline', onPress: () => router.push({ pathname: '/contact', params: { identityKey: other } }) }
      : { key: 'add', label: t('msg_add_to_contacts'), icon: 'person-add-outline', onPress: () => router.push(addContactRoute(other, people.suggestedName(other))) })
    if (chat.pins?.length) items.push({ key: 'pinned', label: `${t('msg_pinned')} (${chat.pins.length})`, icon: 'pin-outline', onPress: () => router.push({ pathname: '/messages/pinned', params: { chat: chat.id } }) })
    if (chat.state === 'active' && chat.others.length > 0) items.push({ key: 'pay', label: t('msg_pay'), icon: 'arrow-up-outline', onPress: choosePay })
    if (open && chat.state !== 'request') items.push({ key: 'mute', label: chat.muted ? t('msg_unmute') : t('msg_mute'), icon: chat.muted ? 'notifications-outline' : 'notifications-off-outline', onPress: () => toggleMute(messenger, chat) })
    if (group && chat.state === 'active') items.push(
      { key: 'rename', label: t('msg_rename'), icon: 'create-outline', onPress: () => details('name') },
      { key: 'people', label: t('msg_add_people'), icon: 'person-add-outline', onPress: () => details('add') }
    )
    if (open && chat.state !== 'request') items.push({ key: 'leave', label: t('msg_leave'), icon: 'log-out-outline', destructive: true, onPress: () => confirmDestructive({ title: t('msg_leave_title'), message: t('msg_leave_confirm'), action: t('msg_leave'), onConfirm: () => void messenger.leave(chat.id).then(backToMessages).catch(fail) }) })
    showMessagesMenu({ title, subtitle: subtitle || undefined, items })
  }
  actions.current = (m: ChatMessage) => {
    // still being sent: it has no real id yet, so nothing can point at it
    if (m.sending) return
    const items: MenuItem[] = []
    const parent = m.thread ?? m.id
    if (canPost(chat) && !m.deleted) items.push({ key: 'thread', label: t('msg_reply_in_thread'), icon: 'chatbubbles-outline', onPress: () => openThread(m) })
    if (!m.deleted) items.push({ key: 'react', label: t('msg_add_reaction'), icon: 'happy-outline', onPress: () => openPicker(m.id) })
    if (m.body && !m.deleted && m.kind !== 'payment') items.push({ key: 'copy', label: t('msg_copy_text'), icon: 'copy-outline', onPress: () => void Clipboard.setStringAsync(m.body).then(() => showToast(t('msg_copied'), { type: 'success' })).catch(() => {}) })
    const pinned = chat.pins?.some(p => p.id === m.id)
    if (m.kind !== 'payment' && !m.deleted && canPost(chat)) items.push({ key: 'pin', label: pinned ? t('msg_unpin') : t('msg_pin'), icon: pinned ? 'pin-outline' : 'pin', onPress: () => void messenger.pin(chat.id, m.id, !pinned).catch(fail) })
    const info = messenger.threadInfo(chat.id, parent)
    if (info.count > 0) items.push({ key: 'follow', label: info.followed ? t('msg_unfollow_thread') : t('msg_follow_thread'), icon: info.followed ? 'notifications-off-outline' : 'notifications-outline', onPress: () => void messenger.followThread(chat.id, parent, !info.followed).catch(fail) })
    if (canPost(chat) && !m.deleted && m.kind === 'text' && !m.own) items.push({ key: 'tip', label: t('msg_cmd_tip'), icon: 'cash-outline', onPress: () => void commands.tip(m) })
    if (canPost(chat) && m.kind === 'request' && m.own && m.request && !m.request.paid && !m.request.cancelled) items.push({ key: 'cancel-request', label: t('msg_cmd_cancel_request'), icon: 'close-circle-outline', onPress: () => void commands.cancelRequest(m) })
    if (canEditMessage(m) && canPost(chat)) items.push({ key: 'edit', label: t('msg_edit'), icon: 'create-outline', onPress: () => setEditing(m) })
    if (canRemoveMessage(m, admin)) items.push({ key: 'delete', label: t('msg_delete'), icon: 'trash-outline', destructive: true, onPress: () => confirmDestructive({ title: t('msg_delete_title'), message: t('msg_delete_confirm'), action: t('msg_delete'), onConfirm: () => void messenger.remove(chat.id, m.id).catch(fail) }) })
    showMessagesMenu({
      chips: m.deleted ? [] : reactions.frequent.slice(0, 5).map(emoji => ({ key: emoji, label: emoji, name: t('msg_react_with', { emoji }), onPress: () => toggle(m.id, emoji) })),
      items
    })
  }

  // In an inverted list the footer is the top of the conversation: the loading spinner, then the state when messages sit below it.
  // Someone who joined a channel later has none of what was said before: say so quietly (not in channels you made)
  const lateJoiner = channel && chat.state === 'active' && chat.createdBy !== me
  const lateNote = lateJoiner && (
    <View style={styles.late} accessible accessibilityLabel={t('msg_late_joiner')}>
      <Ionicons name="lock-closed-outline" size={14} color={colors.textTertiary} />
      <Text style={[typography.footnote, { color: colors.textTertiary, flex: 1 }]} importantForAccessibility="no" maxFontSizeMultiplier={1.6}>{t('msg_late_joiner')}</Text>
    </View>
  )
  const top = (
    <View>
      {loadingOlder && <ActivityIndicator style={{ marginVertical: spacing.md }} color={colors.textSecondary} accessibilityLabel={t('msg_loading_older')} />}
      {!loadingOlder && !messenger.hasOlder(chat.id) && messages.length > 0 && lateNote}
      {state && messages.length > 0 && <ThreadState kind={state} chat={chat} group={group} people={people} compact />}
    </View>
  )

  return (
    <KeyboardAvoidingView style={{ flex: 1, paddingTop: insets.top }} behavior={KEYBOARD_PADS ? 'padding' : undefined}>
      <ScreenGradient from={colors.canvasTop} to={colors.canvasBase} height={360} />
      <ScreenHeader
        onBack={() => router.back()}
        center={
          <Pressable
            onPress={() => details()}
            accessibilityRole="button"
            accessibilityLabel={[agentChat ? t('msg_agent_label', { name: title }) : title, subtitle, channel ? t('msg_channel_details') : t('msg_details')].filter(Boolean).join('. ')}
            accessibilityActions={dmPerson ? [{ name: 'person', label: `${t('msg_cmd_whois_title')}: ${title}` }] : undefined}
            onAccessibilityAction={dmPerson ? e => e.nativeEvent.actionName === 'person' && openPerson(dmPerson) : undefined}
            style={styles.headTitle}
          >
            {dmPerson ? (
              <Pressable onPress={() => openPerson(dmPerson)} hitSlop={6} importantForAccessibility="no">
                <ChatAvatar chat={chat} me={me} avatarOf={avatarOf} size={34} agent={agentChat} />
              </Pressable>
            ) : (
              <ChatAvatar chat={chat} me={me} avatarOf={avatarOf} size={34} agent={agentChat} />
            )}
            <View style={{ flexShrink: 1 }}>
              <View style={{ flexDirection: 'row', alignItems: 'center', gap: spacing.xs }}>
                <Text style={[typography.headline, { color: titleColour, flexShrink: 1 }]} numberOfLines={1} maxFontSizeMultiplier={1.4}>{title}</Text>
                {agentChat && <AgentTag />}
              </View>
              {!!subtitle && <Text style={[typography.footnote, { color: colors.textSecondary }]} numberOfLines={1} maxFontSizeMultiplier={1.4}>{subtitle}</Text>}
            </View>
          </Pressable>
        }
        trailing={
          <View style={{ flexDirection: 'row', gap: spacing.sm }}>
            {!channel && chat.state === 'active' && chat.others.length > 0 && <HeaderIconButton icon="arrow-up-outline" onPress={choosePay} accessibilityLabel={t('msg_pay')} />}
            <HeaderIconButton icon="ellipsis-horizontal" onPress={chatMenu} accessibilityLabel={t('msg_more')} />
          </View>
        }
      />
      {stranger && (
        <View style={[styles.strangerBar, { backgroundColor: colors.fillTertiary ?? colors.backgroundSecondary }]}>
          <Ionicons name="person-outline" size={16} color={colors.textSecondary} />
          <Text style={[typography.footnote, { color: colors.textSecondary, flex: 1 }]} numberOfLines={1} maxFontSizeMultiplier={1.6}>{t('msg_not_contact')}</Text>
          <Pressable onPress={() => personSheet.namePerson(chat.others[0])} accessibilityRole="button" accessibilityLabel={t('msg_add_to_contacts')} hitSlop={10} style={styles.strangerAdd}>
            <Text style={[typography.footnote, { color: colors.textPrimary, fontWeight: '600' }]} maxFontSizeMultiplier={1.6}>{t('msg_add_to_contacts')}</Text>
          </Pressable>
        </View>
      )}
      {archived && (
        <View style={[styles.strangerBar, { backgroundColor: colors.fillTertiary }]} accessibilityRole="alert">
          <Ionicons name="archive-outline" size={16} color={colors.textSecondary} />
          <Text style={[typography.footnote, { color: colors.textSecondary, flex: 1 }]} maxFontSizeMultiplier={1.6}>{t('msg_archived_banner')}</Text>
        </View>
      )}
      {state && messages.length === 0 ? (
        <ScrollView contentContainerStyle={styles.stateBox} keyboardShouldPersistTaps="handled">
          <ThreadState kind={state} chat={chat} group={group} people={people} />
          {state === 'hello' && lateNote}
        </ScrollView>
      ) : (
      <FlatList
        ref={list}
        inverted
        data={rows}
        onScrollToIndexFailed={onScrollToIndexFailed}
        keyExtractor={keyOf}
        renderItem={renderItem}
        ListFooterComponent={top}
        ListHeaderComponent={commands.responses}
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
      {reactions.element}
      {commands.element}
      {canPost(chat) && (
        <Composer
          key={editing?.id ?? 'new'}
          editing={!!editing}
          onCancelEdit={() => setEditing(null)}
          initial={editing ? { text: decodeMentions(editing.markdown ?? editing.body, nameOf), picked: (editing.mentions ?? []).map(who => ({ name: nameOf(who), who })) } : undefined}
          placeholder={channel ? t('msg_placeholder_channel', { name: chat.name ?? '' }) : t('msg_placeholder', { name: group ? title : nameOf(chat.others[0] ?? '') })}
          people={mentionable}
          avatarOf={avatarOf}
          commands
          onSend={editing ? async text => { await messenger.edit(chat.id, editing.id, text); setEditing(null) } : send}
        />
      )}
      {personSheet.element}
    </KeyboardAvoidingView>
  )
}

const styles = StyleSheet.create({
  strangerBar: { flexDirection: 'row', alignItems: 'center', gap: spacing.sm, marginHorizontal: spacing.md, marginTop: spacing.xs, paddingHorizontal: spacing.md, minHeight: 44, borderRadius: radii.lg },
  strangerAdd: { minHeight: 44, justifyContent: 'center' },
  stateBox: { flexGrow: 1 },
  late: { flexDirection: 'row', alignItems: 'flex-start', gap: spacing.sm, marginHorizontal: spacing.md, marginBottom: spacing.md },
  headTitle: { flexDirection: 'row', alignItems: 'center', gap: spacing.sm, minHeight: 44, maxWidth: '100%' }
})

export default ThreadScreen
