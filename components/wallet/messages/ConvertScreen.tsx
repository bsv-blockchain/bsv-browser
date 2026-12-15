/**
 * Turn a group DM you started into a private channel of one of your workspaces
 * (/messages/convert?chat=). Everyone in the chat stays in it.
 */
import React, { useState } from 'react'
import { Text } from 'react-native'
import { router, useLocalSearchParams } from 'expo-router'
import { Ionicons } from '@expo/vector-icons'
import { useTranslation } from 'react-i18next'
import { useTheme } from '@bsv/expo-wallet-toolbox/core/theme/ThemeContext'
import { spacing, typography } from '@bsv/expo-wallet-toolbox/core/theme/tokens'
import { Button } from '@bsv/expo-wallet-toolbox/ui/components/ui/Button'
import { GroupedSection } from '@bsv/expo-wallet-toolbox/ui/components/ui/GroupedList'
import { ListRow } from '@bsv/expo-wallet-toolbox/ui/components/ui/ListRow'
import { showToast } from '@bsv/expo-wallet-toolbox/ui/components/ui/Toast'
import { SpaceTile } from './Avatars'
import { useMessages } from './messagesStore'
import { Field, Frame } from './SpaceFrame'
import { channelPreview, convertTargets } from './spaceModel'
import { friendlyError } from './errors'

export function ConvertScreen() {
  const { chat: chatId } = useLocalSearchParams<{ chat: string }>()
  const { t } = useTranslation()
  const { colors } = useTheme()
  const { messenger, snapshot } = useMessages()
  const chat = snapshot.chats.find(c => c.id === chatId)
  const targets = convertTargets(snapshot.chats)
  const [name, setName] = useState(chat?.name ?? '')
  const [ws, setWs] = useState<string | undefined>()
  const picked = targets.find(w => w.id === ws) ?? targets[0]
  const preview = channelPreview(name)
  const [busy, setBusy] = useState(false)
  const convert = async () => {
    if (!messenger || !chat || !picked || !preview) return
    setBusy(true)
    try {
      await messenger.convertToChannel(chat.id, picked.id, name)
      showToast(t('msg_converted'), { type: 'success' })
      router.dismissTo({ pathname: '/messages/[chat]', params: { chat: chat.id } })
    } catch (error) {
      showToast(friendlyError(error), { type: 'error' })
    } finally {
      setBusy(false)
    }
  }
  return (
    <Frame title={t('msg_turn_into_channel')} footer={<Button label={t('msg_turn_into_channel')} haptic="tap" onPress={() => void convert()} disabled={!preview || !picked || !messenger} loading={busy} fullWidth />}>
      <Text style={[typography.subhead, { color: colors.textSecondary, marginHorizontal: spacing.xs }]} maxFontSizeMultiplier={1.6}>{t('msg_convert_hint')}</Text>
      {targets.length > 1 && (
        <GroupedSection header={t('msg_workspace')}>
          {targets.map((w, i) => (
            <ListRow key={w.id} label={w.name ?? ''} leading={<SpaceTile kind="workspace" id={w.id} name={w.name} icon={w.x?.icon} size={28} />} trailing={<Ionicons name={picked?.id === w.id ? 'checkmark-circle' : 'ellipse-outline'} size={24} color={picked?.id === w.id ? colors.textPrimary : colors.textQuaternary} />} showChevron={false} onPress={() => setWs(w.id)} accessibilityRole="radio" accessibilityState={{ checked: picked?.id === w.id }} isLast={i === targets.length - 1} />
          ))}
        </GroupedSection>
      )}
      <Field label={t('msg_channel_name')} value={name} onChangeText={setName} autoCapitalize="none" autoCorrect={false} maxLength={80} />
      <Text style={[typography.subhead, { color: preview ? colors.textPrimary : colors.textTertiary, fontWeight: '600', marginHorizontal: spacing.xs }]} maxFontSizeMultiplier={1.6}>{`#${preview}`}</Text>
    </Frame>
  )
}
