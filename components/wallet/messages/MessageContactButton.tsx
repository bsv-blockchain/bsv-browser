/**
 * "Message" on a saved person's page, under Pay: starts (or reopens) a chat with them. Disabled,
 * with a line saying why, until Messages has opened for this wallet.
 */
import React, { useState } from 'react'
import { StyleSheet, Text, View } from 'react-native'
import { router } from 'expo-router'
import { useTranslation } from 'react-i18next'
import { useTheme } from '@bsv/expo-wallet-toolbox/core/theme/ThemeContext'
import { spacing, typography } from '@bsv/expo-wallet-toolbox/core/theme/tokens'
import { Button } from '@bsv/expo-wallet-toolbox/ui/components/ui/Button'
import { showToast } from '@bsv/expo-wallet-toolbox/ui/components/ui/Toast'
import { getMessenger, useMessages } from './messagesStore'
import { friendlyError } from './errors'

export function MessageContactButton({ identityKey }: { identityKey: string }) {
  const { t } = useTranslation()
  const { colors } = useTheme()
  const { snapshot } = useMessages()
  const [busy, setBusy] = useState(false)
  const ready = snapshot.status === 'ready'
  const open = async () => {
    const messenger = getMessenger()
    if (!messenger || busy) return
    setBusy(true)
    try {
      const chat = await messenger.startChat([identityKey])
      router.push({ pathname: '/messages/[chat]', params: { chat } })
    } catch (error) {
      showToast(friendlyError(error, 'msg_start_failed'), { type: 'error' })
    } finally {
      setBusy(false)
    }
  }
  return (
    <View style={styles.wrap}>
      <Button label={t('msg_message')} variant="secondary" icon="chatbubble-outline" fullWidth size="large" loading={busy} disabled={!ready} onPress={() => void open()} accessibilityLabel={t('msg_message')} accessibilityHint={ready ? undefined : t('msg_not_ready')} />
      {!ready && <Text style={[typography.footnote, styles.why, { color: colors.textSecondary }]} maxFontSizeMultiplier={1.8}>{t('msg_not_ready')}</Text>}
    </View>
  )
}

const styles = StyleSheet.create({
  wrap: { marginTop: spacing.sm },
  why: { textAlign: 'center', marginTop: spacing.xs }
})
