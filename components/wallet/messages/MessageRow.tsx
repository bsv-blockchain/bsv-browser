/**
 * One message in a conversation. DMs draw bubbles (yours dark, theirs light); channels and threads
 * draw flat lines, a face and name above the text, as Slack does. Either way: the formatted text
 * (RichText), a quoted reply from before threads, a payment card, an agent's question card
 * (AskCard), reactions, the replies line ("3 replies", faces, last reply) under a message with a
 * thread, and "replied to a thread" over a reply that was also sent to the chat. Everything a row shows is worked out once into a RowItem,
 * so a row redraws only when its own fields change.
 */
import React from 'react'
import { Pressable, StyleSheet, Text, View } from 'react-native'
import { Ionicons } from '@expo/vector-icons'
import { useTranslation } from 'react-i18next'
import { useTheme } from '@bsv/expo-wallet-toolbox/core/theme/ThemeContext'
import { spacing, typography } from '@bsv/expo-wallet-toolbox/core/theme/tokens'
import { AgentTag, Avatar, personAccent } from './Avatars'
import { ReactionPills } from './Reactions'
import { RichText, richTone } from './RichText'
import { messageLinks } from './spaceModel'
import { useAmountText } from './useAmountText'
import { hostOf } from '@/utils/generalHelpers'
import { CommandPill, RequestCard } from './CommandCards'
import { AskCard } from './AskCard'
import { showsAskCard } from './askModel'
import type { AskChoice, ChatMessage } from './core/messenger'

export interface RowItem {
  id: string
  m: ChatMessage
  newDay: boolean
  first: boolean
  last: boolean
  day: string
  time: string
  sender: string
  /** the sender's name is made from their identifier (drawn in the secondary colour) */
  senderGenerated?: boolean
  avatar?: string
  quoteName?: string
  quoteBody?: string
  /** who wrote the quoted message (its bar takes their sigil hue) */
  quotePerson?: string
  payHead?: string
  /** replies under this message (0: none) */
  replyCount: number
  replyUnread: number
  /** the people who replied, most recent first, comma separated (a string so rows compare cheaply) */
  replyFaces: string
  replyLast: string
  /** an also-sent reply: the message its thread is under, for "replied to a thread: …" */
  alsoThread: boolean
  alsoExcerpt?: string
  /** who wrote the message the thread is under (the line's bar takes their sigil hue) */
  alsoPerson?: string
  /** a payment card nobody has confirmed (the wallet hasn't found the payment): shown neutral */
  unconfirmed: boolean
  /** and the wallet has no way to check it (remote storage): said so, not "yet" */
  cantCheck?: boolean
  /** a payment's recipient, or a request's payer: name and face */
  toName?: string
  toAvatar?: string
  /** the sender is an agent */
  agent: boolean
  /** who pinned it (a name), when it is pinned */
  pinnedBy?: string
}

export const sameItem = (a: RowProps, b: RowProps): boolean => {
  if (a.variant !== b.variant || a.group !== b.group || a.me !== b.me || a.nameOf !== b.nameOf || a.inThread !== b.inThread || a.onActions !== b.onActions || a.onOpenThread !== b.onOpenThread || a.onToggle !== b.onToggle || a.onWho !== b.onWho || a.onAdd !== b.onAdd || a.onLink !== b.onLink || a.onPayRequest !== b.onPayRequest || a.onCancelRequest !== b.onCancelRequest || a.avatarOf !== b.avatarOf || a.askChat !== b.askChat || a.onAsk !== b.onAsk || a.onPerson !== b.onPerson) return false
  const x = a.item as unknown as Record<string, unknown>
  const y = b.item as unknown as Record<string, unknown>
  return Object.keys(x).every(k => x[k] === y[k])
}

export interface RowProps {
  item: RowItem
  variant: 'bubble' | 'flat'
  /** show who sent each message (a channel, a group) */
  group: boolean
  me: string
  /** a thread's own screen: no replies line */
  inThread?: boolean
  nameOf: (key: string) => string
  avatarOf: (key: string) => string | undefined
  onActions: (m: ChatMessage) => void
  onOpenThread: (m: ChatMessage) => void
  onToggle: (id: string, emoji: string) => void
  onWho: (emoji: string, people: string[]) => void
  onAdd: (id: string) => void
  onLink: (href: string) => void
  onPayRequest: (m: ChatMessage) => void
  onCancelRequest: (m: ChatMessage) => void
  /** a one-to-one DM: an agent's question shows as a card (askModel.ts) */
  askChat?: boolean
  /** answers a question card; without it the card has no buttons */
  onAsk?: (m: ChatMessage, choice: AskChoice) => Promise<void>
  /** a tap on the sender's name or face: who they are (PersonSheet) */
  onPerson?: (person: string) => void
}

export const MessageRow = React.memo(function MessageRow(props: RowProps) {
  const { item, variant, group, me, inThread, nameOf, avatarOf, onActions, onOpenThread, onToggle, onWho, onAdd, onLink, onPayRequest, onCancelRequest, askChat, onAsk, onPerson } = props
  const { t } = useTranslation()
  const { colors, isDark } = useTheme()
  const amountText = useAmountText()
  const { m, first, last, newDay } = item
  const own = m.own
  const flat = variant === 'flat'
  // an agent's question in your DM with it: the card, instead of the text and its answer instructions
  const ask = showsAskCard(m, { oneToOne: !!askChat, agent: item.agent })
  const card = m.kind === 'payment' || m.kind === 'request' || ask
  const inverted = !flat && own && !card
  const fg = card ? colors.textPrimary : inverted ? colors.background : colors.textPrimary
  const tone = richTone(colors, inverted)
  // A quote's bar is the quoted person's sigil hue (on your own dark or light bubble, the other theme's tone)
  const accent = (person: string | undefined) => (person ? personAccent(person, inverted ? !isDark : isDark) : fg)
  const senderColour = item.senderGenerated ? colors.textSecondary : colors.textPrimary
  // the sender's name and face open who they are; holding them still opens the message's actions
  const aboutSender = !own && onPerson ? () => onPerson(m.person) : undefined
  const deleted = !!m.deleted
  const text = deleted ? t('msg_deleted') : m.body || t('msg_unsupported')
  const senderName = own ? t('msg_you') : item.agent ? t('msg_agent_label', { name: item.sender }) : item.sender
  const reactions = m.reactions ?? {}
  const reactionList = Object.entries(reactions)
  const replies = !inThread && item.replyCount > 0
  const speak = (shown: string) => [
    senderName,
    item.pinnedBy ? t('msg_pinned_by', { name: item.pinnedBy }) : '',
    item.alsoThread ? (item.alsoExcerpt ? t('msg_replied_thread_excerpt', { excerpt: item.alsoExcerpt }) : t('msg_replied_thread')) : '',
    item.quoteName ? `${t('msg_replying_to', { name: item.quoteName })}: ${item.quoteBody}` : '',
    shown,
    m.edited && !deleted ? t('msg_edited') : '',
    m.failed ? t('msg_not_delivered') : item.time,
    reactionList.map(([emoji, people]) => `${emoji} ${people.length}`).join(', '),
    replies ? (item.replyCount === 1 ? t('msg_one_reply') : t('msg_replies', { count: item.replyCount })) : ''
  ].filter(Boolean).join('. ')
  const spoken = speak(m.kind === 'payment' && m.payment ? `${item.payHead}, ${amountText(m.payment.sats)}` : text)

  // The row is one thing to a screen reader, so what can be done inside it (open a thread, a link, react, pay or
  // cancel a request) is offered as actions on it instead of as buttons it can't reach.
  const links = React.useMemo(() => (m.markdown && !deleted ? messageLinks(m.markdown) : []), [m.markdown, deleted])
  const requestOpen = m.kind === 'request' && !!m.request && !m.request.paid && !m.request.cancelled
  const a11yActions = [
    { name: 'actions', label: t('msg_message_actions') },
    ...(aboutSender && (flat || group) ? [{ name: 'person', label: `${t('msg_cmd_whois_title')}: ${item.sender}` }] : []),
    ...(replies || item.alsoThread ? [{ name: 'thread', label: t('msg_view_thread') }] : []),
    ...links.map((href, i) => ({ name: `link:${i}`, label: `${t('msg_open_link')}: ${hostOf(href) || href}` })),
    ...(deleted ? [] : reactionList.slice(0, 8).map(([emoji, people]) => ({ name: `react:${emoji}`, label: t('msg_reaction_label', { emoji, count: people.length }) }))),
    ...(requestOpen && m.request!.to === me ? [{ name: 'pay-request', label: t('msg_pay') }] : []),
    ...(requestOpen && m.own && !m.sending && !m.failed ? [{ name: 'cancel-request', label: t('msg_cmd_cancel_request') }] : [])
  ]
  const onA11yAction = (e: { nativeEvent: { actionName: string } }) => {
    const name = e.nativeEvent.actionName
    if (name === 'thread') onOpenThread(m)
    else if (name === 'person') aboutSender?.()
    else if (name.startsWith('link:')) onLink(links[Number(name.slice(5))])
    else if (name.startsWith('react:')) onToggle(m.id, name.slice(6))
    else if (name === 'pay-request') onPayRequest(m)
    else if (name === 'cancel-request') onCancelRequest(m)
    else onActions(m)
  }

  const body = (
    <>
      {item.pinnedBy && (
        <View style={styles.pinned} importantForAccessibility="no-hide-descendants">
          <Ionicons name="pin" size={12} color={inverted ? fg : colors.textSecondary} />
          <Text style={[typography.footnote, { color: inverted ? fg : colors.textSecondary }]} numberOfLines={1} maxFontSizeMultiplier={1.6}>{t('msg_pinned_by', { name: item.pinnedBy })}</Text>
        </View>
      )}
      {item.alsoThread && (
        <View style={[styles.alsoLine, { borderStartColor: accent(item.alsoPerson) }]}>
          <Text style={[typography.footnote, { color: inverted ? fg : colors.textSecondary }]} numberOfLines={1} maxFontSizeMultiplier={1.6}>
            {item.alsoExcerpt ? t('msg_replied_thread_excerpt', { excerpt: item.alsoExcerpt }) : t('msg_replied_thread')}
          </Text>
        </View>
      )}
      {item.quoteName !== undefined && (
        <View style={[styles.quote, { borderStartColor: accent(item.quotePerson) }]}>
          <Text style={[typography.footnote, { color: fg, fontWeight: '700' }]} maxFontSizeMultiplier={1.6}>{item.quoteName}</Text>
          <Text style={[typography.footnote, { color: fg, opacity: 0.8 }]} numberOfLines={2} maxFontSizeMultiplier={1.6}>{item.quoteBody}</Text>
        </View>
      )}
      {deleted ? (
        <Text style={[typography.body, { color: inverted ? fg : colors.textSecondary, fontStyle: 'italic' }]} maxFontSizeMultiplier={1.8}>{text}</Text>
      ) : ask ? (
        <AskCard m={m} me={me} name={item.sender} nameOf={nameOf} tone={tone} onLink={onLink} onLongPress={() => onActions(m)} onAsk={onAsk} framed={flat} spoken={speak} accessibilityHint={t('msg_hold_hint')} accessibilityActions={a11yActions} onAccessibilityAction={onA11yAction} />
      ) : m.kind === 'request' && m.request ? (
        <RequestCard m={m} me={me} askedName={item.toName ?? ''} avatar={item.toAvatar} onPay={onPayRequest} onCancel={onCancelRequest} />
      ) : m.kind === 'payment' && m.payment ? (
        <>
          {m.payment.verb ? (
            <CommandPill payment={m.payment} toName={item.toName ?? ''} toAvatar={item.toAvatar} me={me} unconfirmed={item.unconfirmed} />
          ) : (
            <>
              <Text style={[typography.footnote, { color: colors.textSecondary, fontWeight: '600' }]} maxFontSizeMultiplier={1.6}>{item.payHead}</Text>
              {!item.unconfirmed && <Text style={[typography.title2, { color: colors.textPrimary, fontVariant: ['tabular-nums'] }]} maxFontSizeMultiplier={1.4}>{amountText(m.payment.sats)}</Text>}
            </>
          )}
          {item.unconfirmed && <Text style={[typography.footnote, { color: colors.textTertiary, marginTop: 2 }]} maxFontSizeMultiplier={1.6}>{item.cantCheck ? t('msg_payment_cant_check') : t('msg_payment_unconfirmed')}</Text>}
        </>
      ) : m.markdown ? (
        <RichText source={m.markdown} tone={tone} nameOf={nameOf} me={me} onLink={onLink} onLongPress={() => onActions(m)} />
      ) : (
        <Text style={[typography.body, { color: fg }]} maxFontSizeMultiplier={1.8}>{text}</Text>
      )}
      {!!m.edited && !deleted && <Text style={[typography.caption1, { color: inverted ? fg : colors.textSecondary, opacity: 0.8 }]} importantForAccessibility="no" maxFontSizeMultiplier={1.6}>{t('msg_edited')}</Text>}
    </>
  )

  const reactionsRow = !deleted && reactionList.length > 0 && (
    <ReactionPills reactions={reactions} me={me} onToggle={emoji => onToggle(m.id, emoji)} onWho={emoji => onWho(emoji, reactions[emoji] ?? [])} onAdd={() => onAdd(m.id)} />
  )
  const repliesRow = replies && (
    <Pressable onPress={() => onOpenThread(m)} accessibilityRole="button" accessibilityLabel={`${item.replyCount === 1 ? t('msg_one_reply') : t('msg_replies', { count: item.replyCount })}. ${t('msg_last_reply', { time: item.replyLast })}`} accessibilityHint={t('msg_view_thread')} style={({ pressed }) => [styles.replies, pressed && { backgroundColor: colors.fillTertiary }]}>
      <View style={styles.faces} importantForAccessibility="no-hide-descendants">
        {item.replyFaces.split(',').slice(0, 3).map((p, i) => (
          <View key={p} style={[styles.face, { backgroundColor: colors.background, marginStart: i ? -6 : 0 }]}><Avatar person={p} me={me} avatarUrl={avatarOf(p)} size={20} /></View>
        ))}
      </View>
      <Text style={[typography.footnote, { color: colors.info, fontWeight: '700' }]} maxFontSizeMultiplier={1.6}>{item.replyCount === 1 ? t('msg_one_reply') : t('msg_replies', { count: item.replyCount })}</Text>
      <Text style={[typography.footnote, { color: colors.textSecondary, flexShrink: 1 }]} numberOfLines={1} maxFontSizeMultiplier={1.6}>{t('msg_last_reply', { time: item.replyLast })}</Text>
      {item.replyUnread > 0 && <View style={[styles.dot, { backgroundColor: colors.info }]} />}
    </Pressable>
  )
  // A question card's buttons must stay reachable: its text carries the row's description and actions
  // (AskCard), and the row is not one element to a screen reader.
  const rowA11y = ask
    ? { accessible: false }
    : { accessibilityLabel: spoken, accessibilityHint: t('msg_hold_hint'), accessibilityActions: a11yActions, onAccessibilityAction: onA11yAction }
  const dayHead = newDay && <Text style={[typography.footnote, styles.day, { color: colors.textSecondary }]} accessibilityRole="header" maxFontSizeMultiplier={1.6}>{item.day}</Text>

  if (flat) {
    return (
      <View>
        {dayHead}
        <Pressable onPress={item.alsoThread ? () => onOpenThread(m) : undefined} onLongPress={() => onActions(m)} delayLongPress={350} {...rowA11y} style={[styles.flatRow, { marginTop: first ? spacing.md : 2 }]}>
          <View style={{ width: 36 }}>{first && <Pressable onPress={aboutSender} onLongPress={() => onActions(m)} delayLongPress={350} disabled={!aboutSender} importantForAccessibility="no-hide-descendants" accessibilityElementsHidden><Avatar person={m.person} me={me} avatarUrl={item.avatar} size={36} agent={item.agent} /></Pressable>}</View>
          <View style={{ flex: 1, minWidth: 0 }}>
            {first && (
              <View style={styles.flatHead} importantForAccessibility="no-hide-descendants" accessibilityElementsHidden>
                <Text onPress={aboutSender} onLongPress={aboutSender ? () => onActions(m) : undefined} suppressHighlighting style={[typography.headline, { color: own ? colors.textPrimary : senderColour, flexShrink: 1 }]} numberOfLines={1} maxFontSizeMultiplier={1.6}>{own ? t('msg_you') : item.sender}</Text>
                {item.agent && <AgentTag />}
                <Text style={[typography.footnote, { color: m.failed ? colors.warning : colors.textSecondary }]} maxFontSizeMultiplier={1.6}>{m.failed ? t('msg_not_delivered') : item.time}</Text>
              </View>
            )}
            {body}
            {reactionsRow}
            {repliesRow}
          </View>
        </Pressable>
      </View>
    )
  }

  const bubbleBg = card ? colors.surfaceRaised : own ? colors.textPrimary : colors.fillSecondary
  return (
    <View>
      {dayHead}
      <View style={[styles.line, { justifyContent: own ? 'flex-end' : 'flex-start', marginTop: first ? spacing.md : 2 }]}>
        {!own && group && <View style={{ width: 28 }}>{last && <Pressable onPress={aboutSender} onLongPress={() => onActions(m)} delayLongPress={350} disabled={!aboutSender} importantForAccessibility="no-hide-descendants" accessibilityElementsHidden><Avatar person={m.person} avatarUrl={item.avatar} size={28} agent={item.agent} /></Pressable>}</View>}
        <View style={{ maxWidth: '78%', alignItems: own ? 'flex-end' : 'flex-start' }}>
          {first && !own && group && (
            <View style={styles.senderLine} importantForAccessibility="no-hide-descendants" accessibilityElementsHidden>
              <Text onPress={aboutSender} onLongPress={aboutSender ? () => onActions(m) : undefined} suppressHighlighting style={[typography.footnote, { color: colors.textSecondary, fontWeight: item.senderGenerated ? '400' : '600' }]} maxFontSizeMultiplier={1.6}>{item.sender}</Text>
              {item.agent && <AgentTag />}
            </View>
          )}
          <Pressable
            onPress={item.alsoThread ? () => onOpenThread(m) : undefined}
            onLongPress={() => onActions(m)}
            delayLongPress={350}
            {...rowA11y}
            style={[styles.bubble, { backgroundColor: bubbleBg, borderBottomRightRadius: own && !last ? 6 : 20, borderBottomLeftRadius: !own && !last ? 6 : 20 }, m.kind === 'payment' && { borderWidth: 1, borderColor: item.unconfirmed ? colors.separator : colors.successStrong }, ask && { borderWidth: StyleSheet.hairlineWidth, borderColor: colors.separator }]}
          >
            {body}
          </Pressable>
          {reactionsRow}
          {repliesRow}
          {last && <Text style={[styles.time, { color: m.failed ? colors.warning : colors.textSecondary }]} importantForAccessibility="no" maxFontSizeMultiplier={1.6}>{m.failed ? t('msg_not_delivered') : item.time}</Text>}
        </View>
      </View>
    </View>
  )
}, sameItem as unknown as (a: Readonly<RowProps>, b: Readonly<RowProps>) => boolean)

const styles = StyleSheet.create({
  day: { textAlign: 'center', marginVertical: spacing.md, fontWeight: '600' },
  line: { flexDirection: 'row', alignItems: 'flex-end', gap: spacing.sm },
  bubble: { paddingHorizontal: 14, paddingVertical: 9, borderRadius: 20 },
  quote: { borderStartWidth: 2, paddingStart: spacing.sm, marginBottom: 6, opacity: 0.85 },
  alsoLine: { borderStartWidth: 2, paddingStart: spacing.sm, marginBottom: 2 },
  time: { fontSize: 11, marginTop: 2, marginHorizontal: spacing.sm },
  flatRow: { flexDirection: 'row', gap: spacing.md, paddingVertical: 2 },
  flatHead: { flexDirection: 'row', alignItems: 'baseline', gap: spacing.sm },
  pinned: { flexDirection: 'row', alignItems: 'center', gap: 4, marginBottom: 2 },
  senderLine: { flexDirection: 'row', alignItems: 'center', gap: 6, marginStart: spacing.md, marginBottom: 2 },
  replies: { flexDirection: 'row', alignItems: 'center', gap: spacing.sm, minHeight: 36, alignSelf: 'flex-start', paddingEnd: spacing.sm, borderRadius: 10, marginTop: 2 },
  faces: { flexDirection: 'row' },
  face: { borderRadius: 12, padding: 1 },
  dot: { width: 8, height: 8, borderRadius: 4 }
})
