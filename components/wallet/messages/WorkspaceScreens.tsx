/**
 * Workspace screens:
 * - Start a workspace (/messages/new-workspace)
 * - Workspace settings (/messages/workspace?ws=): picture, name and about (admins edit), people asking
 *   to join, members, invite, default channels (admins), leave.
 * - Invite (/messages/invite?chat=&tab=, and /messages/invite-link?ws=): "Invite to <workspace>" with
 *   People (contacts or an identifier, and who is in or invited) and Link (QR, share, copy, how long,
 *   approval, the links with Stop link). A channel's invite is People alone.
 * - Join with a link (/messages/join, or /messages/join?link=<bsv-browser://join?...> from a tap or
 *   a scanned code): paste, a preview, Join, a waiting state, then "You're in" with #general.
 */
import React, { useEffect, useState } from 'react'
import { Share, StyleSheet, Text, View } from 'react-native'
import { router, useLocalSearchParams } from 'expo-router'
import * as Clipboard from 'expo-clipboard'
import QRCode from 'react-native-qrcode-svg'
import { useTranslation } from 'react-i18next'
import { useTheme } from '@bsv/expo-wallet-toolbox/core/theme/ThemeContext'
import { radii, spacing, typography } from '@bsv/expo-wallet-toolbox/core/theme/tokens'
import { Button } from '@bsv/expo-wallet-toolbox/ui/components/ui/Button'
import { GroupedSection } from '@bsv/expo-wallet-toolbox/ui/components/ui/GroupedList'
import { ListRow } from '@bsv/expo-wallet-toolbox/ui/components/ui/ListRow'
import { SegmentedControl } from '@bsv/expo-wallet-toolbox/ui/components/ui/SegmentedControl'
import { showToast } from '@bsv/expo-wallet-toolbox/ui/components/ui/Toast'
import { ChatArt } from '@/components/art/ChatArt'
import { ContactsArt } from '@/components/art/ContactsArt'
import { EmptyState } from '@/components/art/EmptyState'
import { WaitingArt } from '@/components/art/WaitingArt'
import { SwitchRow } from '@/components/settings/SwitchRow'
import { AgentTag, Avatar, SpaceTile } from './Avatars'
import type { ChatSummary } from './core/messenger'
import { PeoplePicker } from './PeoplePicker'
import { inviteLinkUrl, parseChannelLink, parseInviteLink, type InviteLinkFields } from './core/spaces'
import { KnockRow } from './KnockRow'
import { requestNamePrompt, useSelectedChip } from './messagesPrefs'
import { useMessages, useMessagesOnScreen } from './messagesStore'
import { useBrowserMode } from '@/context/BrowserModeContext'
import { usePeople } from './names'
import { Field, Frame, useAutoFocus } from './SpaceFrame'
import { channelsIn, isAdmin, isAgent, LINK_DAYS, linkStatus, MAX_DEFAULT_CHANNELS, toggleDefault } from './spaceModel'
import { confirmLeaveWorkspace, useBackToMessages } from './spaceActions'
import { friendlyError } from './errors'

const fail = (error: unknown) => showToast(friendlyError(error), { type: 'error' })

// ── Start ───────────────────────────────────────────────────────────────────

export function NewWorkspaceScreen() {
  const { t } = useTranslation()
  const { colors } = useTheme()
  const { messenger, snapshot } = useMessages()
  const [, select] = useSelectedChip(snapshot.me?.w)
  const [name, setName] = useState('')
  const [busy, setBusy] = useState(false)
  const nameRef = useAutoFocus()
  const start = async () => {
    if (!messenger || !name.trim()) return
    setBusy(true)
    try {
      const id = await messenger.createWorkspace(name)
      select(id)
      requestNamePrompt()
      router.back()
    } catch (error) {
      fail(error)
    } finally {
      setBusy(false)
    }
  }
  return (
    <Frame title={t('msg_start_workspace')} footer={<Button label={t('msg_start')} haptic="tap" onPress={() => void start()} disabled={!name.trim() || !messenger} loading={busy} fullWidth />}>
      <Field label={t('msg_workspace_name')} inputRef={nameRef} value={name} onChangeText={setName} autoFocus maxLength={60} returnKeyType="done" onSubmitEditing={() => void start()} />
      <Text style={[typography.subhead, { color: colors.textSecondary, marginHorizontal: spacing.xs }]} maxFontSizeMultiplier={1.6}>{t('msg_workspace_start_hint')}</Text>
    </Frame>
  )
}

// ── Settings ────────────────────────────────────────────────────────────────

export function WorkspaceScreen() {
  const backToMessages = useBackToMessages()
  const { ws } = useLocalSearchParams<{ ws: string }>()
  const { t } = useTranslation()
  const { messenger, snapshot } = useMessages()
  const { nameOf, avatarOf, selfChosen } = usePeople()
  const chat = snapshot.chats.find(c => c.id === ws)
  const me = snapshot.me?.w ?? ''
  // What was typed, once something was: until then the fields show the workspace as it is now, so a
  // screen opened before Messages loaded can't save empty fields over the real name and description.
  const [typedName, setName] = useState<string | null>(null)
  const [typedAbout, setAbout] = useState<string | null>(null)
  const [busy, setBusy] = useState(false)
  if (!chat || !messenger) return <Frame title={t('msg_workspace_settings')}>{null}</Frame>
  const name = typedName ?? chat.name ?? ''
  const about = typedAbout ?? chat.x?.about ?? ''
  const admin = isAdmin(chat, me)
  const dirty = name.trim() !== (chat.name ?? '') || about.trim() !== (chat.x?.about ?? '')
  const save = async () => {
    setBusy(true)
    try {
      await messenger.updateSpace(chat.id, { ...(typedName !== null ? { name } : {}), ...(typedAbout !== null ? { about } : {}) })
      setName(null)
      setAbout(null)
      showToast(t('msg_saved'), { type: 'success' })
    } catch (error) {
      fail(error)
    } finally {
      setBusy(false)
    }
  }
  const removePicture = () => void messenger.updateSpace(chat.id, { icon: '' }).then(() => showToast(t('msg_saved'), { type: 'success' })).catch(fail)
  const channels = messenger.channelDirectory(chat.id).filter(e => !e.archived)
  const defaults = chat.x?.defaults ?? []
  const setDefault = (id: string, on: boolean) => void messenger.updateSpace(chat.id, { defaults: toggleDefault(defaults, id, on) }).catch(fail)
  const defaultsFull = defaults.length >= MAX_DEFAULT_CHANNELS
  const active = chat.state === 'active'
  return (
    <Frame title={t('msg_workspace_settings')} footer={admin && dirty ? <Button label={t('msg_save')} haptic="tap" onPress={() => void save()} loading={busy} disabled={!name.trim()} fullWidth /> : undefined}>
      <View style={{ alignItems: 'center', gap: spacing.sm }}>
        <SpaceTile kind="workspace" id={chat.id} name={chat.name} icon={chat.x?.icon} size={72} />
        {admin && !!chat.x?.icon && <Button label={t('msg_remove_picture')} variant="plain" size="medium" onPress={removePicture} />}
      </View>
      {admin ? (
        <>
          <Field label={t('msg_workspace_name')} value={name} onChangeText={setName} maxLength={60} />
          <Field label={t('msg_workspace_about')} value={about} onChangeText={setAbout} maxLength={500} multiline />
        </>
      ) : (
        <GroupedSection><ListRow label={chat.name ?? ''} subtitle={chat.x?.about || undefined} subtitleLines={6} icon="business-outline" showChevron={false} isLast /></GroupedSection>
      )}
      {(chat.knocks ?? []).map(k => (
        <KnockRow key={k.person} ws={chat.id} workspace={chat.name ?? ''} person={k.person} name={nameOf(k.person)} avatar={avatarOf(k.person)} chosen={selfChosen(k.person)} onAnswer={(w, p, allow) => messenger.answerKnock(w, p, allow)} />
      ))}
      <GroupedSection>
        <ListRow label={t('msg_members')} value={String(chat.persons.length)} icon="people-outline" onPress={() => router.push({ pathname: '/messages/members', params: { chat: chat.id } })} isLast={!active} />
        {active && <ListRow label={t('msg_invite_people')} icon="person-add-outline" onPress={() => router.push({ pathname: '/messages/invite', params: { chat: chat.id } })} />}
        {active && <ListRow label={t('msg_invite_link')} icon="link-outline" onPress={() => router.push({ pathname: '/messages/invite', params: { chat: chat.id, tab: 'link' } })} isLast />}
      </GroupedSection>
      {admin && active && channels.length > 0 && (
        <GroupedSection header={t('msg_default_channels')} footer={defaultsFull ? `${t('msg_default_channels_hint')} ${t('msg_default_channels_max', { count: MAX_DEFAULT_CHANNELS })}` : t('msg_default_channels_hint')}>
          {channels.map((e, i) => (
            <SwitchRow key={e.id} label={`#${e.name}`} icon="chatbubble-outline" value={defaults.includes(e.id)} onChange={on => setDefault(e.id, on)} disabled={defaultsFull && !defaults.includes(e.id)} isLast={i === channels.length - 1} />
          ))}
        </GroupedSection>
      )}
      <GroupedSection>
        <ListRow label={t(messenger.canDeleteWorkspace(chat.id) ? 'msg_delete_workspace' : 'msg_leave_workspace')} icon={messenger.canDeleteWorkspace(chat.id) ? 'trash-outline' : 'log-out-outline'} destructive showChevron={false} onPress={() => confirmLeaveWorkspace(messenger, chat, t, backToMessages)} isLast />
      </GroupedSection>
    </Frame>
  )
}

// ── Invite link ─────────────────────────────────────────────────────────────

/** Make and list invite links for a workspace (the Link segment of the Invite screen). */
function InviteLinkPanel({ chat }: { chat: ChatSummary }) {
  const { t, i18n } = useTranslation()
  const { colors } = useTheme()
  const { messenger, snapshot } = useMessages()
  const { nameOf } = usePeople()
  const me = snapshot.me?.w ?? ''
  const [approve, setApprove] = useState(false)
  const [days, setDays] = useState<number>(LINK_DAYS[0])
  const [busy, setBusy] = useState(false)
  const [made, setMade] = useState<string | null>(null)
  if (!messenger) return null
  const admin = isAdmin(chat, me)
  const nowIso = new Date().toISOString()
  const links = (chat.links ?? []).filter(l => !l.revoked)

  const make = async () => {
    setBusy(true)
    try {
      const link = await messenger.createInviteLink(chat.id, { approve, days: days || undefined })
      setMade(inviteLinkUrl(link))
    } catch (error) {
      fail(error)
    } finally {
      setBusy(false)
    }
  }
  const dayLabel = (d: number) => (d === 7 ? t('msg_link_7d') : d === 30 ? t('msg_link_30d') : t('msg_link_forever'))

  return (
    <>
      {made ? (
        <View style={[styles.qrCard, { backgroundColor: colors.surfaceRaised }]}>
          <View style={styles.qr} accessible accessibilityRole="image" accessibilityLabel={t('msg_link_qr')}>
            <QRCode value={made} size={208} backgroundColor="#FFFFFF" color="#000000" />
          </View>
          <Text style={[typography.footnote, { color: colors.textSecondary, textAlign: 'center' }]} numberOfLines={2} selectable maxFontSizeMultiplier={1.4}>{made}</Text>
          <View style={styles.actions}>
            <Button label={t('msg_link_copy')} variant="secondary" icon="copy-outline" haptic="tap" onPress={() => void Clipboard.setStringAsync(made).then(() => showToast(t('msg_copied'), { type: 'success' })).catch(() => {})} style={{ flex: 1 }} />
            <Button label={t('msg_link_share')} icon="share-outline" haptic="tap" onPress={() => void Share.share({ message: made }).catch(() => {})} style={{ flex: 1 }} />
          </View>
          <Button label={t('msg_link_another')} variant="plain" size="medium" onPress={() => setMade(null)} />
        </View>
      ) : (
        <>
          <GroupedSection footer={t('msg_link_approval_hint')}>
            <SwitchRow label={t('msg_link_approval')} icon="hand-left-outline" value={approve} onChange={setApprove} isLast />
          </GroupedSection>
          <GroupedSection header={t('msg_link_works_for')}>
            {LINK_DAYS.map((d, i) => (
              <ListRow key={d} label={dayLabel(d)} icon={days === d ? 'checkmark-circle' : 'ellipse-outline'} showChevron={false} onPress={() => setDays(d)} accessibilityRole="radio" accessibilityState={{ checked: days === d }} isLast={i === LINK_DAYS.length - 1} />
            ))}
          </GroupedSection>
          <Button label={t('msg_link_make')} icon="link-outline" haptic="tap" onPress={() => void make()} loading={busy} fullWidth />
        </>
      )}
      <GroupedSection header={t('msg_links_list')}>
        {links.length === 0 ? (
          <EmptyState compact art={<ChatArt mode="list" scale={0.7} />} title={t('msg_no_links')} />
        ) : (
          links.map((l, i) => {
            const status = linkStatus(l, nowIso)
            const mine = l.by === me
            return (
              <ListRow
                key={l.h}
                label={mine ? t('msg_link_by_you') : t('msg_link_by', { name: nameOf(l.by) })}
                subtitle={[status === 'expired' ? t('msg_link_expired') : l.until ? t('msg_link_until', { date: new Date(l.until).toLocaleDateString(i18n.language, { day: 'numeric', month: 'short' }) }) : t('msg_link_forever'), l.approve ? t('msg_link_needs_approval') : ''].filter(Boolean).join(' · ')}
                subtitleLines={2}
                icon="link-outline"
                showChevron={false}
                isLast={i === links.length - 1}
                trailing={mine || admin ? <Button label={t('msg_link_stop')} variant="plain" size="small" onPress={() => void messenger.revokeInviteLink(chat.id, l.h).then(() => showToast(t('msg_link_stopped'))).catch(fail)} accessibilityLabel={`${t('msg_link_stop')}: ${mine ? t('msg_link_by_you') : t('msg_link_by', { name: nameOf(l.by) })}`} /> : undefined}
              />
            )
          })
        )}
      </GroupedSection>
    </>
  )
}

/** Who is in the workspace or channel, and who is invited but not joined yet. */
function MembersStatus({ chat }: { chat: ChatSummary }) {
  const { t } = useTranslation()
  const { messenger, snapshot } = useMessages()
  const { nameOf, avatarOf, selfChosen } = usePeople()
  const me = snapshot.me?.w ?? ''
  const [rows, setRows] = useState<Array<{ person: string; joined: boolean }>>([])
  useEffect(() => {
    if (!messenger) return
    let alive = true
    void messenger.memberDetails(chat.id).then(d => alive && setRows(d.map(m => ({ person: m.person, joined: m.joined })))).catch(() => {})
    return () => {
      alive = false
    }
  }, [messenger, chat.id, snapshot.rev])
  if (!messenger || rows.length === 0) return null
  return (
    <GroupedSection header={t('msg_members_count', { count: rows.length })}>
      {rows.map((m, i) => {
        const agent = isAgent(x => messenger.devicesOf(x), m.person, me)
        const name = m.person === me ? t('msg_you') : nameOf(m.person)
        return (
          <ListRow
            key={m.person}
            label={name}
            leading={<Avatar person={m.person} me={me} avatarUrl={avatarOf(m.person)} size={32} agent={agent} />}
            subtitle={selfChosen(m.person) ? t('msg_name_they_chose') : undefined}
            value={m.joined ? t('msg_joined') : t('msg_invited')}
            showChevron={false}
            isLast={i === rows.length - 1}
            trailing={agent ? <AgentTag /> : undefined}
          />
        )
      })}
    </GroupedSection>
  )
}

/** Invite to a workspace (People and Link) or to a channel (People). */
export function InviteScreen() {
  const { chat: chatParam, ws, tab: tabParam } = useLocalSearchParams<{ chat?: string; ws?: string; tab?: string }>()
  const { t } = useTranslation()
  const { colors } = useTheme()
  const { messenger, snapshot } = useMessages()
  const chat = snapshot.chats.find(c => c.id === (chatParam ?? ws))
  const [tab, setTab] = useState<'people' | 'link'>(tabParam === 'link' || (!!ws && !chatParam) ? 'link' : 'people')
  const [persons, setPersons] = useState<string[]>([])
  const [busy, setBusy] = useState(false)
  if (!chat || !messenger) return <Frame title={t('msg_invite_people')}>{null}</Frame>
  const workspace = chat.kind === 'workspace'
  const invite = async () => {
    setBusy(true)
    try {
      await messenger.addPeople(chat.id, persons)
      showToast(t('msg_invites_sent'), { type: 'success' })
      router.back()
    } catch (error) {
      fail(error)
    } finally {
      setBusy(false)
    }
  }
  const showPeople = !workspace || tab === 'people'
  return (
    <Frame
      title={workspace ? t('msg_invite_to', { name: chat.name ?? '' }) : t('msg_invite_people')}
      footer={showPeople ? <Button label={t('msg_invite_people')} haptic="tap" onPress={() => void invite()} disabled={!persons.length} loading={busy} fullWidth /> : undefined}
    >
      {workspace && !!chat.x?.about && <Text style={[typography.subhead, { color: colors.textSecondary, marginHorizontal: spacing.xs }]} maxFontSizeMultiplier={1.6}>{chat.x.about}</Text>}
      {workspace && (
        <SegmentedControl
          options={[{ key: 'people', label: t('msg_invite_tab_people') }, { key: 'link', label: t('msg_invite_tab_link') }]}
          value={tab}
          onChange={setTab}
          accessibilityLabel={t('msg_invite_to', { name: chat.name ?? '' })}
        />
      )}
      {showPeople ? (
        <>
          <PeoplePicker exclude={chat.persons} onChange={setPersons} autoFocus={false} />
          <MembersStatus chat={chat} />
        </>
      ) : (
        <InviteLinkPanel chat={chat} />
      )}
    </Frame>
  )
}

// ── Join ────────────────────────────────────────────────────────────────────

export function JoinScreen() {
  const { link: linkParam } = useLocalSearchParams<{ link?: string }>()
  const { isWeb2Mode } = useBrowserMode()
  const { t } = useTranslation()
  const { colors } = useTheme()
  const { messenger, snapshot } = useMessages()
  const { nameOf } = usePeople()
  const [, select] = useSelectedChip(snapshot.me?.w)
  const [text, setText] = useState(linkParam ?? '')
  const linkRef = useAutoFocus(!linkParam)
  const [asked, setAsked] = useState(false)
  const [busy, setBusy] = useState(false)
  const [sent, setSent] = useState<InviteLinkFields | null>(null)
  const parsed = parseInviteLink(text)
  // A channel link (Copy link in a channel) opens the channel, for people already in its workspace.
  const channelLink = parsed ? undefined : parseChannelLink(text)
  const channelOk = !!channelLink && messenger?.chat(channelLink.ws)?.state === 'active'
  const invalid = text.trim() !== '' && !parsed && !channelOk

  const join = async () => {
    if (!messenger) return
    setAsked(true)
    if (channelLink && channelOk) {
      setBusy(true)
      try {
        const meta = messenger.chat(channelLink.chat)
        if (!meta || meta.state === 'left' || meta.state === 'declined') await messenger.joinChannel(channelLink.chat)
        select(channelLink.ws)
        router.dismissTo('/wallet/messages')
        router.push({ pathname: '/messages/[chat]', params: { chat: channelLink.chat } })
      } catch (error) {
        fail(error)
      } finally {
        setBusy(false)
      }
      return
    }
    if (!parsed) return
    setBusy(true)
    try {
      await messenger.joinWithLink(parsed)
      select(parsed.ws)
      requestNamePrompt()
      // already in: just show it; otherwise wait to be let in
      if (messenger.chat(parsed.ws)?.state === 'active') done()
      else setSent(parsed)
    } catch (error) {
      fail(error)
    } finally {
      setBusy(false)
    }
  }
  const done = () => router.dismissTo('/wallet/messages')

  // While waiting, Messages checks often (the knock expects a reply; this screen counts as on screen), so the
  // snapshot moves this screen on to "You're in" as soon as the workspace is active.
  useMessagesOnScreen()
  const inWorkspace = sent ? snapshot.chats.find(c => c.id === sent.ws && c.state === 'active') : undefined
  const general = inWorkspace ? channelsIn(snapshot.chats, inWorkspace.id).find(c => c.x?.name === 'general') : undefined
  if (sent && inWorkspace) {
    const open = () => {
      done()
      if (general) router.push({ pathname: '/messages/[chat]', params: { chat: general.id } })
    }
    return (
      <Frame title={t('msg_join_with_link')} scroll={false} footer={<Button label={general ? t('msg_open_general') : t('msg_done')} haptic="tap" onPress={open} fullWidth />}>
        <EmptyState art={<ChatArt mode="empty" />} title={t('msg_joined_title', { workspace: inWorkspace.name ?? sent.name ?? t('msg_workspace_unknown') })} body={general ? t('msg_joined_body') : t('msg_joined_body_plain')} />
      </Frame>
    )
  }
  if (sent) {
    return (
      <Frame title={t('msg_join_with_link')} scroll={false} footer={<Button label={t('msg_done')} haptic="tap" onPress={done} fullWidth />}>
        <EmptyState art={<WaitingArt />} title={t('msg_waiting_join_title', { workspace: sent.name ?? t('msg_workspace_unknown') })} body={t(sent.approve ? 'msg_waiting_join_body_approval' : 'msg_waiting_join_body', { name: nameOf(sent.by) })} />
      </Frame>
    )
  }
  return (
    <Frame title={t('msg_join_with_link')} footer={<Button label={t('msg_join')} haptic="tap" onPress={() => void join()} disabled={!text.trim() || !messenger} loading={busy} fullWidth />}>
      <Field label={t('msg_join_paste')} inputRef={linkRef} autoFocus={!linkParam} value={text} onChangeText={v => { setText(v); setAsked(false) }} autoCapitalize="none" autoCorrect={false} keyboardType="url" placeholder="bsv-browser://join?" multiline={false} />
      <Button label={t('msg_paste')} variant="secondary" size="medium" icon="clipboard-outline" onPress={() => void Clipboard.getStringAsync().then(v => { setText(v.trim()); setAsked(false) }).catch(() => {})} style={{ alignSelf: 'flex-start' }} />
      {(invalid && asked) && <Text style={[typography.subhead, { color: colors.error, marginHorizontal: spacing.xs }]} accessibilityRole="alert" maxFontSizeMultiplier={1.6}>{t('msg_join_invalid')}</Text>}
      {parsed ? (
        <View style={[styles.preview, { backgroundColor: colors.surfaceRaised }]}>
          <SpaceTile kind="workspace" id={parsed.ws} name={parsed.name} size={48} />
          <View style={{ flex: 1 }}>
            <Text style={[typography.headline, { color: colors.textPrimary }]} numberOfLines={2} maxFontSizeMultiplier={1.6}>{parsed.name ?? t('msg_workspace_unknown')}</Text>
            <Text style={[typography.footnote, { color: colors.textSecondary }]} maxFontSizeMultiplier={1.6}>{t('msg_join_invited_by', { name: nameOf(parsed.by) })}</Text>
            {parsed.approve && <Text style={[typography.footnote, { color: colors.textSecondary, fontWeight: '600' }]} maxFontSizeMultiplier={1.6}>{t('msg_join_needs_approval')}</Text>}
          </View>
        </View>
      ) : !text.trim() ? (
        <EmptyState compact art={<ContactsArt scale={0.7} />} title={t('msg_join_empty_title')} body={t('msg_join_empty_body')} />
      ) : null}
      {/* Join stays off until Messages runs: say why, and how to fix it. */}
      {isWeb2Mode ? (
        <EmptyState compact art={<ChatArt mode="list" scale={0.7} />} title={t('msg_no_wallet_title')} body={t('msg_no_wallet_body')}>
          <Button label={t('home_wallet_title')} size="medium" haptic="tap" onPress={() => router.push('/wallet')} />
        </EmptyState>
      ) : !messenger ? (
        <Text style={[typography.footnote, { color: colors.textSecondary, marginHorizontal: spacing.xs }]} accessibilityLiveRegion="polite">{t('msg_loading')}</Text>
      ) : null}
    </Frame>
  )
}

const styles = StyleSheet.create({
  qrCard: { borderRadius: radii.xl, padding: spacing.lg, gap: spacing.md, alignItems: 'stretch' },
  qr: { alignSelf: 'center', padding: spacing.md, borderRadius: radii.lg, backgroundColor: '#FFFFFF' },
  actions: { flexDirection: 'row', gap: spacing.sm },
  preview: { flexDirection: 'row', alignItems: 'center', gap: spacing.md, padding: spacing.md, borderRadius: radii.lg }
})
