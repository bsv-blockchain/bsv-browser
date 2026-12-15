/**
 * A question card: an agent asking its owner, in their one-to-one DM (askModel.ts decides when, what
 * it says and which buttons it has). "{{name}} asks", the question's first lines, when it expires or
 * how it was decided, and the app's own buttons. A button does what a person would: ✅ or ❌ as a
 * reaction, or "always" as a reply in the thread. Until the agent says how it went, "Change answer"
 * brings the buttons back. The text is one thing to a screen reader (carrying the row's actions);
 * each button is its own, so they can be reached.
 */
import React, { useEffect, useState } from 'react'
import { AccessibilityInfo, Alert, StyleSheet, Text, View } from 'react-native'
import { Ionicons } from '@expo/vector-icons'
import { useTranslation } from 'react-i18next'
import { useTheme } from '@bsv/expo-wallet-toolbox/core/theme/ThemeContext'
import { radii, spacing, typography } from '@bsv/expo-wallet-toolbox/core/theme/tokens'
import { Button } from '@bsv/expo-wallet-toolbox/ui/components/ui/Button'
import { showToast } from '@bsv/expo-wallet-toolbox/ui/components/ui/Toast'
import { RichText, type RichTone } from './RichText'
import { askSource, askStatusKey, askView, expiresWhen, type AskButton, type AskStatus } from './askModel'
import { plain } from './core/format'
import { friendlyError } from './errors'
import type { AskChoice, ChatMessage } from './core/messenger'

/** Questions answered here this session (a thread reply leaves no reaction to tell by when the row is drawn again). */
const pressedHere = new Set<string>()

/** "Now", moved on each minute while the question waits, and at the moment it expires (then it stops). */
function useAskNow(expiresAt: number, waiting: boolean): number {
  const [now, setNow] = useState(() => Date.now())
  const live = waiting && now < expiresAt
  useEffect(() => {
    if (!live) return
    const tick = () => setNow(Date.now())
    const timer = setInterval(tick, 60_000)
    const left = expiresAt - Date.now()
    const atExpiry = left > 0 && left < 2_147_483_647 ? setTimeout(tick, left + 50) : undefined
    return () => {
      clearInterval(timer)
      if (atExpiry) clearTimeout(atExpiry)
    }
  }, [expiresAt, live])
  return now
}

type IconName = React.ComponentProps<typeof Ionicons>['name']
const STATUS_ICON: Record<AskStatus, IconName> = {
  pending: 'time-outline',
  sent: 'paper-plane-outline',
  approved: 'checkmark-circle',
  approved_always: 'checkmark-circle',
  denied: 'close-circle',
  expired: 'time-outline',
  withdrawn: 'remove-circle-outline'
}

export interface AskCardProps {
  m: ChatMessage
  me: string
  /** the agent's name */
  name: string
  nameOf: (key: string) => string
  tone: RichTone
  onLink: (href: string) => void
  onLongPress: () => void
  /** answers; without it (a chat you can't post in) the card has no buttons */
  onAsk?: (m: ChatMessage, choice: AskChoice) => Promise<void>
  /** drawn on the page (a flat row) rather than in a bubble: it draws its own frame */
  framed?: boolean
  /** the row's spoken description, given what the card says */
  spoken: (cardText: string) => string
  accessibilityHint: string
  accessibilityActions: ReadonlyArray<{ name: string; label?: string }>
  onAccessibilityAction: (e: { nativeEvent: { actionName: string } }) => void
}

export function AskCard({ m, me, name, nameOf, tone, onLink, onLongPress, onAsk, framed, spoken, accessibilityHint, accessibilityActions, onAccessibilityAction }: AskCardProps) {
  const { t, i18n } = useTranslation()
  const { colors } = useTheme()
  const [pressed, setPressed] = useState(() => pressedHere.has(m.id))
  const [changing, setChanging] = useState(false)
  const [busy, setBusy] = useState<AskChoice | null>(null)
  const expiresAt = m.ask ? Date.parse(m.ask.expires) : 0
  const clock = useAskNow(expiresAt, !!m.ask && !m.ask.answered)
  const view = askView(m, me, clock, { pressed })
  if (!view) return null

  const source = askSource(m)
  const header = t('msg_ask_header', { name })
  const status = view.status === 'pending' ? t('msg_ask_expires', { when: expiresWhen(view.expiresAt, i18n.language, clock) }) : t(askStatusKey(view.status), { name })
  const showButtons = !!onAsk && view.buttons.length > 0 && (view.status === 'pending' || changing)
  const statusColor = view.status === 'approved' || view.status === 'approved_always' ? colors.successAmount : view.status === 'denied' ? colors.error : colors.textSecondary

  const answer = async (b: AskButton) => {
    if (!onAsk || busy) return
    setBusy(b.choice)
    try {
      await onAsk(m, b.choice)
      pressedHere.add(m.id)
      setPressed(true)
      setChanging(false)
      AccessibilityInfo.announceForAccessibility(t('msg_ask_sent', { name }))
    } catch (error) {
      showToast(friendlyError(error), { type: 'error' })
    } finally {
      setBusy(null)
    }
  }
  const press = (b: AskButton) => {
    if (!b.confirm) return void answer(b)
    Alert.alert(t('msg_ask_always_confirm'), undefined, [
      { text: t('msg_cancel'), style: 'cancel' },
      { text: t('msg_ask_always_allow'), onPress: () => void answer(b) }
    ])
  }

  const cardText = [header, plain(source, nameOf), status, view.status === 'pending' && view.denyOnly ? t('msg_ask_deny_only') : ''].filter(Boolean).join('. ')
  return (
    <View style={[styles.card, framed && [styles.framed, { borderColor: colors.separator, backgroundColor: colors.surfaceRaised }]]}>
      <View accessible accessibilityLabel={spoken(cardText)} accessibilityHint={accessibilityHint} accessibilityActions={accessibilityActions} onAccessibilityAction={onAccessibilityAction} style={styles.text}>
        <View style={styles.head}>
          <Ionicons name="sparkles" size={14} color={colors.textSecondary} />
          <Text style={[typography.footnote, { color: colors.textSecondary, fontWeight: '600', flexShrink: 1 }]} numberOfLines={2} maxFontSizeMultiplier={1.6}>{header}</Text>
        </View>
        <RichText source={source} tone={tone} nameOf={nameOf} me={me} onLink={onLink} onLongPress={onLongPress} />
        <View style={styles.status}>
          <Ionicons name={STATUS_ICON[view.status]} size={14} color={statusColor} />
          <Text style={[typography.footnote, { color: colors.textSecondary, flexShrink: 1 }]} maxFontSizeMultiplier={1.6}>{status}</Text>
        </View>
        {view.status === 'pending' && view.denyOnly && <Text style={[typography.footnote, { color: colors.textSecondary }]} maxFontSizeMultiplier={1.6}>{t('msg_ask_deny_only')}</Text>}
      </View>
      {showButtons && (
        <View style={styles.buttons}>
          {view.buttons.map(b => (
            <Button key={b.choice} label={t(b.label)} variant={b.primary ? 'primary' : 'secondary'} size="medium" haptic="tap" loading={busy === b.choice} disabled={!!busy && busy !== b.choice} onPress={() => press(b)} />
          ))}
        </View>
      )}
      {!!onAsk && view.status === 'sent' && !changing && view.buttons.length > 0 && (
        <Button label={t('msg_ask_change')} variant="plain" size="medium" onPress={() => setChanging(true)} style={styles.change} />
      )}
    </View>
  )
}

const styles = StyleSheet.create({
  card: { gap: spacing.sm, minWidth: 220 },
  framed: { padding: spacing.md, borderRadius: radii.lg, borderWidth: StyleSheet.hairlineWidth, marginTop: 2 },
  text: { gap: spacing.xs },
  head: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  status: { flexDirection: 'row', alignItems: 'center', gap: 6, marginTop: 2 },
  buttons: { flexDirection: 'row', flexWrap: 'wrap', gap: spacing.sm },
  change: { alignSelf: 'flex-start', marginStart: -spacing.sm }
})
