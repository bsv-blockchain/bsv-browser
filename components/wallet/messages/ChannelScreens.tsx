/**
 * Channel screens:
 * - Browse channels (/messages/browse?ws=): a workspace's open channels, each with Join or Open.
 * - Create a channel (/messages/create-channel?ws=): name (live #name), topic, private.
 * - Channel details (/messages/details?chat=, for a channel): admins edit the name and topic; members,
 *   invite, mute, archive, leave.
 * - Members (/messages/members?chat=, a channel or a workspace): who is in, admins marked; admins make
 *   others admins or remove them.
 */
import React, { useEffect, useMemo, useState } from 'react'
import { FlatList, Pressable, StyleSheet, Text, TextInput, View } from 'react-native'
import { router, useLocalSearchParams } from 'expo-router'
import { Ionicons } from '@expo/vector-icons'
import { useTranslation } from 'react-i18next'
import { useSafeAreaInsets } from 'react-native-safe-area-context'
import { useTheme } from '@bsv/expo-wallet-toolbox/core/theme/ThemeContext'
import { radii, spacing, typography } from '@bsv/expo-wallet-toolbox/core/theme/tokens'
import { Button } from '@bsv/expo-wallet-toolbox/ui/components/ui/Button'
import { GroupedSection } from '@bsv/expo-wallet-toolbox/ui/components/ui/GroupedList'
import { ListRow } from '@bsv/expo-wallet-toolbox/ui/components/ui/ListRow'
import ScreenGradient from '@bsv/expo-wallet-toolbox/ui/components/ui/ScreenGradient'
import { HeaderIconButton } from '@bsv/expo-wallet-toolbox/ui/components/ui/ScreenHeader'
import { showToast } from '@bsv/expo-wallet-toolbox/ui/components/ui/Toast'
import { ChatArt } from '@/components/art/ChatArt'
import { EmptyState } from '@/components/art/EmptyState'
import { NoMatchArt } from '@/components/art/NoMatchArt'
import { SwitchRow } from '@/components/settings/SwitchRow'
import { WalletScreenHeader } from '@/components/wallet/WalletScreenHeader'
import { AgentTag, Avatar, nameColour, SpaceTile } from './Avatars'
import { MessagesMenuHost, showMessagesMenu, confirmDestructive, type MenuItem } from './menus'
import { useMessages } from './messagesStore'
import { usePeople } from './names'
import { usePersonSheet } from './PersonSheet'
import { PeoplePicker } from './PeoplePicker'
import { Field, Frame, useAutoFocus } from './SpaceFrame'
import { channelEdit, channelPreview, isAdmin, isAgent } from './spaceModel'
import { confirmArchive, confirmLeaveChannel, toggleMute, useBackToMessages } from './spaceActions'
import type { ChatSummary } from './core/messenger'
import { friendlyError } from './errors'

const fail = (error: unknown) => showToast(friendlyError(error), { type: 'error' })

/** A screen that needs a chat and the messenger: its header alone while they load. */
function Waiting({ title }: { title: string }) {
  const { colors } = useTheme()
  const insets = useSafeAreaInsets()
  return (
    <View style={{ flex: 1, paddingTop: insets.top }}>
      <ScreenGradient from={colors.canvasTop} to={colors.canvasBase} height={360} />
      <WalletScreenHeader title={title} onBack={() => router.back()} />
    </View>
  )
}

// ── Browse ──────────────────────────────────────────────────────────────────

export function BrowseChannelsScreen() {
  const { ws } = useLocalSearchParams<{ ws: string }>()
  const { t } = useTranslation()
  const { colors } = useTheme()
  const { messenger, snapshot } = useMessages()
  const [query, setQuery] = useState('')
  const [busy, setBusy] = useState<string | null>(null)
  // snapshot.rev: the directory and who has joined change with it
  // eslint-disable-next-line react-hooks/exhaustive-deps
  const entries = useMemo(() => (messenger && ws ? messenger.channelDirectory(ws).filter(e => !e.archived) : []), [messenger, ws, snapshot.rev])
  const q = query.trim().toLowerCase()
  const shown = entries.filter(e => !q || e.name.includes(q) || (e.topic ?? '').toLowerCase().includes(q))

  const join = async (id: string) => {
    if (!messenger) return
    setBusy(id)
    try {
      await messenger.joinChannel(id)
      router.push({ pathname: '/messages/[chat]', params: { chat: id } })
    } catch (error) {
      fail(error)
    } finally {
      setBusy(null)
    }
  }
  const create = () => router.push({ pathname: '/messages/create-channel', params: { ws } })

  return (
    <Frame title={t('msg_browse_channels')} scroll={false} trailing={<HeaderIconButton icon="add" onPress={create} accessibilityLabel={t('msg_create_channel')} />}>
      {entries.length === 0 ? (
        <EmptyState art={<ChatArt mode="list" />} title={t('msg_browse_empty')} action={{ label: t('msg_create_channel'), onPress: create }} />
      ) : (
        <>
          <View style={[styles.search, { backgroundColor: colors.fillSecondary }]}>
            <Ionicons name="search" size={16} color={colors.textSecondary} />
            <TextInput value={query} onChangeText={setQuery} placeholder={t('msg_browse_search')} placeholderTextColor={colors.textTertiary} autoCapitalize="none" autoCorrect={false} style={[typography.body, { flex: 1, color: colors.textPrimary, paddingVertical: spacing.sm }]} accessibilityLabel={t('msg_browse_search')} />
          </View>
          <FlatList
            data={shown}
            keyExtractor={e => e.id}
            keyboardShouldPersistTaps="handled"
            contentContainerStyle={{ paddingHorizontal: spacing.sm, paddingBottom: spacing.xxxl, flexGrow: 1 }}
            ListEmptyComponent={<EmptyState art={<NoMatchArt />} title={t('msg_browse_no_match')} />}
            renderItem={({ item: e }) => (
              <View style={styles.row}>
                {/* what the channel is, as one thing to a screen reader; Join or Open stays its own button */}
                <View style={styles.rowInfo} accessible accessibilityLabel={[`#${e.name}`, e.topic, e.members ? t('msg_members_count', { count: e.members }) : ''].filter(Boolean).join('. ')}>
                  <SpaceTile kind="channel" size={40} />
                  <View style={{ flex: 1, minWidth: 0 }}>
                    <Text style={[typography.headline, { color: colors.textPrimary }]} numberOfLines={1} maxFontSizeMultiplier={1.6}>{`#${e.name}`}</Text>
                    {!!e.topic && <Text style={[typography.subhead, { color: colors.textSecondary }]} numberOfLines={1} maxFontSizeMultiplier={1.6}>{e.topic}</Text>}
                    {!!e.members && <Text style={[typography.footnote, { color: colors.textSecondary }]} maxFontSizeMultiplier={1.6}>{t('msg_members_count', { count: e.members })}</Text>}
                  </View>
                </View>
                {e.joined
                  ? <Button label={t('msg_open')} variant="secondary" size="small" onPress={() => router.push({ pathname: '/messages/[chat]', params: { chat: e.id } })} accessibilityLabel={`${t('msg_open')} #${e.name}`} />
                  : <Button label={t('msg_join')} size="small" haptic="tap" loading={busy === e.id} onPress={() => void join(e.id)} accessibilityLabel={`${t('msg_join')} #${e.name}`} />}
              </View>
            )}
          />
        </>
      )}
    </Frame>
  )
}

// ── Create ──────────────────────────────────────────────────────────────────

export function CreateChannelScreen() {
  const { ws } = useLocalSearchParams<{ ws: string }>()
  const { t } = useTranslation()
  const { colors } = useTheme()
  const { messenger } = useMessages()
  const [name, setName] = useState('')
  const [topic, setTopic] = useState('')
  const [isPrivate, setPrivate] = useState(false)
  const [people, setPeople] = useState<string[]>([])
  const [busy, setBusy] = useState(false)
  const nameRef = useAutoFocus()
  const preview = channelPreview(name)
  const create = async () => {
    if (!messenger || !ws || !preview) return
    setBusy(true)
    try {
      const id = await messenger.createChannel(ws, name, { topic, private: isPrivate })
      // a private channel starts with the people picked below
      if (isPrivate && people.length) await messenger.addPeople(id, people).catch(fail)
      router.replace({ pathname: '/messages/[chat]', params: { chat: id } })
    } catch (error) {
      fail(error)
    } finally {
      setBusy(false)
    }
  }
  return (
    <Frame title={t('msg_create_channel')} footer={<Button label={t('msg_create')} haptic="tap" onPress={() => void create()} disabled={!preview || !messenger} loading={busy} fullWidth />}>
      <View style={{ gap: spacing.xs }}>
        <Field label={t('msg_channel_name')} inputRef={nameRef} value={name} onChangeText={setName} autoFocus autoCapitalize="none" autoCorrect={false} maxLength={80} returnKeyType="next" />
        <Text style={[typography.subhead, { color: preview ? colors.textPrimary : colors.textTertiary, fontWeight: '600', marginHorizontal: spacing.xs }]} accessibilityLiveRegion="polite" maxFontSizeMultiplier={1.6}>{`#${preview}`}</Text>
      </View>
      <Field label={t('msg_channel_topic')} value={topic} onChangeText={setTopic} maxLength={250} />
      <GroupedSection>
        <SwitchRow label={t('msg_private')} subtitle={t('msg_private_hint')} icon="lock-closed-outline" value={isPrivate} onChange={setPrivate} isLast />
      </GroupedSection>
      {isPrivate && (
        <View style={{ gap: spacing.sm }}>
          <Text style={[typography.footnote, { color: colors.textSecondary, fontWeight: '600', marginHorizontal: spacing.xs }]} accessibilityRole="header" maxFontSizeMultiplier={1.6}>{t('msg_add_people')}</Text>
          <PeoplePicker onChange={setPeople} autoFocus={false} />
        </View>
      )}
    </Frame>
  )
}

// ── Details ─────────────────────────────────────────────────────────────────

export function ChannelDetailsScreen({ chat }: { chat: ChatSummary }) {
  const backToMessages = useBackToMessages()
  const { t } = useTranslation()
  const { colors } = useTheme()
  const { messenger, snapshot } = useMessages()
  const me = snapshot.me?.w ?? ''
  const admin = isAdmin(chat, me)
  // What was typed, once something was (null: untouched). Until then the fields follow the channel, so
  // a rename by another admin shows here instead of turning into a Save that would undo it.
  const [typedName, setName] = useState<string | null>(null)
  const [typedTopic, setTopic] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)
  if (!messenger) return <Waiting title={t('msg_channel_details')} />
  const name = typedName ?? chat.name ?? ''
  const topic = typedTopic ?? chat.x?.topic ?? ''
  const { dirty, change } = channelEdit({ name: typedName, topic: typedTopic }, { name: chat.name, topic: chat.x?.topic })
  const save = async () => {
    setBusy(true)
    try {
      await messenger.updateSpace(chat.id, change)
      setName(null)
      setTopic(null)
      showToast(t('msg_saved'), { type: 'success' })
    } catch (error) {
      fail(error)
    } finally {
      setBusy(false)
    }
  }
  const active = chat.state === 'active'
  const isDefault = !!chat.x?.ws && !!snapshot.chats.find(c => c.id === chat.x?.ws)?.x?.defaults?.includes(chat.id)
  return (
    <Frame title={`#${chat.name}`} footer={admin && dirty ? <Button label={t('msg_save')} haptic="tap" onPress={() => void save()} loading={busy} disabled={!channelPreview(name)} fullWidth /> : undefined}>
      <View style={{ alignItems: 'center' }}><SpaceTile kind="channel" isPrivate={chat.x?.private} size={72} /></View>
      {admin ? (
        <>
          <View style={{ gap: spacing.xs }}>
            <Field label={t('msg_channel_name')} value={name} onChangeText={setName} autoCapitalize="none" autoCorrect={false} maxLength={80} />
            <Text style={[typography.subhead, { color: colors.textPrimary, fontWeight: '600', marginHorizontal: spacing.xs }]} maxFontSizeMultiplier={1.6}>{`#${channelPreview(name)}`}</Text>
          </View>
          <Field label={t('msg_channel_topic')} value={topic} onChangeText={setTopic} maxLength={250} />
        </>
      ) : (
        <GroupedSection>
          <ListRow label={`#${chat.name}`} subtitle={chat.x?.topic || undefined} icon={chat.x?.private ? 'lock-closed-outline' : 'pricetag-outline'} showChevron={false} isLast />
        </GroupedSection>
      )}
      <GroupedSection>
        <ListRow label={t('msg_members')} value={String(chat.persons.length)} icon="people-outline" onPress={() => router.push({ pathname: '/messages/members', params: { chat: chat.id } })} isLast={!active} />
        {active && <ListRow label={t('msg_invite_people')} icon="person-add-outline" onPress={() => router.push({ pathname: '/messages/invite', params: { chat: chat.id } })} isLast />}
      </GroupedSection>
      {isDefault && (
        <GroupedSection>
          <ListRow label={t('msg_default_channel_note')} icon="enter-outline" showChevron={false} isLast />
        </GroupedSection>
      )}
      <GroupedSection footer={t('msg_mute_hint')}>
        <SwitchRow label={t('msg_mute')} icon="notifications-off-outline" value={!!chat.muted} onChange={() => toggleMute(messenger, chat)} isLast />
      </GroupedSection>
      <GroupedSection>
        {admin && <ListRow label={chat.x?.archived ? t('msg_unarchive_channel') : t('msg_archive_channel')} icon="archive-outline" showChevron={false} onPress={() => confirmArchive(messenger, chat, t)} />}
        <ListRow label={t('msg_leave_channel')} icon="log-out-outline" destructive showChevron={false} onPress={() => confirmLeaveChannel(messenger, chat, t, backToMessages)} isLast />
      </GroupedSection>
    </Frame>
  )
}

// ── Members ─────────────────────────────────────────────────────────────────

export function MembersScreen() {
  const { chat: chatId } = useLocalSearchParams<{ chat: string }>()
  const { t } = useTranslation()
  const { colors } = useTheme()
  const { messenger, snapshot } = useMessages()
  const people = usePeople()
  const { nameOf, kindOf, avatarOf, selfChosen } = people
  const personSheet = usePersonSheet(people)
  const chat = snapshot.chats.find(c => c.id === chatId)
  const me = snapshot.me?.w ?? ''
  // who has joined is read from the group (async), again whenever the snapshot changes
  const [details, setDetails] = useState<Array<{ person: string; admin: boolean; joined: boolean; devices: number }> | null>(null)
  useEffect(() => {
    if (!messenger || !chatId) return
    let alive = true
    void messenger.memberDetails(chatId).then(d => alive && setDetails(d)).catch(() => {})
    return () => {
      alive = false
    }
  }, [messenger, chatId, snapshot.rev])
  const members = useMemo(() => {
    const list = details ?? (messenger && chatId ? messenger.membersOf(chatId).map(m => ({ ...m, joined: true })) : [])
    return [...list].sort((a, b) => Number(b.admin) - Number(a.admin) || nameOf(a.person).localeCompare(nameOf(b.person)))
  }, [details, messenger, chatId, nameOf])
  if (!chat || !messenger) return <Waiting title={t('msg_members')} />
  const admin = isAdmin(chat, me)
  const workspace = chat.kind === 'workspace'

  const menu = (person: string) => {
    const name = nameOf(person)
    const items: MenuItem[] = []
    if (!chat.x?.admins.includes(person)) {
      items.push({ key: 'admin', label: t('msg_make_admin'), icon: 'shield-checkmark-outline', onPress: () => void messenger.updateSpace(chat.id, { admins: [...(chat.x?.admins ?? []), person] }).then(() => showToast(t('msg_made_admin', { name }), { type: 'success' })).catch(fail) })
    }
    items.push({
      key: 'remove',
      label: workspace ? t('msg_remove_from_workspace') : t('msg_remove_from_channel'),
      icon: 'person-remove-outline',
      destructive: true,
      onPress: () => confirmDestructive({ title: t('msg_remove_person_title', { name }), message: t('msg_remove_person_confirm'), action: t('msg_remove'), onConfirm: () => void messenger.removePerson(chat.id, person).then(() => showToast(t('msg_removed_person', { name }))).catch(fail) })
    })
    showMessagesMenu({ title: name, items })
  }

  return (
    <View style={{ flex: 1 }}>
    <Frame title={t('msg_members')} scroll={false} trailing={chat.state === 'active' ? <HeaderIconButton icon="person-add-outline" onPress={() => router.push({ pathname: '/messages/invite', params: { chat: chat.id } })} accessibilityLabel={t('msg_invite_people')} /> : undefined}>
      <FlatList
        data={members}
        keyExtractor={m => m.person}
        contentContainerStyle={{ paddingHorizontal: spacing.sm, paddingBottom: spacing.xxxl }}
        ListHeaderComponent={<Text style={[typography.footnote, styles.heading, { color: colors.textSecondary }]} accessibilityRole="header">{t('msg_members_count', { count: members.length })}</Text>}
        renderItem={({ item: m }) => (
          <View style={styles.row}>
            {/* who this is, as one thing to a screen reader (a tap opens who they are); the admin menu stays its own button */}
            <Pressable onPress={m.person === me ? undefined : () => personSheet.openPerson(m.person)} disabled={m.person === me} accessibilityRole={m.person === me ? undefined : 'button'} accessibilityHint={m.person === me ? undefined : t('msg_cmd_whois_title')} style={({ pressed }) => [styles.rowInfo, pressed && { opacity: 0.6 }]} accessible accessibilityLabel={[isAgent(x => messenger.devicesOf(x), m.person, me) ? t('msg_agent_label', { name: nameOf(m.person) }) : m.person === me ? t('msg_you') : nameOf(m.person), m.admin ? t('msg_admin') : '', m.joined ? '' : t('msg_invited'), selfChosen(m.person) ? t('msg_name_they_chose') : ''].filter(Boolean).join('. ')}>
              <Avatar person={m.person} me={me} avatarUrl={avatarOf(m.person)} size={40} agent={isAgent(x => messenger.devicesOf(x), m.person, me)} />
              <View style={{ flex: 1, minWidth: 0 }}>
                <View style={styles.nameLine}>
                  <Text style={[typography.headline, { color: m.person === me ? colors.textPrimary : nameColour(kindOf(m.person), colors), flexShrink: 1 }]} numberOfLines={1} maxFontSizeMultiplier={1.6}>{m.person === me ? t('msg_you') : nameOf(m.person)}</Text>
                  {isAgent(x => messenger.devicesOf(x), m.person, me) && <AgentTag />}
                </View>
                {(!m.joined || selfChosen(m.person)) && <Text style={[typography.footnote, { color: colors.textSecondary }]} maxFontSizeMultiplier={1.6}>{[!m.joined ? t('msg_invited') : '', selfChosen(m.person) ? t('msg_name_they_chose') : ''].filter(Boolean).join(' · ')}</Text>}
                {m.admin && <Text style={[styles.adminBadge, { color: colors.background, backgroundColor: colors.textPrimary }]} maxFontSizeMultiplier={1.4}>{t('msg_admin')}</Text>}
              </View>
            </Pressable>
            {admin && m.person !== me && (
              <Pressable onPress={() => menu(m.person)} accessibilityRole="button" accessibilityLabel={`${t('msg_more')}: ${nameOf(m.person)}`} hitSlop={4} style={styles.more}>
                <Ionicons name="ellipsis-horizontal" size={20} color={colors.textSecondary} />
              </Pressable>
            )}
          </View>
        )}
      />
      <MessagesMenuHost />
    </Frame>
    {personSheet.element}
    </View>
  )
}

const styles = StyleSheet.create({
  search: { flexDirection: 'row', alignItems: 'center', gap: spacing.sm, marginHorizontal: spacing.lg, marginBottom: spacing.sm, paddingHorizontal: spacing.md, minHeight: 40, borderRadius: radii.md },
  row: { flexDirection: 'row', alignItems: 'center', gap: spacing.md, minHeight: 56, paddingHorizontal: spacing.md, paddingVertical: spacing.sm },
  rowInfo: { flex: 1, minWidth: 0, flexDirection: 'row', alignItems: 'center', gap: spacing.md },
  heading: { fontWeight: '700', textTransform: 'uppercase', letterSpacing: 0.4, marginTop: spacing.sm, marginBottom: spacing.xs, marginHorizontal: spacing.md },
  adminBadge: { alignSelf: 'flex-start', ...typography.caption1, fontWeight: '700', paddingHorizontal: 8, paddingVertical: 1, borderRadius: 999, overflow: 'hidden', marginTop: 2 },
  nameLine: { flexDirection: 'row', alignItems: 'center', gap: spacing.xs },
  more: { width: 44, height: 44, alignItems: 'center', justifyContent: 'center' }
})
