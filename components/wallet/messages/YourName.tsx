/**
 * "Your name in Messages": the name people in your chats see for you (40 characters at most; nobody
 * checks it). A field and Save, used in the Messages "…" menu's screen and in workspace settings,
 * and a gentle sheet that asks once, after you start or join a workspace, if you have no name yet.
 */
import React, { useState } from 'react'
import { StyleSheet, Text, View, Keyboard } from 'react-native'
import { useTranslation } from 'react-i18next'
import { useTheme } from '@bsv/expo-wallet-toolbox/core/theme/ThemeContext'
import { spacing, typography } from '@bsv/expo-wallet-toolbox/core/theme/tokens'
import { Button } from '@bsv/expo-wallet-toolbox/ui/components/ui/Button'
import Sheet from '@bsv/expo-wallet-toolbox/ui/components/ui/Sheet'
import { showToast } from '@bsv/expo-wallet-toolbox/ui/components/ui/Toast'
import { useMessages } from './messagesStore'
import { Field, Frame, useAutoFocus } from './SpaceFrame'
import { friendlyError } from './errors'

export const NAME_MAX = 40

/** The field, its hint and Save. `onSaved` runs after the name is saved. */
export function YourNameSection({ onSaved, autoFocus }: { onSaved?: () => void; autoFocus?: boolean }) {
  const ref = useAutoFocus(!!autoFocus)
  const { t } = useTranslation()
  const { colors } = useTheme()
  const { messenger } = useMessages()
  const saved = messenger?.displayName ?? ''
  // What was typed, once something was: until then the field shows the saved name, so a screen opened
  // before Messages loaded fills in when it does, and Save can only clear a name the person cleared.
  const [typed, setName] = useState<string | null>(null)
  const name = typed ?? saved
  const [busy, setBusy] = useState(false)
  const dirty = typed !== null && name.trim() !== saved
  const save = async () => {
    if (!messenger || !dirty) return
    setBusy(true)
    try {
      await messenger.setDisplayName(name)
      setName(null)
      showToast(t('msg_saved'), { type: 'success' })
      onSaved?.()
    } catch (error) {
      showToast(friendlyError(error), { type: 'error' })
    } finally {
      setBusy(false)
    }
  }
  return (
    <View style={{ gap: spacing.sm }}>
      <Field label={t('msg_name_field')} inputRef={ref} value={name} onChangeText={setName} maxLength={NAME_MAX} autoFocus={autoFocus} autoCorrect={false} returnKeyType="done" onSubmitEditing={() => dirty && void save()} />
      <Text style={[typography.footnote, { color: colors.textTertiary, marginHorizontal: spacing.xs }]} maxFontSizeMultiplier={1.6}>{t('msg_your_name_hint')}</Text>
      <Button label={t('msg_save')} haptic="tap" onPress={() => void save()} disabled={!dirty || !messenger} loading={busy} fullWidth />
    </View>
  )
}

export function YourNameScreen() {
  const { t } = useTranslation()
  return (
    <Frame title={t('msg_your_name')}>
      <YourNameSection autoFocus />
    </Frame>
  )
}

/** Asked once, gently, after starting or joining a workspace: Save or Not now. */
export function NamePromptSheet({ visible, onClose: close }: { visible: boolean; onClose: () => void }) {
  const { t } = useTranslation()
  // The keyboard goes with the sheet (it otherwise stays up with nothing to type into)
  const onClose = () => {
    Keyboard.dismiss()
    close()
  }
  const { messenger } = useMessages()
  const [name, setName] = useState('')
  const [busy, setBusy] = useState(false)
  const save = async () => {
    if (!messenger || !name.trim()) return
    setBusy(true)
    try {
      await messenger.setDisplayName(name)
      onClose()
    } catch (error) {
      showToast(friendlyError(error), { type: 'error' })
    } finally {
      setBusy(false)
    }
  }
  return (
    <Sheet visible={visible} onClose={onClose} title={t('msg_name_prompt_title')} description={t('msg_name_prompt_body')} fitContent>
      <View style={styles.body}>
        <Field label={t('msg_name_field')} value={name} onChangeText={setName} maxLength={NAME_MAX} autoCorrect={false} returnKeyType="done" onSubmitEditing={() => void save()} />
        <Text style={[typography.footnote, styles.hint]} maxFontSizeMultiplier={1.6}>{t('msg_your_name_hint')}</Text>
        <View style={styles.buttons}>
          <Button label={t('msg_not_now')} variant="secondary" onPress={onClose} style={{ flex: 1 }} />
          <Button label={t('msg_save')} haptic="tap" onPress={() => void save()} disabled={!name.trim()} loading={busy} style={{ flex: 1 }} />
        </View>
      </View>
    </Sheet>
  )
}

const styles = StyleSheet.create({
  body: { paddingHorizontal: spacing.xl, paddingBottom: spacing.xl, gap: spacing.sm },
  hint: { marginHorizontal: spacing.xs, opacity: 0.7 },
  buttons: { flexDirection: 'row', gap: spacing.sm, marginTop: spacing.md }
})
