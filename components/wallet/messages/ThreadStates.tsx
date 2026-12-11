/**
 * The states of a conversation that aren't a list of messages, each a centred empty state (the
 * app's EmptyState: picture, short title, one line, the action that applies):
 * - request: someone wants to chat. Accept, Decline, Add to contacts.
 * - waiting: you asked, they haven't accepted yet.
 * - device: this chat is on another of your devices, which has to add this one.
 * - joining: the chat's encryption is being set up.
 * - left / declined: it has ended.
 * - hello: an open chat with nothing said yet.
 * People are named by their contact name or certified name, else a short identifier, never the whole key.
 */
import React, { useState } from 'react'
import { StyleSheet, View } from 'react-native'
import { router } from 'expo-router'
import { useTranslation } from 'react-i18next'
import { spacing } from '@bsv/expo-wallet-toolbox/core/theme/tokens'
import { Button } from '@bsv/expo-wallet-toolbox/ui/components/ui/Button'
import { showToast } from '@bsv/expo-wallet-toolbox/ui/components/ui/Toast'
import { EmptyState } from '@/components/art/EmptyState'
import { ChatArt } from '@/components/art/ChatArt'
import { ChatRequestArt } from '@/components/art/ChatRequestArt'
import { JoiningArt } from '@/components/art/JoiningArt'
import { WaitingArt } from '@/components/art/WaitingArt'
import { Avatar, ChatAvatar } from './Avatars'
import { useMessages } from './messagesStore'
import { addContactRoute, chatTitle, waitsForDevice } from './names'
import type { ChatSummary } from './core/messenger'

export type ThreadStateKind = 'request' | 'waiting' | 'device' | 'joining' | 'left' | 'declined' | 'hello'

/** Which state the chat is in, or null when it just shows its messages. */
export function threadStateOf(chat: ChatSummary, me: string, myDevice: string | undefined, hasMessages: boolean): ThreadStateKind | null {
  switch (chat.state) {
    case 'request': return 'request'
    case 'waiting':
    case 'joining':
      return waitsForDevice(chat, myDevice) ? 'device' : chat.state === 'waiting' && chat.createdBy === me ? 'waiting' : 'joining'
    case 'left': return 'left'
    case 'declined': return 'declined'
    default: return !hasMessages && !chat.last ? 'hello' : null
  }
}

interface People {
  nameOf: (key: string) => string
  avatarOf: (key: string) => string | undefined
  isContact: (key: string) => boolean
}

export function ThreadState({ kind, chat, group, people, compact = false }: { kind: ThreadStateKind; chat: ChatSummary; group: boolean; people: People; compact?: boolean }) {
  const { t } = useTranslation()
  const { nameOf } = people
  const me = useMessages().snapshot.me?.w
  const scale = compact ? 0.7 : 0.9
  const names = chatTitle({ others: chat.others }, nameOf, t('msg_just_you'))
  const toBackButton = { label: t('msg_back_to_chats'), onPress: () => router.back() }

  switch (kind) {
    case 'request':
      return <RequestState chat={chat} people={people} scale={scale} compact={compact} />
    case 'waiting':
      return <EmptyState compact={compact} art={<WaitingArt scale={scale} you={me ? <Avatar person={me} me={me} size={30} /> : undefined} them={<ChatAvatar chat={chat} me={me} avatarOf={people.avatarOf} size={30} />} />} title={chat.others.length > 1 ? t('msg_waiting_group_title') : t('msg_waiting_title', { name: names })} body={t('msg_waiting_body')} />
    case 'device':
      return <EmptyState compact={compact} art={<WaitingArt device scale={scale} />} title={t('msg_waiting_device_title')} body={t('msg_waiting_device_body')} />
    case 'joining':
      return <EmptyState compact={compact} art={<JoiningArt scale={scale} />} title={t('msg_joining_title')} body={t('msg_joining_body')} />
    case 'left':
      return <EmptyState compact={compact} art={<ChatArt mode="closed" scale={scale} />} title={t('msg_left_title')} body={t('msg_left_body')} action={toBackButton} />
    case 'declined':
      return <EmptyState compact={compact} art={<ChatArt mode="closed" scale={scale} />} title={t('msg_declined_title')} body={t('msg_declined_body')} action={toBackButton} />
    case 'hello':
      return <EmptyState compact={compact} art={<ChatArt mode="empty" scale={scale} />} title={group ? t('msg_hello_group_title') : t('msg_hello_title', { name: names })} body={group ? t('msg_hello_group_body') : t('msg_hello_body', { name: names })} />
  }
}

function RequestState({ chat, people, scale, compact }: { chat: ChatSummary; people: People; scale: number; compact: boolean }) {
  const { t } = useTranslation()
  const { messenger } = useMessages()
  const [busy, setBusy] = useState(false)
  const { nameOf, avatarOf, isContact } = people
  const from = chat.createdBy
  const known = isContact(from)
  const name = nameOf(from)
  const act = async (accept: boolean) => {
    if (!messenger) return
    setBusy(true)
    try {
      await (accept ? messenger.accept(chat.id) : messenger.decline(chat.id))
      if (!accept) router.back()
    } catch (error) {
      showToast((error as Error).message, { type: 'error' })
    } finally {
      setBusy(false)
    }
  }
  return (
    <EmptyState
      compact={compact}
      art={
        <View style={styles.art}>
          <ChatRequestArt scale={scale} />
          <View style={styles.face}>
            <Avatar person={from} avatarUrl={avatarOf(from)} size={48} />
          </View>
        </View>
      }
      title={chat.name ? t('msg_request_group', { name, group: chat.name }) : t('msg_request_dm', { name })}
      body={known ? t('msg_request_body_known') : t('msg_request_body')}
    >
      <View style={styles.actions}>
        <Button label={t('msg_decline')} variant="secondary" onPress={() => void act(false)} disabled={busy} style={styles.action} />
        <Button label={t('msg_accept')} onPress={() => void act(true)} loading={busy} style={styles.action} />
      </View>
      {!known && <Button label={t('msg_add_to_contacts')} variant="plain" size="medium" icon="person-add-outline" onPress={() => router.push(addContactRoute(from, nameOf))} style={styles.contact} />}
    </EmptyState>
  )
}

const styles = StyleSheet.create({
  art: { alignItems: 'center' },
  face: { marginTop: -spacing.md },
  actions: { flexDirection: 'row', gap: spacing.sm, marginTop: spacing.xl, alignSelf: 'stretch' },
  action: { flex: 1 },
  contact: { marginTop: spacing.sm }
})
