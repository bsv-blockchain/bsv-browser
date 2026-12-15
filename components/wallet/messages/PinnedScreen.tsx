/**
 * Pinned messages (/messages/pinned?chat=): the chat's pins, newest first, each with who pinned it
 * and an Unpin button. The messages are read once here (`messenger.pinned` is async), not per row.
 * Tapping a pin goes to the message: in the chat (`focus`), or in its thread for a reply.
 */
import React, { useEffect, useState } from 'react'
import { FlatList, Pressable, StyleSheet, Text, View } from 'react-native'
import { router, useLocalSearchParams } from 'expo-router'
import { useTranslation } from 'react-i18next'
import { useTheme } from '@bsv/expo-wallet-toolbox/core/theme/ThemeContext'
import { radii, spacing, typography } from '@bsv/expo-wallet-toolbox/core/theme/tokens'
import { Button } from '@bsv/expo-wallet-toolbox/ui/components/ui/Button'
import { showToast } from '@bsv/expo-wallet-toolbox/ui/components/ui/Toast'
import { ChatArt } from '@/components/art/ChatArt'
import { EmptyState } from '@/components/art/EmptyState'
import { plain } from './core/format'
import { useMessages } from './messagesStore'
import { usePeople } from './names'
import { Frame } from './SpaceFrame'
import type { ChatMessage } from './core/messenger'
import type { Pin } from './core/spaces'
import { friendlyError } from './errors'

export function PinnedScreen() {
  const { chat: chatId } = useLocalSearchParams<{ chat: string }>()
  const { t, i18n } = useTranslation()
  const { colors } = useTheme()
  const { messenger, snapshot } = useMessages()
  const { nameOf } = usePeople()
  const me = snapshot.me?.w ?? ''
  const [items, setItems] = useState<Array<{ pin: Pin; message?: ChatMessage }> | null>(null)
  const pins = snapshot.chats.find(c => c.id === chatId)?.pins

  // the pins change with the chat's record, so the list is read again then
  useEffect(() => {
    if (!messenger || !chatId) return
    let alive = true
    void messenger.pinned(chatId).then(list => alive && setItems(list)).catch(() => alive && setItems([]))
    return () => {
      alive = false
    }
  }, [messenger, chatId, pins])

  return (
    <Frame title={t('msg_pinned')} scroll={false}>
      {items && items.length === 0 ? (
        <EmptyState art={<ChatArt mode="empty" />} title={t('msg_pins_empty_title')} body={t('msg_pins_empty_body')} />
      ) : (
        <FlatList
          data={items ?? []}
          keyExtractor={i => i.pin.id}
          contentContainerStyle={{ padding: spacing.lg, gap: spacing.sm }}
          renderItem={({ item }) => {
            const m = item.message
            const text = m ? (m.markdown ? plain(m.markdown, nameOf) : m.body) : t('msg_pin_missing')
            const by = item.pin.by === me ? t('msg_you') : nameOf(item.pin.by)
            const head = m ? `${m.own ? t('msg_you') : nameOf(m.person)} · ${new Date(m.at).toLocaleDateString(i18n.language, { day: 'numeric', month: 'short' })}` : ''
            const go = () => {
              if (!m || !chatId) return
              if (m.thread) router.push({ pathname: '/messages/thread', params: { chat: chatId, parent: m.thread } })
              else router.dismissTo({ pathname: '/messages/[chat]', params: { chat: chatId, focus: m.id } })
            }
            return (
              <View style={[styles.card, { backgroundColor: colors.surfaceRaised }]}>
                <Pressable onPress={go} disabled={!m} accessibilityRole="button" accessibilityLabel={[head, text].filter(Boolean).join('. ')} accessibilityHint={m ? t('msg_pin_go') : undefined} style={({ pressed }) => [{ gap: spacing.xs }, pressed && { opacity: 0.6 }]}>
                  <Text style={[typography.footnote, { color: colors.textSecondary, fontWeight: '600' }]} maxFontSizeMultiplier={1.6}>{head}</Text>
                  <Text style={[typography.body, { color: colors.textPrimary }]} numberOfLines={6} maxFontSizeMultiplier={1.8}>{text}</Text>
                </Pressable>
                <View style={styles.foot}>
                  <Text style={[typography.footnote, { color: colors.textSecondary, flex: 1 }]} maxFontSizeMultiplier={1.6}>{t('msg_pinned_by', { name: by })}</Text>
                  <Button label={t('msg_unpin')} variant="plain" size="small" onPress={() => void messenger?.pin(chatId!, item.pin.id, false).catch(e => showToast(friendlyError(e), { type: 'error' }))} />
                </View>
              </View>
            )
          }}
        />
      )}
    </Frame>
  )
}

const styles = StyleSheet.create({
  card: { borderRadius: radii.lg, padding: spacing.md, gap: spacing.xs },
  foot: { flexDirection: 'row', alignItems: 'center', gap: spacing.sm }
})
