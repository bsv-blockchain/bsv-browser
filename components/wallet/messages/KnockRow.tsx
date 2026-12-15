/** "X asks to join W": their face, name and the start of their identifier, with Let in and Turn away. Someone used one of your invite links that needs approval. */
import React, { useState } from 'react'
import { StyleSheet, Text, View } from 'react-native'
import { useTranslation } from 'react-i18next'
import { useTheme } from '@bsv/expo-wallet-toolbox/core/theme/ThemeContext'
import { radii, spacing, typography } from '@bsv/expo-wallet-toolbox/core/theme/tokens'
import { Button } from '@bsv/expo-wallet-toolbox/ui/components/ui/Button'
import { showToast } from '@bsv/expo-wallet-toolbox/ui/components/ui/Toast'
import { Avatar } from './Avatars'
import { shortKey } from './names'
import { friendlyError } from './errors'

export const KnockRow = React.memo(function KnockRow({ ws, workspace, person, name, avatar, chosen, onAnswer }: { ws: string; workspace: string; person: string; name: string; avatar?: string; chosen?: boolean; onAnswer: (ws: string, person: string, allow: boolean) => Promise<void> | undefined }) {
  const { t } = useTranslation()
  const { colors } = useTheme()
  const [busy, setBusy] = useState(false)
  const answer = async (allow: boolean) => {
    setBusy(true)
    try {
      await onAnswer(ws, person, allow)
      showToast(allow ? t('msg_knock_let_in', { name }) : t('msg_knock_turned_away', { name }), { type: allow ? 'success' : 'info' })
    } catch (error) {
      showToast(friendlyError(error), { type: 'error' })
    } finally {
      setBusy(false)
    }
  }
  return (
    <View style={[styles.knock, { backgroundColor: colors.surfaceRaised }]}>
      <View style={styles.who}>
        <Avatar person={person} avatarUrl={avatar} size={40} />
        <View style={{ flex: 1, minWidth: 0 }}>
          <Text style={[typography.subhead, { color: colors.textPrimary, fontWeight: '600' }]} maxFontSizeMultiplier={1.6}>{t('msg_knock', { name, workspace })}</Text>
          <Text style={[typography.footnote, { color: colors.textSecondary }]} numberOfLines={1} maxFontSizeMultiplier={1.6}>{chosen ? `${t('msg_name_they_chose')} · ${shortKey(person)}` : shortKey(person)}</Text>
        </View>
      </View>
      <View style={styles.actions}>
        <Button label={t('msg_turn_away')} variant="secondary" size="small" disabled={busy} onPress={() => void answer(false)} style={{ flex: 1 }} />
        <Button label={t('msg_let_in')} size="small" haptic="tap" loading={busy} onPress={() => void answer(true)} style={{ flex: 1 }} />
      </View>
    </View>
  )
})

const styles = StyleSheet.create({
  knock: { padding: spacing.md, borderRadius: radii.lg, gap: spacing.md },
  who: { flexDirection: 'row', alignItems: 'center', gap: spacing.md },
  actions: { flexDirection: 'row', gap: spacing.sm }
})
