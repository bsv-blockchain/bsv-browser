/**
 * Messages' smaller screens, ports of desktop's sheets:
 * - New chat (/messages/new): pick contacts (several make a group, with an optional name), or
 *   paste an identifier.
 * - Chat details (/messages/details?chat=): the chat's face, the group's name, the people (one
 *   entry each, you marked, with their devices), request money, add people, mute, leave.
 *   `focus=name` or `focus=add` (from the chat's menu) opens straight on renaming or adding.
 * - Your devices (/messages/devices): this profile's devices, by kind, this one marked; unlink one;
 *   look for others; how long to keep messages.
 */
import React, { useEffect, useState } from 'react'
import { I18nManager, Pressable, ScrollView, StyleSheet, Switch, Text, TextInput, View } from 'react-native'
import { router, useLocalSearchParams } from 'expo-router'
import { Ionicons } from '@expo/vector-icons'
import { useTranslation } from 'react-i18next'
import { useSafeAreaInsets } from 'react-native-safe-area-context'
import { useTheme } from '@bsv/expo-wallet-toolbox/core/theme/ThemeContext'
import { radii, spacing, typography } from '@bsv/expo-wallet-toolbox/core/theme/tokens'
import ScreenGradient from '@bsv/expo-wallet-toolbox/ui/components/ui/ScreenGradient'
import { Button } from '@bsv/expo-wallet-toolbox/ui/components/ui/Button'
import { showToast } from '@bsv/expo-wallet-toolbox/ui/components/ui/Toast'
import { useContactNames } from '@bsv/expo-wallet-toolbox/ui/hooks/useContactNames'
import { WalletScreenHeader } from '@/components/wallet/WalletScreenHeader'
import { AgentTag, Avatar, ChatAvatar, nameColour } from './Avatars'
import { keepOptions, setKeep } from './keepMessages'
import { useMessages } from './messagesStore'
import { chatTitle, usePeople } from './names'
import { usePersonSheet } from './PersonSheet'
import { ChannelDetailsScreen } from './ChannelScreens'
import { convertTargets, isAgent } from './spaceModel'
import { PeoplePicker } from './PeoplePicker'
import { Frame } from './SpaceFrame'
import { confirmDestructive } from './menus'
import { friendlyError } from './errors'
import { ContactsArt } from '@/components/art/ContactsArt'
import { EmptyState } from '@/components/art/EmptyState'
import { useBackToMessages } from './spaceActions'

/** A device's picture from what it calls itself ("iPhone", "Android phone", "iPad", "Mac"…): a phone, a tablet or a computer. */
const deviceIcon = (label: string) => (/phone|android/i.test(label) ? 'phone-portrait-outline' : /ipad|tablet/i.test(label) ? 'tablet-portrait-outline' : 'laptop-outline') as 'phone-portrait-outline'

export function NewChatScreen() {
  const { t } = useTranslation()
  const { messenger } = useMessages()
  const [persons, setPersons] = useState<string[]>([])
  const [groupName, setGroupName] = useState('')
  const [busy, setBusy] = useState(false)
  const { colors } = useTheme()
  const start = async () => {
    if (!messenger || !persons.length) return
    setBusy(true)
    try {
      const chat = await messenger.startChat(persons, persons.length > 1 ? groupName : undefined)
      router.replace({ pathname: '/messages/[chat]', params: { chat } })
    } catch (error) {
      showToast(friendlyError(error), { type: 'error' })
    } finally {
      setBusy(false)
    }
  }
  return (
    <Frame title={t('msg_new_chat')} footer={<Button label={persons.length > 1 ? t('msg_start_group') : t('msg_start_chat')} haptic="tap" onPress={() => void start()} disabled={!persons.length || !messenger} loading={busy} fullWidth />}>
      <Text style={[typography.subhead, { color: colors.textSecondary }]}>{t('msg_new_chat_body')}</Text>
      <PeoplePicker onChange={setPersons}>
        {list => list.length > 1 && <TextInput value={groupName} onChangeText={setGroupName} maxLength={80} placeholder={t('msg_group_name')} placeholderTextColor={colors.textTertiary} style={[typography.body, styles.input, { color: colors.textPrimary, backgroundColor: colors.fillSecondary }]} accessibilityLabel={t('msg_group_name')} />}
      </PeoplePicker>
    </Frame>
  )
}

/** Details of a DM or group, or of a channel (its own screen). */
export function DetailsRoute() {
  const { chat: chatId } = useLocalSearchParams<{ chat: string }>()
  const { snapshot } = useMessages()
  const chat = [...snapshot.requests, ...snapshot.chats].find(c => c.id === chatId)
  return chat?.kind === 'channel' ? <ChannelDetailsScreen chat={chat} /> : <ChatDetailsScreen />
}

export function ChatDetailsScreen() {
  const backToMessages = useBackToMessages()
  const { chat: chatId, focus } = useLocalSearchParams<{ chat: string; focus?: string }>()
  const { t } = useTranslation()
  const { colors } = useTheme()
  const insets = useSafeAreaInsets()
  const { messenger, snapshot } = useMessages()
  const { contacts } = useContactNames()
  const people = usePeople()
  const { nameOf, kindOf, avatarOf, isContact, selfChosen } = people
  const personSheet = usePersonSheet(people)
  const chat = [...snapshot.requests, ...snapshot.chats].find(c => c.id === chatId)
  const [name, setName] = useState(chat?.name ?? '')
  const [adding, setAdding] = useState(focus === 'add')
  const [confirmLeave, setConfirmLeave] = useState(false)
  useEffect(() => setName(chat?.name ?? ''), [chat?.id]) // eslint-disable-line react-hooks/exhaustive-deps
  if (!chat || !messenger) return <View style={{ flex: 1, paddingTop: insets.top }}><ScreenGradient from={colors.canvasTop} to={colors.canvasBase} height={360} /><WalletScreenHeader title={t('msg_details')} onBack={() => router.back()} /></View>
  const me = snapshot.me?.w ?? ''
  const group = chat.others.length > 1 || !!chat.name
  const candidates = contacts.filter(c => c.kind !== 'address' && !chat.persons.includes(c.identityKey))
  const fail = (error: unknown) => showToast(friendlyError(error), { type: 'error' })
  const saveName = () => {
    if (name.trim() !== (chat.name ?? '')) void messenger.rename(chat.id, name).catch(fail)
  }
  return (
    <View style={{ flex: 1, paddingTop: insets.top }}>
      <ScreenGradient from={colors.canvasTop} to={colors.canvasBase} height={360} />
      <WalletScreenHeader title={chatTitle(chat, nameOf, t('msg_just_you'))} onBack={() => { saveName(); router.back() }} />
      <ScrollView contentContainerStyle={{ padding: spacing.lg, gap: spacing.lg }} keyboardShouldPersistTaps="handled">
        <View style={{ alignItems: 'center' }}><ChatAvatar chat={chat} me={me} avatarOf={avatarOf} size={84} /></View>
        {group && <TextInput value={name} autoFocus={focus === 'name'} onChangeText={setName} onBlur={saveName} maxLength={80} placeholder={t('msg_group_name')} placeholderTextColor={colors.textTertiary} style={[typography.body, styles.input, { color: colors.textPrimary, backgroundColor: colors.fillSecondary }]} accessibilityLabel={t('msg_group_name')} />}
        <View style={[styles.card, { backgroundColor: colors.surfaceRaised }]}>
          <Text style={[typography.footnote, styles.cardHeading, { color: colors.textSecondary }]}>{t('msg_people_count', { count: chat.persons.length })}</Text>
          {chat.persons.map(person => {
            const devices = messenger.devicesOf(person).length
            const agent = isAgent(x => messenger.devicesOf(x), person, me)
            const about = person === me ? undefined : () => personSheet.openPerson(person)
            return (
              <View key={person} style={styles.row}>
                {/* their face and name open who they are */}
                <Pressable onPress={about} disabled={!about} importantForAccessibility="no-hide-descendants" accessibilityElementsHidden>
                  <Avatar person={person} me={me} avatarUrl={avatarOf(person)} size={36} agent={agent} />
                </Pressable>
                <View style={{ flex: 1 }}>
                  <Pressable onPress={about} disabled={!about} accessibilityRole={about ? 'button' : undefined} accessibilityLabel={agent ? t('msg_agent_label', { name: nameOf(person) }) : person === me ? t('msg_you') : nameOf(person)} accessibilityHint={about ? t('msg_cmd_whois_title') : undefined} style={({ pressed }) => [{ flexDirection: 'row', alignItems: 'center', gap: spacing.xs }, pressed && { opacity: 0.6 }]}>
                    <Text style={[typography.headline, { color: person === me ? colors.textPrimary : nameColour(kindOf(person), colors), flexShrink: 1 }]} numberOfLines={1} maxFontSizeMultiplier={1.6}>{person === me ? t('msg_you') : nameOf(person)}</Text>
                    {agent && <AgentTag />}
                  </Pressable>
                  {person !== me && selfChosen(person) && <Text style={[typography.footnote, { color: colors.textSecondary }]}>{t('msg_name_they_chose')}</Text>}
                  {devices > 1 && <Text style={[typography.footnote, { color: colors.textSecondary }]}>{t('msg_devices_count', { count: devices })}</Text>}
                  {person !== me && !isContact(person) && <Button label={t('msg_add_to_contacts')} variant="plain" size="medium" icon="person-add-outline" onPress={() => personSheet.namePerson(person)} accessibilityLabel={`${t('msg_add_to_contacts')}: ${nameOf(person)}`} style={{ alignSelf: 'flex-start', marginStart: -spacing.sm }} />}
                </View>
                {person !== me && <Button label={t('msg_request')} variant="plain" size="small" icon="arrow-down-outline" onPress={() => router.push({ pathname: '/pay', params: { identityKey: person, direction: 'receive' } })} />}
              </View>
            )
          })}
          {chat.state === 'active' && (adding ? (
            candidates.length ? candidates.map(c => (
              <View key={c.identityKey} style={styles.row}>
                <Avatar person={c.identityKey} avatarUrl={c.cachedAvatarUrl || avatarOf(c.identityKey)} size={32} />
                <Text style={[typography.body, { color: colors.textPrimary, flex: 1 }]} numberOfLines={1}>{c.name || nameOf(c.identityKey)}</Text>
                <Button label={t('msg_add')} variant="secondary" size="small" onPress={() => void messenger.addPeople(chat.id, [c.identityKey]).then(() => showToast(t('msg_added', { name: c.name || nameOf(c.identityKey) }))).catch(fail)} />
              </View>
            )) : <EmptyState compact art={<ContactsArt scale={0.6} />} title={t('msg_no_more_contacts')} />
          ) : <Button label={t('msg_add_people')} variant="plain" icon="add" onPress={() => setAdding(true)} style={{ alignSelf: 'flex-start' }} />)}
        </View>
        {group && chat.state === 'active' && chat.createdBy === me && convertTargets(snapshot.chats).length > 0 && (
          <Button label={t('msg_turn_into_channel')} variant="secondary" icon="pricetag-outline" onPress={() => router.push({ pathname: '/messages/convert', params: { chat: chat.id } })} fullWidth />
        )}
        <View style={[styles.card, styles.row, { backgroundColor: colors.surfaceRaised }]}>
          <View style={{ flex: 1 }}>
            <Text style={[typography.headline, { color: colors.textPrimary }]}>{t('msg_mute')}</Text>
            <Text style={[typography.footnote, { color: colors.textSecondary }]}>{t('msg_mute_hint')}</Text>
          </View>
          <Switch value={!!chat.muted} onValueChange={on => void messenger.setMuted(chat.id, on).catch(fail)} accessibilityLabel={t('msg_mute')} />
        </View>
        {confirmLeave ? (
          <View style={{ gap: spacing.sm }}>
            <Text style={[typography.subhead, { color: colors.textSecondary }]}>{t('msg_leave_confirm')}</Text>
            <View style={{ flexDirection: 'row', gap: spacing.sm }}>
              <Button label={t('msg_cancel')} variant="secondary" onPress={() => setConfirmLeave(false)} style={{ flex: 1 }} />
              <Button label={t('msg_leave')} variant="destructive" onPress={() => void messenger.leave(chat.id).then(backToMessages).catch(fail)} style={{ flex: 1 }} />
            </View>
          </View>
        ) : <Button label={t('msg_leave')} variant="destructive" icon="log-out-outline" onPress={() => setConfirmLeave(true)} fullWidth />}
      </ScrollView>
      {personSheet.element}
    </View>
  )
}

export function DevicesScreen() {
  const { t, i18n } = useTranslation()
  const { colors } = useTheme()
  const insets = useSafeAreaInsets()
  const { messenger, snapshot } = useMessages()
  const [busy, setBusy] = useState(false)
  const me = snapshot.me?.d
  const keeping = snapshot.retentionDays
  const keep = (days: number | null, label: string) => setKeep(messenger, t, keeping, days, label)
  const look = async () => {
    if (!messenger) return
    setBusy(true)
    try {
      await messenger.linkDevices()
      showToast(t('msg_devices_checked'))
    } catch (error) {
      showToast(friendlyError(error), { type: 'error' })
    } finally {
      setBusy(false)
    }
  }
  // It leaves every chat and stops, so it is asked first; a failure says so.
  const unlink = (device: string, label: string) =>
    confirmDestructive({
      title: t('msg_unlink_title', { name: label }),
      message: t('msg_unlink_confirm', { name: label }),
      action: t('msg_unlink'),
      onConfirm: () => {
        if (!messenger) return
        void messenger.removeDevice(device).then(
          () => showToast(t('msg_unlinked', { name: label }), { type: 'success' }),
          error => showToast(friendlyError(error), { type: 'error' })
        )
      }
    })
  return (
    <View style={{ flex: 1, paddingTop: insets.top }}>
      <ScreenGradient from={colors.canvasTop} to={colors.canvasBase} height={360} />
      <WalletScreenHeader title={t('msg_your_devices')} onBack={() => router.back()} />
      <ScrollView contentContainerStyle={{ padding: spacing.lg, gap: spacing.lg }}>
        <Text style={[typography.subhead, { color: colors.textSecondary }]}>{t('msg_your_devices_body')}</Text>
        <View style={[styles.card, { backgroundColor: colors.surfaceRaised }]}>
          {snapshot.devices.map(device => (
            <View key={device.d} style={styles.row}>
              <View style={[styles.deviceIcon, { backgroundColor: device.d === me ? colors.textPrimary : colors.fillSecondary }]}>
                <Ionicons name={deviceIcon(device.label)} size={18} color={device.d === me ? colors.background : colors.textPrimary} />
              </View>
              <View style={{ flex: 1 }}>
                <Text style={[typography.headline, { color: colors.textPrimary }]} maxFontSizeMultiplier={1.6}>{device.label}</Text>
                {device.d === me && <Text style={[styles.thisDevice, { color: colors.background, backgroundColor: colors.textPrimary }]} maxFontSizeMultiplier={1.4}>{t('msg_this_device')}</Text>}
                <Text style={[typography.footnote, { color: colors.textSecondary }]}>{t('msg_linked_on', { date: new Date(device.at).toLocaleDateString(i18n.language, { day: 'numeric', month: 'short', year: 'numeric' }) })}</Text>
              </View>
              {device.d !== me && <Button label={t('msg_unlink')} variant="plain" size="small" onPress={() => unlink(device.d, device.label)} accessibilityLabel={t('msg_unlink_device', { name: device.label })} />}
            </View>
          ))}
        </View>
        <Text style={[typography.footnote, { color: colors.textSecondary }]}>{t('msg_devices_note')}</Text>
        <Pressable onPress={() => router.push('/your-devices' as never)} accessibilityRole="button" accessibilityLabel={`${t('msg_link_device')}. ${t('msg_link_device_hint')}`}
          style={({ pressed }) => [styles.card, styles.row, { backgroundColor: pressed ? colors.fillTertiary : colors.surfaceRaised, minHeight: 56 }]}>
          <View style={[styles.deviceIcon, { backgroundColor: colors.fillSecondary }]}><Ionicons name="link-outline" size={18} color={colors.textPrimary} /></View>
          <View style={{ flex: 1 }}>
            <Text style={[typography.headline, { color: colors.textPrimary }]} maxFontSizeMultiplier={1.6}>{t('msg_link_device')}</Text>
            <Text style={[typography.footnote, { color: colors.textSecondary }]} maxFontSizeMultiplier={1.6}>{t('msg_link_device_hint')}</Text>
          </View>
          <Ionicons name="chevron-forward" size={18} color={colors.textQuaternary} style={{ transform: [{ scaleX: I18nManager.isRTL ? -1 : 1 }] }} />
        </Pressable>
        <Button label={t('msg_find_devices')} variant="secondary" icon="sync-outline" onPress={() => void look()} loading={busy} fullWidth />
        <View style={[styles.card, { backgroundColor: colors.surfaceRaised }]} accessibilityRole="radiogroup">
          <Text style={[typography.headline, { color: colors.textPrimary, paddingHorizontal: spacing.sm }]} accessibilityRole="header" maxFontSizeMultiplier={1.6}>{t('msg_keep_title')}</Text>
          <Text style={[typography.footnote, { color: colors.textSecondary, paddingHorizontal: spacing.sm, paddingBottom: spacing.xs }]} maxFontSizeMultiplier={1.6}>{t('msg_keep_body')}</Text>
          {keepOptions(t).map(option => {
            const on = option.days === keeping
            return (
              <Pressable key={String(option.days)} onPress={() => keep(option.days, option.label)} accessibilityRole="radio" accessibilityState={{ checked: on }} accessibilityLabel={option.label} style={({ pressed }) => [styles.row, { minHeight: 44, backgroundColor: pressed ? colors.fillTertiary : 'transparent' }]}>
                <Text style={[typography.body, { color: colors.textPrimary, flex: 1 }]} maxFontSizeMultiplier={1.6}>{option.label}</Text>
                <Ionicons name={on ? 'checkmark-circle' : 'ellipse-outline'} size={24} color={on ? colors.textPrimary : colors.textQuaternary} />
              </Pressable>
            )
          })}
        </View>
      </ScrollView>
    </View>
  )
}

const styles = StyleSheet.create({
  field: { flexDirection: 'row', alignItems: 'center', gap: spacing.sm, paddingHorizontal: spacing.md, borderRadius: radii.pill },
  input: { borderRadius: radii.lg, paddingHorizontal: spacing.lg, paddingVertical: spacing.md },
  row: { flexDirection: 'row', alignItems: 'center', gap: spacing.md, paddingVertical: spacing.sm, paddingHorizontal: spacing.sm, borderRadius: radii.md },
  card: { borderRadius: radii.xl, padding: spacing.md, gap: 2 },
  cardHeading: { fontWeight: '700', textTransform: 'uppercase', letterSpacing: 0.4, paddingHorizontal: spacing.sm, paddingBottom: spacing.xs },
  deviceIcon: { width: 36, height: 36, borderRadius: 18, alignItems: 'center', justifyContent: 'center' },
  thisDevice: { alignSelf: 'flex-start', ...typography.caption1, fontWeight: '700', paddingHorizontal: 8, paddingVertical: 1, borderRadius: 999, overflow: 'hidden', marginTop: 2 }
})
