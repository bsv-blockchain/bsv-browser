/**
 * A thread (/messages/thread?chat=&parent=): the message, a divider with the reply count, the
 * replies, and a composer with "Also send to …". Opening it marks its replies read. The bell in the
 * header follows or unfollows it (a followed thread shows in Threads and notifies).
 */
import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { AccessibilityInfo, FlatList, KeyboardAvoidingView, Platform, StyleSheet, Text, View } from 'react-native'
import { router, useLocalSearchParams } from 'expo-router'
import { useSafeAreaInsets } from 'react-native-safe-area-context'
import { useTranslation } from 'react-i18next'
import * as Clipboard from 'expo-clipboard'
import { useTheme } from '@bsv/expo-wallet-toolbox/core/theme/ThemeContext'
import { spacing, typography } from '@bsv/expo-wallet-toolbox/core/theme/tokens'
import ScreenGradient from '@bsv/expo-wallet-toolbox/ui/components/ui/ScreenGradient'
import { HeaderIconButton, ScreenHeader } from '@bsv/expo-wallet-toolbox/ui/components/ui/ScreenHeader'
import { showToast } from '@bsv/expo-wallet-toolbox/ui/components/ui/Toast'
import { ChatArt } from '@/components/art/ChatArt'
import { EmptyState } from '@/components/art/EmptyState'
import { Composer } from './Composer'
import { MessageRow, type RowItem } from './MessageRow'
import { useReactionTools } from './Reactions'
import { confirmDestructive, MessagesMenuHost, showMessagesMenu, type MenuItem } from './menus'
import { paymentsCheckable, useChatVersion, useMessages, useMessagesOnScreen } from './messagesStore'
import { chatTitle, usePeople } from './names'
import { usePersonSheet } from './PersonSheet'
import { openInBrowser } from './openInBrowser'
import { buildRows } from './rowItems'
import { useChatCommands } from './useChatCommands'
import { KEYBOARD_PADS } from './SpaceFrame'
import { useAmountText } from './useAmountText'
import { canEditMessage, canPost, canRemoveMessage, isAdmin, isAgent } from './spaceModel'
import { decodeMentions } from './core/format'
import type { AskChoice, ChatMessage } from './core/messenger'
import { friendlyError } from './errors'
import { isOneToOne, sendAskAnswer } from './askModel'

export function RepliesScreen() {
  const { chat: chatId, parent } = useLocalSearchParams<{ chat: string; parent: string }>()
  const { t, i18n } = useTranslation()
  const { colors } = useTheme()
  const insets = useSafeAreaInsets()
  const { messenger, snapshot } = useMessages()
  useMessagesOnScreen()
  const people = usePeople()
  const amountText = useAmountText()
  const { nameOf, kindOf, avatarOf } = people
  const personSheet = usePersonSheet(people)
  const openPerson = personSheet.openPerson
  const chat = snapshot.chats.find(c => c.id === chatId)
  const me = snapshot.me?.w ?? ''
  const reactions = useReactionTools(chatId, people)
  const [data, setData] = useState<{ parent?: ChatMessage; replies: ChatMessage[] } | null>(null)
  const list = useRef<FlatList<RowItem>>(null)
  const stick = useRef(true)
  const [editing, setEditing] = useState<ChatMessage | null>(null)
  const [reduced, setReduced] = useState(false)
  useEffect(() => {
    void AccessibilityInfo.isReduceMotionEnabled().then(setReduced)
  }, [])

  // Read again when this chat changes (a reply or reaction arrives, a reply is sent), not on every
  // message in every other chat.
  const version = useChatVersion(chatId)
  useEffect(() => {
    if (!messenger || !chatId || !parent) return
    let alive = true
    void messenger.thread(chatId, parent).then(d => alive && setData(d)).catch(() => alive && setData({ replies: [] }))
    return () => {
      alive = false
    }
  }, [messenger, chatId, parent, version])

  const info = messenger && chatId && parent ? messenger.threadInfo(chatId, parent) : undefined
  useEffect(() => {
    if (messenger && chatId && parent && info && info.unread > 0) void messenger.markThreadRead(chatId, parent)
  }, [messenger, chatId, parent, info?.unread]) // eslint-disable-line react-hooks/exhaustive-deps

  const rows = useMemo<RowItem[]>(() => {
    if (!data?.parent) return []
    return buildRows([data.parent, ...data.replies], { amountText, me, locale: i18n.language, nameOf, kindOf, avatarOf, t: t as never, inThread: true, isAgent: p => !!messenger && isAgent(x => messenger.devicesOf(x), p, me), pins: chat?.pins, checkable: paymentsCheckable() })
  }, [data, me, i18n.language, nameOf, kindOf, avatarOf, t, messenger, chat?.pins, amountText])
  const head = rows[0]
  const replies = rows.slice(1)

  const { toggle, showWho, openPicker } = reactions
  const frequent = reactions.frequent
  const mentionable = useMemo(() => (chat ? chat.persons.filter(p => p !== me).map(p => ({ person: p, name: nameOf(p) })) : []), [chat, me, nameOf])
  const commands = useChatCommands({ chat, me, people, mentionable })
  const admin = isAdmin(chat, me)
  const onActions = useCallback(
    (m: ChatMessage) => {
      // still being sent: it has no real id yet, so nothing can point at it
      if (m.sending) return
      const items: MenuItem[] = []
      if (!m.deleted) items.push({ key: 'react', label: t('msg_add_reaction'), icon: 'happy-outline', onPress: () => openPicker(m.id) })
      if (m.body && !m.deleted && m.kind !== 'payment') items.push({ key: 'copy', label: t('msg_copy_text'), icon: 'copy-outline', onPress: () => void Clipboard.setStringAsync(m.body).then(() => showToast(t('msg_copied'), { type: 'success' })).catch(() => {}) })
      if (canEditMessage(m)) items.push({ key: 'edit', label: t('msg_edit'), icon: 'create-outline', onPress: () => setEditing(m) })
      if (messenger && chatId && canRemoveMessage(m, admin)) items.push({ key: 'delete', label: t('msg_delete'), icon: 'trash-outline', destructive: true, onPress: () => confirmDestructive({ title: t('msg_delete_title'), message: t('msg_delete_confirm'), action: t('msg_delete'), onConfirm: () => void messenger.remove(chatId, m.id).catch(e => showToast(friendlyError(e), { type: 'error' })) }) })
      showMessagesMenu({ chips: m.deleted ? [] : frequent.slice(0, 5).map(emoji => ({ key: emoji, label: emoji, name: t('msg_react_with', { emoji }), onPress: () => toggle(m.id, emoji) })), items })
    },
    [t, frequent, openPicker, toggle, messenger, chatId, admin]
  )
  const noop = useCallback(() => {}, [])
  // a request card in a thread pays or cancels as it does in the chat; the rows call these through a ref so they never change
  const commandsRef = useRef(commands)
  useEffect(() => {
    commandsRef.current = commands
  })
  const onPayRequest = useCallback((m: ChatMessage) => commandsRef.current.payRequest(m), [])
  const onCancelRequest = useCallback((m: ChatMessage) => void commandsRef.current.cancelRequest(m), [])
  // the question a thread is under answers here as it does in the chat (AskCard)
  const askChat = !!chat && isOneToOne(chat)
  const askCanAnswer = !!chat && canPost(chat)
  const askRef = useRef({ messenger, chatId, me })
  askRef.current = { messenger, chatId, me }
  const onAsk = useCallback(async (m: ChatMessage, choice: AskChoice) => {
    const { messenger: current, chatId: id, me: self } = askRef.current
    if (current && id) await sendAskAnswer(current, id, m, self, choice)
  }, [])
  const renderRow = useCallback(
    (item: RowItem) => (
      <MessageRow item={item} variant="flat" group inThread me={me} nameOf={nameOf} avatarOf={avatarOf} onActions={onActions} onOpenThread={noop} onToggle={toggle} onWho={showWho} onAdd={openPicker} onLink={openInBrowser} onPayRequest={onPayRequest} onCancelRequest={onCancelRequest} askChat={askChat} onAsk={askCanAnswer ? onAsk : undefined} onPerson={openPerson} />
    ),
    [me, nameOf, avatarOf, onActions, noop, toggle, showWho, openPicker, onPayRequest, onCancelRequest, askChat, askCanAnswer, onAsk, openPerson]
  )

  const back = () => router.back()
  if (!chat || !messenger || !parent) {
    return (
      <View style={{ flex: 1, paddingTop: insets.top }}>
        <ScreenGradient from={colors.canvasTop} to={colors.canvasBase} height={360} />
        <ScreenHeader title={t('msg_thread')} onBack={back} />
      </View>
    )
  }
  const where = chatTitle(chat, nameOf, t('msg_just_you'))
  const followed = !!info?.followed
  const fail = (error: unknown) => showToast(friendlyError(error), { type: 'error' })
  const follow = () => void messenger.followThread(chat.id, parent, !followed).catch(fail)
  const count = info?.count ?? replies.length
  const divider = (
    <View style={styles.divider} accessibilityRole="header">
      <Text style={[typography.footnote, { color: colors.textSecondary, fontWeight: '600' }]} maxFontSizeMultiplier={1.6}>{count === 1 ? t('msg_one_reply') : t('msg_replies', { count })}</Text>
      <View style={[styles.rule, { backgroundColor: colors.separator }]} />
    </View>
  )

  return (
    <KeyboardAvoidingView style={{ flex: 1, paddingTop: insets.top }} behavior={KEYBOARD_PADS ? 'padding' : undefined}>
      <ScreenGradient from={colors.canvasTop} to={colors.canvasBase} height={360} />
      <ScreenHeader
        onBack={back}
        center={
          <View style={{ alignItems: 'center' }}>
            <Text style={[typography.headline, { color: colors.textPrimary }]} numberOfLines={1} maxFontSizeMultiplier={1.4}>{t('msg_thread')}</Text>
            <Text style={[typography.footnote, { color: colors.textSecondary }]} numberOfLines={1} maxFontSizeMultiplier={1.4}>{where}</Text>
          </View>
        }
        trailing={<HeaderIconButton icon={followed ? 'notifications' : 'notifications-outline'} selected={followed} onPress={follow} accessibilityLabel={followed ? t('msg_unfollow_thread') : t('msg_follow_thread')} />}
      />
      {data && !data.parent ? (
        <EmptyState art={<ChatArt mode="closed" />} title={t('msg_thread_missing_title')} body={t('msg_thread_missing_body')} action={{ label: t('msg_back_to_chats'), onPress: back }} />
      ) : (
        <FlatList
          ref={list}
          data={replies}
          keyExtractor={r => r.id}
          renderItem={({ item }) => renderRow(item)}
          ListHeaderComponent={<View>{head && renderRow(head)}{count > 0 && divider}{count === 0 && <EmptyState compact art={<ChatArt mode="empty" scale={0.7} />} title={t('msg_no_replies_title')} body={t('msg_no_replies_body')} />}</View>}
          ListFooterComponent={commands.responses}
          onContentSizeChange={() => stick.current && list.current?.scrollToEnd({ animated: !reduced })}
          onScrollBeginDrag={() => (stick.current = false)}
          keyboardShouldPersistTaps="handled"
          keyboardDismissMode={Platform.OS === 'ios' ? 'interactive' : 'on-drag'}
          style={{ flex: 1 }}
          contentContainerStyle={{ paddingHorizontal: spacing.md, paddingVertical: spacing.lg, flexGrow: 1 }}
          accessibilityLabel={t('msg_thread')}
        />
      )}
      <MessagesMenuHost />
      {reactions.element}
      {commands.element}
      {canPost(chat) && (
        <Composer
          key={editing?.id ?? 'new'}
          commands
          editing={!!editing}
          onCancelEdit={() => setEditing(null)}
          initial={editing ? { text: decodeMentions(editing.markdown ?? editing.body, nameOf), picked: (editing.mentions ?? []).map(who => ({ name: nameOf(who), who })) } : undefined}
          placeholder={t('msg_reply_placeholder')}
          people={mentionable}
          avatarOf={avatarOf}
          also={chat.kind === 'channel' ? t('msg_also_send_channel', { name: chat.name ?? '' }) : t('msg_also_send_chat')}
          onSend={async (text, alsoChat) => {
            if (editing) {
              await messenger.edit(chat.id, editing.id, text)
              setEditing(null)
              return
            }
            stick.current = true
            // a command runs here (a /tip pays the thread's parent message's author); anything else is a reply
            const result = await commands.interpret(text, { parent: data?.parent })
            if ('send' in result) await messenger.send(chat.id, result.send, { thread: parent, alsoChat })
            else return result.handled
          }}
        />
      )}
      {personSheet.element}
    </KeyboardAvoidingView>
  )
}

const styles = StyleSheet.create({
  divider: { flexDirection: 'row', alignItems: 'center', gap: spacing.md, marginVertical: spacing.md },
  rule: { flex: 1, height: StyleSheet.hairlineWidth }
})

export default RepliesScreen
