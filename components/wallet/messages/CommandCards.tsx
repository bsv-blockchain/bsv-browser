/**
 * How chat commands (BRC-218) look. In the message list: the pill a /pay or /tip card shows (face,
 * @Name, amount, memo) and the request card (who is asked, how much, the status, Pay or Cancel
 * request). Local responses (/help, /whois, /standing, errors) sit apart from messages, labelled
 * "Only you can see this. Nothing was sent, to people or to agents.", with a dismiss button; they
 * are never sent or saved.
 */
import React, { useState } from 'react'
import { router } from 'expo-router'
import { ActivityIndicator, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native'
import { Ionicons } from '@expo/vector-icons'
import { useTranslation } from 'react-i18next'
import { useTheme } from '@bsv/expo-wallet-toolbox/core/theme/ThemeContext'
import { radii, spacing, typography } from '@bsv/expo-wallet-toolbox/core/theme/tokens'
import { Button } from '@bsv/expo-wallet-toolbox/ui/components/ui/Button'
import { AgentTag, Avatar } from './Avatars'
import { useAmountText, useTypedAmountText } from './useAmountText'
import { helpSections, helpTopic, requestStatus } from './commandModel'
import type { VerbInfo } from './core/commands'
import type { ChatMessage } from './core/messenger'

// ── In the message list ─────────────────────────────────────────────────────

/** A /pay or /tip payment: the command, then the recipient's face and @Name, the amount and the memo. */
export const CommandPill = React.memo(function CommandPill({ payment, toName, toAvatar, me, unconfirmed }: { payment: NonNullable<ChatMessage['payment']>; toName: string; toAvatar?: string; me?: string; unconfirmed?: boolean }) {
  const { colors } = useTheme()
  const amountText = useAmountText()
  return (
    <View style={styles.pillWrap} accessible accessibilityLabel={`/${payment.verb} ${toName}, ${amountText(payment.sats)}${payment.memo ? `, ${payment.memo}` : ''}`}>
      <Text style={[typography.footnote, { color: colors.textSecondary, fontWeight: '700' }]} importantForAccessibility="no" maxFontSizeMultiplier={1.4}>{`/${payment.verb}`}</Text>
      <View style={[styles.pill, { backgroundColor: colors.fillSecondary }]} importantForAccessibility="no-hide-descendants">
        <Avatar person={payment.to} me={me} avatarUrl={toAvatar} size={20} />
        <Text style={[typography.subhead, { color: colors.textPrimary, fontWeight: '600', flexShrink: 1 }]} numberOfLines={1} maxFontSizeMultiplier={1.4}>{`@${toName}`}</Text>
        <Text style={[typography.subhead, { color: unconfirmed ? colors.textPrimary : colors.successAmount, fontWeight: '700', fontVariant: ['tabular-nums'] }]} maxFontSizeMultiplier={1.4}>{amountText(payment.sats)}</Text>
      </View>
      {!!payment.memo && <Text style={[typography.footnote, { color: colors.textSecondary }]} numberOfLines={3} importantForAccessibility="no" maxFontSizeMultiplier={1.4}>{payment.memo}</Text>}
    </View>
  )
})

/** A payment request: who is asked and how much, the memo, the status; Pay for the person asked, Cancel request for its sender. */
export const RequestCard = React.memo(function RequestCard({ m, me, askedName, avatar, onPay, onCancel }: { m: ChatMessage; me: string; askedName: string; avatar?: string; onPay: (m: ChatMessage) => void; onCancel: (m: ChatMessage) => void }) {
  const { t } = useTranslation()
  const { colors } = useTheme()
  const typedAmount = useTypedAmountText()
  const r = m.request
  if (!r) return null
  const status = requestStatus(r)
  // what was asked for, as typed (fiat with what it was worth beside it), in the app's formatting
  const amount = typedAmount(r.sats, r.fiat)
  const mineToPay = r.to === me && status === 'waiting'
  // not while it is still being sent (there is nothing to cancel yet) or if it failed
  const mineToCancel = m.own && status === 'waiting' && !m.sending && !m.failed
  const statusColor = status === 'paid' ? colors.successAmount : status === 'cancelled' ? colors.textTertiary : colors.warning
  const statusText = status === 'paid' ? t('msg_cmd_paid') : status === 'cancelled' ? t('msg_cmd_cancelled') : t('msg_cmd_waiting')
  const heading = m.own ? t('msg_cmd_you_asked', { name: askedName }) : r.to === me ? t('msg_cmd_asks_you') : t('msg_cmd_asked_third', { name: askedName })
  return (
    <View style={[styles.request, { borderColor: colors.separator }]}>
      {/* What the card says is one thing to a screen reader; its buttons stay separate, so they can be reached */}
      <View accessible accessibilityLabel={`${heading}. ${amount}. ${r.memo ? `${r.memo}. ` : ''}${statusText}`} style={{ gap: spacing.xs }}>
        <View style={styles.requestTop}>
          <Avatar person={r.to} me={me} avatarUrl={avatar} size={28} />
          <Text style={[typography.footnote, { color: colors.textSecondary, flex: 1 }]} numberOfLines={2} maxFontSizeMultiplier={1.4}>{heading}</Text>
        </View>
        <Text style={[typography.title3, { color: status === 'cancelled' ? colors.textTertiary : colors.textPrimary, fontVariant: ['tabular-nums'], textDecorationLine: status === 'cancelled' ? 'line-through' : 'none' }]} maxFontSizeMultiplier={1.4}>{amount}</Text>
        {!!r.memo && <Text style={[typography.subhead, { color: colors.textPrimary }]} maxFontSizeMultiplier={1.6}>{r.memo}</Text>}
        <View style={[styles.status, { backgroundColor: colors.fillSecondary }]}>
          <View style={[styles.dot, { backgroundColor: statusColor }]} />
          <Text style={[typography.footnote, { color: colors.textPrimary, fontWeight: '600' }]} maxFontSizeMultiplier={1.4}>{statusText}</Text>
        </View>
      </View>
      {(mineToPay || mineToCancel) && (
        <View style={styles.requestFoot}>
          {mineToPay && <Button label={t('msg_pay')} size="small" haptic="tap" onPress={() => onPay(m)} />}
          {mineToCancel && <Button label={t('msg_cmd_cancel_request')} size="small" variant="secondary" onPress={() => onCancel(m)} />}
        </View>
      )}
    </View>
  )
})

// ── Local responses ─────────────────────────────────────────────────────────

/** The frame every local response shares: set apart, labelled, dismissible. */
export function LocalFrame({ title, onDismiss, children }: { title: string; onDismiss: () => void; children: React.ReactNode }) {
  const { t } = useTranslation()
  const { colors } = useTheme()
  return (
    <View style={[styles.local, { backgroundColor: colors.fillTertiary, borderColor: colors.separator }]} accessibilityLiveRegion="polite">
      <View style={styles.localHead}>
        <Ionicons name="eye-off-outline" size={14} color={colors.textTertiary} />
        <Text style={[typography.caption1, { color: colors.textTertiary, flex: 1 }]} maxFontSizeMultiplier={1.6}>{t('msg_cmd_only_you')}</Text>
        <Pressable onPress={onDismiss} accessibilityRole="button" accessibilityLabel={t('msg_cmd_dismiss')} hitSlop={10} style={styles.dismiss}>
          <Ionicons name="close" size={18} color={colors.textSecondary} />
        </Pressable>
      </View>
      <Text style={[typography.headline, { color: colors.textPrimary }]} accessibilityRole="header" maxFontSizeMultiplier={1.5}>{title}</Text>
      {children}
    </View>
  )
}

export function ErrorCard({ text, onDismiss }: { text: string; onDismiss: () => void }) {
  const { colors } = useTheme()
  const { t } = useTranslation()
  return (
    <LocalFrame title={t('msg_cmd_error_title')} onDismiss={onDismiss}>
      <Text style={[typography.subhead, { color: colors.textPrimary }]} maxFontSizeMultiplier={1.6}>{text}</Text>
    </LocalFrame>
  )
}

function VerbRow({ v, open, onToggle }: { v: VerbInfo; open: boolean; onToggle: () => void }) {
  const { t } = useTranslation()
  const { colors } = useTheme()
  const detail = v.status === 'run' ? t(`msg_cmd_detail_${v.verb}`) : v.status === 'declined' ? t('msg_cmd_detail_declined') : t('msg_cmd_detail_reserved')
  return (
    <View>
      <Pressable onPress={onToggle} accessibilityRole="button" accessibilityState={{ expanded: open }} accessibilityLabel={`${v.usage}. ${v.status === 'run' ? t(`msg_cmd_sum_${v.verb}`) : ''}`} style={({ pressed }) => [styles.verb, pressed && { backgroundColor: colors.fillSecondary }]}>
        <View style={{ flex: 1 }}>
          <Text style={[typography.subhead, { color: colors.textPrimary, fontWeight: '600', fontFamily: MONO }]} maxFontSizeMultiplier={1.4}>{v.usage}</Text>
          {v.status === 'run' && <Text style={[typography.footnote, { color: colors.textSecondary }]} maxFontSizeMultiplier={1.6}>{t(`msg_cmd_sum_${v.verb}`)}</Text>}
        </View>
        <Ionicons name={open ? 'chevron-up' : 'chevron-down'} size={16} color={colors.textTertiary} />
      </Pressable>
      {open && <Text style={[typography.footnote, { color: colors.textSecondary, paddingHorizontal: spacing.sm, paddingBottom: spacing.sm }]} maxFontSizeMultiplier={1.6}>{detail}</Text>}
    </View>
  )
}
const MONO = 'Courier'

/** /help: the sections, each command opening to a fuller description; /help pay opens one. */
export function HelpCard({ topic, onDismiss }: { topic?: string; onDismiss: () => void }) {
  const { t } = useTranslation()
  const { colors } = useTheme()
  const first = helpTopic(topic)?.verb
  const [open, setOpen] = useState<string | undefined>(first)
  const sections = first ? [{ id: 'one' as const, verbs: helpSections().flatMap(s => s.verbs).filter(v => v.verb === first) }] : helpSections()
  return (
    <LocalFrame title={t('msg_cmd_help_title')} onDismiss={onDismiss}>
      <ScrollView style={{ maxHeight: 340 }} nestedScrollEnabled showsVerticalScrollIndicator>
        {sections.map(sec => (
          <View key={sec.id}>
            {sec.id !== 'one' && <Text style={[typography.caption1, styles.sectionHead, { color: colors.textSecondary }]} accessibilityRole="header" maxFontSizeMultiplier={1.5}>{sec.id === 'run' ? t('msg_cmd_works_here') : sec.id === 'declined' ? t('msg_cmd_not_available') : t('msg_cmd_reserved')}</Text>}
            {sec.verbs.map(v => <VerbRow key={v.verb} v={v} open={open === v.verb} onToggle={() => setOpen(o => (o === v.verb ? undefined : v.verb))} />)}
          </View>
        ))}
      </ScrollView>
    </LocalFrame>
  )
}

export interface WhoisData {
  person: string
  /** the name the person was written as */
  name: string
  avatar?: string
  loading: boolean
  contact: boolean
  /** a certified name and who certified it */
  certified?: { name: string; certifier?: string }
  chosen?: string
  devices: number
  agent: boolean
}

/** /whois: who this is, as far as the phone can tell, and nothing sent. */
export function WhoisCard({ data, onDismiss, onCopy, onAddContact }: { data: WhoisData; onDismiss: () => void; onCopy: () => void; onAddContact: () => void }) {
  const { t } = useTranslation()
  const { colors } = useTheme()
  const row = (label: string, value: React.ReactNode) => (
    <View style={styles.whoisRow}>
      <Text style={[typography.footnote, { color: colors.textSecondary, width: 96 }]} maxFontSizeMultiplier={1.5}>{label}</Text>
      <View style={{ flex: 1 }}>{typeof value === 'string' ? <Text style={[typography.subhead, { color: colors.textPrimary }]} maxFontSizeMultiplier={1.6}>{value}</Text> : value}</View>
    </View>
  )
  return (
    <LocalFrame title={t('msg_cmd_whois_title')} onDismiss={onDismiss}>
      <View style={styles.whoisHead}>
        <Avatar person={data.person} avatarUrl={data.avatar} size={44} agent={data.agent} />
        <View style={{ flex: 1 }}>
          <View style={styles.nameLine}>
            <Text style={[typography.headline, { color: colors.textPrimary, flexShrink: 1 }]} numberOfLines={1} maxFontSizeMultiplier={1.5}>{data.name}</Text>
            {data.agent && <AgentTag />}
          </View>
          {data.loading
            ? <View style={styles.nameLine}><ActivityIndicator size="small" color={colors.textSecondary} /><Text style={[typography.footnote, { color: colors.textSecondary }]} accessibilityLiveRegion="polite" maxFontSizeMultiplier={1.5}>{t('msg_cmd_looking_up')}</Text></View>
            : <Text style={[typography.footnote, { color: colors.textSecondary }]} maxFontSizeMultiplier={1.5}>{t('msg_cmd_checked_now')}</Text>}
        </View>
      </View>
      {row(t('msg_cmd_identifier'), (
        <View>
          <Text style={[typography.footnote, { color: colors.textPrimary, fontFamily: MONO }]} selectable maxFontSizeMultiplier={1.4}>{data.person}</Text>
          <Pressable onPress={onCopy} accessibilityRole="button" accessibilityLabel={t('msg_cmd_copy_identifier')} hitSlop={8} style={styles.copy}>
            <Ionicons name="copy-outline" size={14} color={colors.textSecondary} />
            <Text style={[typography.footnote, { color: colors.textSecondary, fontWeight: '600' }]} maxFontSizeMultiplier={1.5}>{t('msg_cmd_copy_identifier')}</Text>
          </Pressable>
        </View>
      ))}
      {!data.loading && data.certified && row(t('msg_cmd_certified'), data.certified.certifier ? `${data.certified.name} · ${t('msg_cmd_certified_by', { certifier: data.certified.certifier })}` : data.certified.name)}
      {!data.loading && !!data.chosen && row(t('msg_name_they_chose'), data.chosen)}
      {row(t('msg_cmd_contact'), data.contact ? t('msg_cmd_contact_yes') : t('msg_not_contact'))}
      {data.devices > 0 && row(t('msg_cmd_devices'), t('msg_devices_count', { count: data.devices }))}
      {!data.contact && <Button label={t('msg_add_to_contacts')} variant="secondary" size="medium" icon="person-add-outline" onPress={onAddContact} style={{ alignSelf: 'flex-start', marginTop: spacing.sm }} />}
    </LocalFrame>
  )
}

export interface StandingData {
  apps: Array<{ host: string; limit?: number }>
  /** open payment requests across every chat, newest first */
  requests: Array<{ chat: string; id: string; sats: number; to: string; memo?: string; where: string }>
  links: number
  loading: boolean
}

/** /standing: what keeps acting for you. */
export function StandingCard({ data, onDismiss }: { data: StandingData; onDismiss: () => void }) {
  const { t } = useTranslation()
  const amountText = useAmountText()
  const { colors } = useTheme()
  const head = (text: string) => <Text style={[typography.caption1, styles.sectionHead, { color: colors.textSecondary }]} accessibilityRole="header" maxFontSizeMultiplier={1.5}>{text}</Text>
  const line = (text: string, key?: string) => <Text key={key} style={[typography.subhead, { color: colors.textPrimary }]} maxFontSizeMultiplier={1.6}>{text}</Text>
  return (
    <LocalFrame title={t('msg_cmd_standing_title')} onDismiss={onDismiss}>
      {head(t('msg_cmd_standing_apps'))}
      {data.loading ? <ActivityIndicator size="small" color={colors.textSecondary} accessibilityLabel={t('msg_cmd_looking_up')} /> : data.apps.length ? data.apps.map(a => line(a.limit !== undefined ? `${a.host} · ${t('msg_cmd_standing_limit', { amount: amountText(a.limit) })}` : a.host, a.host)) : line(t('msg_cmd_standing_none_apps'))}
      {head(t('msg_cmd_standing_requests'))}
      {data.requests.length ? data.requests.map(r => (
        <Pressable key={r.id} onPress={() => router.push({ pathname: '/messages/[chat]', params: { chat: r.chat } })} accessibilityRole="button" accessibilityLabel={`${r.to}, ${amountText(r.sats)}, ${r.where}`} accessibilityHint={t('msg_open')} style={({ pressed }) => [styles.reqRow, pressed && { backgroundColor: colors.fillSecondary }]}>
          <View style={{ flex: 1 }}>
            <Text style={[typography.subhead, { color: colors.textPrimary }]} numberOfLines={1} maxFontSizeMultiplier={1.6}>{`${r.to} · ${amountText(r.sats)}`}</Text>
            <Text style={[typography.footnote, { color: colors.textSecondary }]} numberOfLines={1} maxFontSizeMultiplier={1.6}>{[r.where, r.memo].filter(Boolean).join(' · ')}</Text>
          </View>
          <Ionicons name="chevron-forward" size={16} color={colors.textTertiary} />
        </Pressable>
      )) : line(t('msg_cmd_standing_none'))}
      {head(t('msg_cmd_standing_links'))}
      {line(data.links ? t('msg_cmd_standing_count', { count: data.links }) : t('msg_cmd_standing_none'))}
      <Text style={[typography.footnote, { color: colors.textSecondary, marginTop: spacing.sm }]} maxFontSizeMultiplier={1.6}>{t('msg_cmd_standing_note')}</Text>
    </LocalFrame>
  )
}

const styles = StyleSheet.create({
  pillWrap: { gap: 4, alignItems: 'flex-start' },
  pill: { flexDirection: 'row', alignItems: 'center', gap: spacing.xs + 2, paddingVertical: 4, paddingStart: 4, paddingEnd: spacing.sm + 2, borderRadius: radii.pill, maxWidth: '100%' },
  request: { gap: spacing.xs, padding: spacing.md, borderRadius: radii.lg, borderWidth: StyleSheet.hairlineWidth, minWidth: 220 },
  requestTop: { flexDirection: 'row', alignItems: 'center', gap: spacing.sm },
  requestFoot: { flexDirection: 'row', alignItems: 'center', gap: spacing.sm, marginTop: spacing.xs, flexWrap: 'wrap' },
  status: { flexDirection: 'row', alignItems: 'center', gap: 6, paddingHorizontal: spacing.sm + 2, paddingVertical: 4, borderRadius: radii.pill },
  reqRow: { flexDirection: 'row', alignItems: 'center', gap: spacing.sm, minHeight: 44, paddingHorizontal: spacing.sm, borderRadius: radii.md },
  dot: { width: 8, height: 8, borderRadius: 4 },
  local: { gap: spacing.sm, padding: spacing.md, borderRadius: radii.lg, borderWidth: StyleSheet.hairlineWidth, borderStyle: 'dashed', marginVertical: spacing.sm },
  localHead: { flexDirection: 'row', alignItems: 'center', gap: spacing.xs },
  dismiss: { width: 44, height: 32, alignItems: 'center', justifyContent: 'center', marginEnd: -spacing.sm },
  sectionHead: { fontWeight: '700', textTransform: 'uppercase', letterSpacing: 0.4, marginTop: spacing.sm, marginBottom: 2 },
  verb: { flexDirection: 'row', alignItems: 'center', gap: spacing.sm, minHeight: 44, paddingHorizontal: spacing.sm, borderRadius: radii.md },
  whoisHead: { flexDirection: 'row', alignItems: 'center', gap: spacing.md },
  whoisRow: { flexDirection: 'row', gap: spacing.sm, paddingVertical: 2 },
  nameLine: { flexDirection: 'row', alignItems: 'center', gap: spacing.xs },
  copy: { flexDirection: 'row', alignItems: 'center', gap: 4, minHeight: 32 }
})
