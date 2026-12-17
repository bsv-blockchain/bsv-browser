/**
 * The Messages tab. A row of chips under the title picks what the list shows: Direct messages
 * (requests, then every DM, and a floating "+" for a new chat), Threads (the followed threads), or
 * one workspace (its name with a "…" menu, people asking to join through your invite link, its
 * channels, Browse channels and Create a channel). A "+" chip starts a workspace or joins one with
 * a link. The pick is remembered per profile, and opening a chat selects its chip. Touch and hold
 * a row for Mute, Mark as read and Leave. "…" has your devices, how long to keep messages, mark all
 * as read and Link a device. A port of desktop's Messages list.
 */
import { plain } from './core/format'
import React, { useCallback, useEffect, useMemo, useState } from 'react'
import { AccessibilityInfo, ActivityIndicator, FlatList, Pressable, RefreshControl, StyleSheet, Text, TextInput, View } from 'react-native'
import { router } from 'expo-router'
import { Ionicons } from '@expo/vector-icons'
import { useTranslation } from 'react-i18next'
import { useSafeAreaInsets } from 'react-native-safe-area-context'
import { useTheme } from '@bsv/expo-wallet-toolbox/core/theme/ThemeContext'
import { radii, spacing, typography } from '@bsv/expo-wallet-toolbox/core/theme/tokens'
import ScreenGradient from '@bsv/expo-wallet-toolbox/ui/components/ui/ScreenGradient'
import { HeaderIconButton } from '@bsv/expo-wallet-toolbox/ui/components/ui/ScreenHeader'
import { showToast } from '@bsv/expo-wallet-toolbox/ui/components/ui/Toast'
import { Button } from '@bsv/expo-wallet-toolbox/ui/components/ui/Button'
import { ChatArt } from '@/components/art/ChatArt'
import { useBrowserMode } from '@/context/BrowserModeContext'
import { EmptyState } from '@/components/art/EmptyState'
import { NoMatchArt } from '@/components/art/NoMatchArt'
import { WaitingArt } from '@/components/art/WaitingArt'
import { WalletTabHeader } from '@/components/wallet/WalletTabHeader'
import { AgentTag, ChatAvatar } from './Avatars'
import { KnockRow } from './KnockRow'
import { keepOptions, setKeep } from './keepMessages'
import { confirmDestructive, MessagesMenuHost, showMessagesMenu, type MenuItem } from './menus'
import { SwitcherSheet, SwitcherTitle } from './SpaceSwitcher'
import { useAmountText } from './useAmountText'
import { commandPreview } from './commandModel'
import { useNamePrompt, useSelectedChip } from './messagesPrefs'
import { NamePromptSheet } from './YourName'
import { ThreadsList } from './ThreadsScreen'
import { useMessages, useMessagesOnScreen } from './messagesStore'
import { chatTitle, usePeople, waitsForDevice } from './names'
import { buildChips, channelsIn, dmsOf, isAgent, requestKind, resolveChip, splitAgentChats, workspacesOf, DMS_CHIP, THREADS_CHIP } from './spaceModel'
import { confirmLeaveChannel, confirmLeaveWorkspace } from './spaceActions'
import type { ChatSummary } from './core/messenger'
import { friendlyError } from './errors'

type Row =
  | { kind: 'heading'; key: string; title: string }
  | { kind: 'hint'; key: string }
  | { kind: 'knock'; key: string; ws: string; wsName: string; person: string }
  | { kind: 'chat'; key: string; chat: ChatSummary; section: 'request' | 'channel' | 'dm'; title: string; quiet: boolean; preview: string; when: string; agent: boolean }
  | { kind: 'link'; key: string; icon: React.ComponentProps<typeof Ionicons>['name']; label: string; onPress: () => void }
  | { kind: 'empty'; key: string; mode: 'waiting' | 'no-dms' | 'no-match'; chat?: ChatSummary }

const when = (iso: string, locale: string) => {
  const d = new Date(iso)
  return d.toDateString() === new Date().toDateString()
    ? d.toLocaleTimeString(locale, { hour: 'numeric', minute: '2-digit' })
    : d.toLocaleDateString(locale, { day: 'numeric', month: 'short' })
}

// ── Rows ────────────────────────────────────────────────────────────────────

interface ChatRowProps {
  chat: ChatSummary
  section: 'request' | 'channel' | 'dm'
  title: string
  /** the title is one person's generated name: drawn in the secondary colour */
  quiet: boolean
  preview: string
  when: string
  agent: boolean
  me?: string
  avatarOf: (key: string) => string | undefined
  onOpen: (c: ChatSummary) => void
  onMenu: (c: ChatSummary) => void
}

const sameChatRow = (a: ChatRowProps, b: ChatRowProps) =>
  a.chat.id === b.chat.id && a.section === b.section && a.title === b.title && a.quiet === b.quiet && a.preview === b.preview && a.when === b.when && a.agent === b.agent && a.chat.unread === b.chat.unread && a.chat.muted === b.chat.muted &&
  a.chat.persons.join() === b.chat.persons.join() && a.chat.kind === b.chat.kind && a.chat.x?.private === b.chat.x?.private && a.me === b.me && a.avatarOf === b.avatarOf && a.onOpen === b.onOpen && a.onMenu === b.onMenu

const ChatRow = React.memo(function ChatRow({ chat: c, section, title, quiet, preview, when: time, agent, me, avatarOf, onOpen, onMenu }: ChatRowProps) {
  const { t } = useTranslation()
  const { colors } = useTheme()
  const channel = section === 'channel'
  const spokenTitle = agent ? t('msg_agent_label', { name: title }) : title
  const label = `${spokenTitle}. ${preview}${c.unread ? `. ${t('msg_unread_count', { count: c.unread })}` : ''}${c.muted ? `. ${t('msg_muted')}` : ''}`
  return (
    <Pressable
      onPress={() => onOpen(c)}
      onLongPress={() => onMenu(c)}
      delayLongPress={350}
      accessibilityHint={t('msg_row_hint')}
      accessibilityActions={[{ name: 'actions', label: t('msg_more') }]}
      onAccessibilityAction={() => onMenu(c)}
      style={({ pressed }) => [styles.row, channel && styles.channelRow, { backgroundColor: pressed ? colors.fillTertiary : 'transparent' }]}
      accessibilityRole="button"
      accessibilityLabel={channel ? `${spokenTitle}${c.unread ? `. ${t('msg_unread_count', { count: c.unread })}` : ''}${c.muted ? `. ${t('msg_muted')}` : ''}` : label}
    >
      <ChatAvatar chat={c} me={me} avatarOf={avatarOf} size={channel ? 36 : 44} agent={agent} />
      <View style={styles.rowText}>
        <View style={styles.rowTop}>
          <Text style={[channel ? typography.body : typography.headline, { color: quiet ? colors.textSecondary : colors.textPrimary, flex: 1, fontWeight: c.unread ? '700' : channel ? '400' : '600' }]} numberOfLines={1} maxFontSizeMultiplier={1.6}>{title}</Text>
          {agent && <AgentTag />}
          {c.muted && <Ionicons name="notifications-off-outline" size={14} color={colors.textQuaternary} />}
          {!channel && <Text style={[typography.footnote, { color: colors.textSecondary }]} maxFontSizeMultiplier={1.6}>{time}</Text>}
          {channel && c.unread > 0 && <Badge count={c.unread} muted={!!c.muted} />}
        </View>
        {!channel && (
          <View style={styles.rowTop}>
            <Text style={[typography.subhead, { color: c.unread ? colors.textPrimary : colors.textSecondary, flex: 1 }]} numberOfLines={1} maxFontSizeMultiplier={1.6}>{preview}</Text>
            {c.unread > 0 && <Badge count={c.unread} muted={!!c.muted} />}
          </View>
        )}
      </View>
    </Pressable>
  )
}, sameChatRow)

function Badge({ count, muted }: { count: number; muted: boolean }) {
  const { colors } = useTheme()
  return (
    <View style={[styles.badge, { backgroundColor: muted ? colors.textQuaternary : colors.textPrimary }]}>
      <Text style={[styles.badgeText, { color: colors.background }]}>{count > 99 ? '99+' : count}</Text>
    </View>
  )
}

function SimpleRow({ icon, label, onPress, badge, hint }: { icon: React.ComponentProps<typeof Ionicons>['name']; label: string; onPress: () => void; badge?: number; hint?: string }) {
  const { colors } = useTheme()
  const { t } = useTranslation()
  return (
    <Pressable onPress={onPress} accessibilityRole="button" accessibilityLabel={`${label}${badge ? `. ${t('msg_unread_count', { count: badge })}` : ''}`} accessibilityHint={hint} style={({ pressed }) => [styles.row, styles.channelRow, { backgroundColor: pressed ? colors.fillTertiary : 'transparent' }]}>
      <View style={[styles.tile, { backgroundColor: colors.fillSecondary }]}><Ionicons name={icon} size={18} color={colors.textPrimary} /></View>
      <Text style={[typography.body, { color: colors.textPrimary, flex: 1, fontWeight: badge ? '700' : '400' }]} numberOfLines={1} maxFontSizeMultiplier={1.6}>{label}</Text>
      {!!badge && <Badge count={badge} muted={false} />}
    </Pressable>
  )
}

// ── Screen ──────────────────────────────────────────────────────────────────

export function MessagesScreen() {
  const { t, i18n } = useTranslation()
  const { colors } = useTheme()
  const insets = useSafeAreaInsets()
  const { messenger, snapshot } = useMessages()
  useMessagesOnScreen()
  const { isWeb2Mode } = useBrowserMode()
  const { nameOf, kindOf, avatarOf, selfChosen } = usePeople()
  const amountText = useAmountText()
  const [query, setQuery] = useState('')
  const [refreshing, setRefreshing] = useState(false)
  /** the sheet the title opens: every view, and starting or joining a workspace */
  const [switching, setSwitching] = useState(false)
  const me = snapshot.me?.w
  const [saved, select] = useSelectedChip(me)
  const namePrompt = useNamePrompt(me, !!messenger?.displayName)

  const incoming = snapshot.incoming
  const bringing = incoming ? (incoming.from ? t('msg_incoming_device', { device: incoming.from }) : t('msg_incoming_other')) : ''
  const percent = incoming && incoming.of > 0 ? Math.min(100, Math.round((incoming.got / incoming.of) * 100)) : 0
  // Said once when it starts (the bar itself is a polite live region too), not on every part that arrives.
  useEffect(() => {
    if (bringing) AccessibilityInfo.announceForAccessibility(bringing)
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [!!incoming])

  const workspaces = useMemo(() => workspacesOf(snapshot.chats), [snapshot.chats])
  const chips = useMemo(() => buildChips(snapshot.chats, snapshot.requests, snapshot.threadUnread), [snapshot.chats, snapshot.requests, snapshot.threadUnread])
  const active = resolveChip(chips, saved)
  const workspace = workspaces.find(w => w.id === active)
  const wsActive = workspace?.state === 'active'

  const fail = (error: unknown) => showToast(friendlyError(error), { type: 'error' })
  const answerKnock = useCallback((ws: string, person: string, allow: boolean) => messenger?.answerKnock(ws, person, allow), [messenger])

  const rows = useMemo<Row[]>(() => {
    const q = query.trim().toLowerCase()
    const titleOf = (c: ChatSummary) => chatTitle(c, nameOf, t('msg_just_you'))
    const previewOf = (c: ChatSummary): string => {
      const group = c.others.length > 1 || !!c.name
      if (c.state === 'request') {
        const kind = requestKind(c)
        return kind === 'workspace' ? t('msg_invite_workspace_preview') : kind === 'channel' ? t('msg_invite_channel_preview') : t('msg_request_preview')
      }
      if (!c.last && waitsForDevice(c, snapshot.me?.d)) return t('msg_waiting_device')
      if (c.state === 'waiting' || c.state === 'joining') return t('msg_waiting_preview')
      if (c.last) return `${c.last.own ? `${t('msg_you')}: ` : group ? `${nameOf(c.last.person)}: ` : ''}${commandPreview(c.last, sats => t('msg_cmd_asked_for', { amount: amountText(sats) })) ?? (c.last.kind === 'payment' ? t('msg_payment_preview') : c.last.markdown ? plain(c.last.markdown, nameOf) : c.last.body)}`
      return t('msg_no_messages_preview')
    }
    const match = (c: ChatSummary) => !q || titleOf(c).toLowerCase().includes(q) || (c.last?.body ?? '').toLowerCase().includes(q)
    const chatRow = (c: ChatSummary, section: 'request' | 'channel' | 'dm'): Row => ({ kind: 'chat', key: c.id, chat: c, section, title: titleOf(c), quiet: !c.name && c.others.length === 1 && kindOf(c.others[0]) === 'generated', preview: section === 'channel' ? '' : previewOf(c), when: section === 'channel' ? '' : when(c.lastAt, i18n.language), agent: section === 'dm' && c.others.length === 1 && !!messenger && isAgent(x => messenger.devicesOf(x), c.others[0], me) })

    const out: Row[] = []
    if (active === DMS_CHIP) {
      if (!workspaces.length && !q) out.push({ kind: 'hint', key: 'hint' })
      const requests = snapshot.requests.filter(match)
      if (requests.length) out.push({ kind: 'heading', key: 'h:requests', title: t('msg_requests', { count: requests.length }) }, ...requests.map(c => chatRow(c, 'request')))
      const all = dmsOf(snapshot.chats).filter(match)
      // agents get their own section under people, shown only when there is an agent chat
      const { people, agents } = splitAgentChats(all, p => !!messenger && isAgent(x => messenger.devicesOf(x), p, me))
      if (requests.length && people.length) out.push({ kind: 'heading', key: 'h:dms', title: t('msg_direct_messages') })
      out.push(...people.map(c => chatRow(c, 'dm')))
      if (agents.length) out.push({ kind: 'heading', key: 'h:agents', title: t('msg_agents') }, ...agents.map(c => chatRow(c, 'dm')))
      const dms = all
      if (!dms.length && !requests.length) out.push({ kind: 'empty', key: 'e:dms', mode: q ? 'no-match' : 'no-dms' })
    } else if (workspace) {
      for (const k of workspace.knocks ?? []) out.push({ kind: 'knock', key: `k:${workspace.id}:${k.person}`, ws: workspace.id, wsName: workspace.name ?? '', person: k.person })
      if (!wsActive) out.push({ kind: 'empty', key: 'e:wait', mode: 'waiting', chat: workspace })
      else {
        out.push({ kind: 'heading', key: 'h:channels', title: t('msg_channels') })
        const channels = channelsIn(snapshot.chats, workspace.id).filter(match)
        out.push(...channels.map(c => chatRow(c, 'channel')))
        if (!q) {
          out.push({ kind: 'link', key: 'l:browse', icon: 'search-outline', label: t('msg_browse_channels'), onPress: () => router.push({ pathname: '/messages/browse', params: { ws: workspace.id } }) })
          out.push({ kind: 'link', key: 'l:create', icon: 'add', label: t('msg_create_channel'), onPress: () => router.push({ pathname: '/messages/create-channel', params: { ws: workspace.id } }) })
        } else if (!channels.length) out.push({ kind: 'empty', key: 'e:nomatch-c', mode: 'no-match' })
      }
    }
    return out
  }, [snapshot, query, nameOf, kindOf, t, i18n.language, workspaces, workspace, wsActive, active, messenger, amountText])
  // an empty list's message goes in the list's footer, so it can fill the space and centre in it
  const emptyRow = rows.find((r): r is Extract<Row, { kind: 'empty' }> => r.kind === 'empty')
  const listRows = useMemo(() => rows.filter(r => r.kind !== 'empty'), [rows])

  const rowMenu = useCallback((c: ChatSummary) => {
    if (!messenger) return
    const open = c.state !== 'left' && c.state !== 'declined'
    const items: MenuItem[] = []
    if (c.unread > 0) items.push({ key: 'read', label: t('msg_mark_read'), icon: 'checkmark-done-outline', onPress: () => void messenger.markRead(c.id).catch(fail) })
    if (open && c.state !== 'request') items.push({ key: 'mute', label: c.muted ? t('msg_unmute') : t('msg_mute'), icon: c.muted ? 'notifications-outline' : 'notifications-off-outline', onPress: () => void messenger.setMuted(c.id, !c.muted).catch(fail) })
    if (c.state === 'request') items.push({ key: 'decline', label: t('msg_decline'), icon: 'close-circle-outline', destructive: true, onPress: () => void messenger.decline(c.id).catch(fail) })
    else if (open && c.kind === 'channel') items.push({ key: 'leave', label: t('msg_leave_channel'), icon: 'log-out-outline', destructive: true, onPress: () => confirmLeaveChannel(messenger, c, t) })
    else if (open) items.push({ key: 'leave', label: t('msg_leave'), icon: 'log-out-outline', destructive: true, onPress: () => confirmDestructive({ title: t('msg_leave_title'), message: t('msg_leave_confirm'), action: t('msg_leave'), onConfirm: () => void messenger.leave(c.id).catch(fail) }) })
    if (items.length) showMessagesMenu({ title: chatTitle(c, nameOf, t('msg_just_you')), items })
  }, [messenger, nameOf, t])
  const openChat = useCallback((c: ChatSummary) => router.push({ pathname: '/messages/[chat]', params: { chat: c.id } }), [])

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
      { key: 'name', label: t('msg_your_name'), icon: 'person-circle-outline', onPress: () => router.push('/messages/your-name') },
      { key: 'devices', label: t('msg_your_devices'), icon: 'phone-portrait-outline', onPress: () => router.push('/messages/devices') },
      { key: 'keep', label: t('msg_keep_title'), icon: 'time-outline', onPress: keepMenu },
      { key: 'link', label: t('msg_link_device'), icon: 'link-outline', onPress: () => router.push('/your-devices' as never) }
    ]
    if (messenger && snapshot.unread > 0) items.splice(2, 0, {
      key: 'all',
      label: t('msg_mark_all_read'),
      icon: 'checkmark-done-outline',
      onPress: () => void Promise.all([
        ...[...snapshot.chats, ...snapshot.requests].filter(c => c.unread > 0).map(c => messenger.markRead(c.id)),
        ...snapshot.threads.filter(th => th.unread > 0).map(th => messenger.markThreadRead(th.chat, th.parent))
      ]).then(() => showToast(t('msg_all_read'))).catch(fail)
    })
    // In a workspace, its own actions come first (Leave goes last, with the other red ones).
    if (workspace) {
      showMessagesMenu({ title: workspace.name ?? '', items: [...workspaceItems(workspace), ...items] })
      return
    }
    showMessagesMenu({ title: t('msg_title'), items })
  }
  const addMenu = () =>
    showMessagesMenu({
      items: [
        { key: 'start', label: t('msg_start_workspace'), icon: 'add-circle-outline', onPress: () => router.push('/messages/new-workspace') },
        { key: 'join', label: t('msg_join_with_link'), icon: 'link-outline', onPress: () => router.push('/messages/join') }
      ]
    })
  const workspaceItems = (w: ChatSummary): MenuItem[] => {
    if (!messenger) return []
    const items: MenuItem[] = []
    if (w.state === 'active') items.push(
      { key: 'people', label: t('msg_invite_people'), icon: 'person-add-outline', onPress: () => router.push({ pathname: '/messages/invite', params: { chat: w.id } }) },
      { key: 'link', label: t('msg_invite_link'), icon: 'link-outline', onPress: () => router.push({ pathname: '/messages/invite-link', params: { ws: w.id } }) },
      { key: 'settings', label: t('msg_workspace_settings'), icon: 'settings-outline', onPress: () => router.push({ pathname: '/messages/workspace', params: { ws: w.id } }) }
    )
    const deletable = messenger.canDeleteWorkspace(w.id)
    items.push({ key: 'leave', label: t(deletable ? 'msg_delete_workspace' : 'msg_leave_workspace'), icon: deletable ? 'trash-outline' : 'log-out-outline', destructive: true, onPress: () => confirmLeaveWorkspace(messenger, w, t) })
    return items
  }

  const empty = (row: Extract<Row, { kind: 'empty' }>) => {
    switch (row.mode) {
      case 'waiting': {
        const by = row.chat?.knockedTo ?? row.chat?.createdBy ?? ''
        return (
          <EmptyState art={<WaitingArt />} title={t('msg_waiting_join_title', { workspace: row.chat?.name ?? '' })} body={t(row.chat?.knockApproval ? 'msg_waiting_join_body_approval' : 'msg_waiting_join_body', { name: by ? nameOf(by) : '' })} action={workspace ? { label: t('msg_leave_workspace'), onPress: () => confirmLeaveWorkspace(messenger!, workspace, t) } : undefined} />
        )
      }
      case 'no-match':
        return <EmptyState art={<NoMatchArt />} title={t('msg_no_match')} />
      default:
        // New chat is the button at the bottom, as Contacts has New contact
        return <EmptyState art={<ChatArt mode="list" />} title={t('msg_empty_title')} body={t('msg_empty_body')} />
    }
  }

  const renderRow = useCallback(({ item }: { item: Row }) => {
    switch (item.kind) {
      case 'heading':
        return <Text style={[styles.heading, { color: colors.textSecondary }]} accessibilityRole="header" maxFontSizeMultiplier={1.6}>{item.title}</Text>
      case 'hint':
        return (
          <Pressable onPress={addMenu} accessibilityRole="button" accessibilityLabel={`${t('msg_no_workspaces_title')}. ${t('msg_no_workspaces_body')}`} style={({ pressed }) => [styles.hint, { backgroundColor: pressed ? colors.fillSecondary : colors.fillTertiary }]}>
            <Ionicons name="business-outline" size={20} color={colors.textSecondary} />
            <View style={{ flex: 1 }}>
              <Text style={[typography.subhead, { color: colors.textPrimary, fontWeight: '600' }]} maxFontSizeMultiplier={1.6}>{t('msg_no_workspaces_title')}</Text>
              <Text style={[typography.footnote, { color: colors.textSecondary }]} numberOfLines={1} adjustsFontSizeToFit minimumFontScale={0.85} maxFontSizeMultiplier={1.6}>{t('msg_no_workspaces_body')}</Text>
            </View>
            <Ionicons name="add" size={20} color={colors.textSecondary} />
          </Pressable>
        )
      case 'knock':
        return <View style={styles.knockWrap}><KnockRow ws={item.ws} workspace={item.wsName} person={item.person} name={nameOf(item.person)} avatar={avatarOf(item.person)} chosen={selfChosen(item.person)} onAnswer={answerKnock} /></View>
      case 'link':
        return <SimpleRow icon={item.icon} label={item.label} onPress={item.onPress} />
      case 'empty':
        return empty(item)
      default:
        return <ChatRow chat={item.chat} section={item.section} title={item.title} quiet={item.quiet} preview={item.preview} when={item.when} agent={item.agent} me={me} avatarOf={avatarOf} onOpen={openChat} onMenu={rowMenu} />
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [colors, t, nameOf, answerKnock, me, avatarOf, openChat, rowMenu, workspace, messenger, snapshot.chats, selfChosen])

  // No wallet yet (browsing without one): Messages can't run, so say why instead of "No messages yet".
  if (isWeb2Mode) {
    return (
      <View style={{ flex: 1, paddingTop: insets.top }}>
        <ScreenGradient from={colors.canvasTop} to={colors.canvasBase} height={360} />
        <WalletTabHeader title={t('msg_title')} />
        <View style={styles.centred}>
          <EmptyState art={<ChatArt mode="list" />} title={t('msg_no_wallet_title')} body={t('msg_no_wallet_body')}>
            <Button label={t('home_wallet_title')} haptic="tap" onPress={() => router.push('/wallet')} />
          </EmptyState>
        </View>
      </View>
    )
  }
  // The wallet is there but Messages is still starting: a quiet loading state, not an empty list.
  if (!messenger && snapshot.status !== 'error') {
    return (
      <View style={{ flex: 1, paddingTop: insets.top }}>
        <ScreenGradient from={colors.canvasTop} to={colors.canvasBase} height={360} />
        <WalletTabHeader title={t('msg_title')} />
        <View style={styles.centred} accessible accessibilityRole="progressbar" accessibilityLabel={t('msg_loading')} accessibilityLiveRegion="polite">
          <ActivityIndicator color={colors.textSecondary} />
          <Text style={[typography.footnote, { color: colors.textSecondary, marginTop: spacing.sm }]}>{t('msg_loading')}</Text>
        </View>
      </View>
    )
  }

  return (
    <View style={{ flex: 1, paddingTop: insets.top }}>
      <ScreenGradient from={colors.canvasTop} to={colors.canvasBase} height={360} />
      <WalletTabHeader title={t('msg_title')} center={<SwitcherTitle chips={chips} active={active} onPress={() => setSwitching(true)} />} trailing={<HeaderIconButton icon="ellipsis-horizontal" onPress={moreMenu} accessibilityLabel={workspace ? `${t('msg_more')}: ${workspace.name ?? ''}` : t('msg_more')} />} />
      <SwitcherSheet visible={switching} chips={chips} active={active} onSelect={select} onStart={() => router.push('/messages/new-workspace')} onJoin={() => router.push('/messages/join')} onClose={() => setSwitching(false)} />
      {active !== THREADS_CHIP && (
      <View style={[styles.search, { backgroundColor: colors.fillSecondary }]}>
        <Ionicons name="search" size={16} color={colors.textSecondary} />
        <TextInput value={query} onChangeText={setQuery} placeholder={t('msg_search')} placeholderTextColor={colors.textTertiary} style={[typography.body, { flex: 1, color: colors.textPrimary, paddingVertical: spacing.sm }]} accessibilityLabel={t('msg_search')} />
      </View>
      )}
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
      {active === THREADS_CHIP ? <ThreadsList /> : (
      <FlatList
        data={listRows}
        keyExtractor={row => row.key}
        renderItem={renderRow}
        keyboardShouldPersistTaps="handled"
        contentContainerStyle={{ paddingHorizontal: spacing.sm, paddingBottom: spacing.lg, flexGrow: 1 }}
        // the empty state fills what the list leaves and sits in its middle, as in Contacts
        ListFooterComponent={emptyRow ? empty(emptyRow) : null}
        ListFooterComponentStyle={emptyRow ? styles.emptyFill : undefined}
        refreshControl={<RefreshControl refreshing={refreshing} onRefresh={() => { setRefreshing(true); void Promise.resolve(messenger?.refresh()).catch(() => {}).finally(() => setRefreshing(false)) }} />}
      />
      )}
      {/* The one way into a new DM: a full-width button at the bottom, as Contacts has New contact */}
      {active === DMS_CHIP && (
        <View style={styles.footer}>
          <Button label={t('msg_new_chat')} icon="create-outline" haptic="tap" fullWidth disabled={!messenger} onPress={() => router.push('/messages/new')} />
        </View>
      )}
      <MessagesMenuHost />
      <NamePromptSheet visible={namePrompt.visible} onClose={namePrompt.dismiss} />
    </View>
  )
}

const styles = StyleSheet.create({
  centred: { flex: 1, alignItems: 'center', justifyContent: 'center', paddingHorizontal: spacing.lg, paddingBottom: 96 },
  heading: { ...typography.footnote, fontWeight: '700', textTransform: 'uppercase', letterSpacing: 0.4, marginTop: spacing.lg, marginBottom: spacing.xs, marginHorizontal: spacing.md },
  row: { flexDirection: 'row', alignItems: 'center', gap: spacing.md, paddingHorizontal: spacing.md, paddingVertical: spacing.md, borderRadius: radii.lg },
  channelRow: { minHeight: 48, paddingVertical: spacing.sm },
  rowText: { flex: 1, minWidth: 0, gap: 2 },
  rowTop: { flexDirection: 'row', alignItems: 'center', gap: spacing.sm },
  tile: { width: 36, height: 36, borderRadius: 10, alignItems: 'center', justifyContent: 'center' },
  badge: { minWidth: 20, height: 20, paddingHorizontal: 6, borderRadius: 10, alignItems: 'center', justifyContent: 'center' },
  badgeText: { fontSize: 11, fontWeight: '700' },
  hint: { flexDirection: 'row', alignItems: 'center', gap: spacing.md, marginHorizontal: spacing.xs, marginTop: spacing.xs, padding: spacing.md, borderRadius: radii.lg },
  knockWrap: { marginHorizontal: spacing.xs, marginTop: spacing.sm },
  emptyActions: { gap: spacing.sm, marginTop: spacing.lg, alignSelf: 'stretch', alignItems: 'center' },
  incoming: { marginHorizontal: spacing.lg, marginBottom: spacing.sm, padding: spacing.md, borderRadius: radii.lg, gap: spacing.md },
  incomingTop: { flexDirection: 'row', alignItems: 'center', gap: spacing.md },
  incomingIcon: { width: 36, height: 36, borderRadius: 18, alignItems: 'center', justifyContent: 'center' },
  track: { height: 4, borderRadius: 2, overflow: 'hidden' },
  fill: { height: 4, borderRadius: 2 },
  // Rounded like the Activity tab's search field
  search: { flexDirection: 'row', alignItems: 'center', gap: spacing.sm, marginHorizontal: spacing.lg, marginBottom: spacing.sm, paddingHorizontal: spacing.md, minHeight: 40, borderRadius: radii.md },
  footer: { paddingHorizontal: spacing.lg, paddingTop: spacing.sm, paddingBottom: spacing.md },
  emptyFill: { flex: 1, justifyContent: 'center' }
})

export default MessagesScreen
