/**
 * Question cards (an agent asking its owner, AskCard in core/messenger.ts): when a message is drawn as
 * a card, what the card says and which buttons it offers. Pure, so the screens and the tests share it.
 * The buttons send what a person would: a ✅ or ❌ reaction on the question, or "always" as a reply in
 * its thread. The labels are the app's own, per kind, never the sender's (docs/messages-channels.md,
 * "Shown types"). The same rules as desktop's card.
 */
import { timeUntil } from '@/utils/relativeTime'
import type { AskChoice, ChatMessage, Messenger } from './core/messenger'

export const ASK_YES = '✅'
export const ASK_NO = '❌'

/** A one-to-one DM: not a group, a channel or a workspace. Only there is a question drawn as a card. */
export const isOneToOne = (chat: { kind?: string; others: string[]; name?: string }): boolean => (chat.kind ?? 'dm') === 'dm' && chat.others.length === 1 && !chat.name

/**
 * Whether a message is drawn as a question card: it carries one, someone else sent it, it's in a
 * one-to-one DM and its sender is an agent. Anything else shows as its plain text.
 */
export const showsAskCard = (m: Pick<ChatMessage, 'ask' | 'own' | 'deleted' | 'kind'>, where: { oneToOne: boolean; agent: boolean }): boolean =>
  !!m.ask && !m.own && !m.deleted && m.kind === 'text' && where.oneToOne && where.agent

/** What the card shows of the text: its first `lines` lines (the rest say how to answer without the card). */
export const askSource = (m: Pick<ChatMessage, 'ask' | 'markdown' | 'body'>): string =>
  (m.markdown ?? m.body).split('\n').slice(0, m.ask?.lines ?? 0).join('\n')

export interface AskButton {
  choice: AskChoice
  /** the translation key of its label */
  label: string
  primary: boolean
  /** asks "Allow commands like this from now on?" first */
  confirm: boolean
}

/** Every button a kind can have, in order; a card shows those its `choices` allow. */
const BUTTONS: Record<string, AskButton[]> = {
  pairing: [
    { choice: 'once', label: 'msg_ask_allow', primary: true, confirm: false },
    { choice: 'deny', label: 'msg_ask_turn_away', primary: false, confirm: false }
  ],
  payment: [
    { choice: 'once', label: 'msg_ask_let_pay', primary: true, confirm: false },
    { choice: 'deny', label: 'msg_ask_dont_pay', primary: false, confirm: false }
  ],
  policy: [
    { choice: 'once', label: 'msg_ask_raise_limits', primary: false, confirm: false },
    { choice: 'deny', label: 'msg_ask_keep_limits', primary: false, confirm: false }
  ],
  exec: [
    { choice: 'once', label: 'msg_ask_allow_once', primary: false, confirm: false },
    { choice: 'always', label: 'msg_ask_always_allow', primary: false, confirm: true },
    { choice: 'deny', label: 'msg_ask_deny', primary: false, confirm: false }
  ]
}

/**
 * - pending: nothing sent yet, the buttons show
 * - sent: you reacted ✅ or ❌ (or just pressed a button), waiting for the agent to say how it went
 * - approved, approved_always, denied, withdrawn: as the agent said (`answered`)
 * - expired: as the agent said, or past `expires` with no answer
 */
export type AskStatus = 'pending' | 'sent' | 'approved' | 'approved_always' | 'denied' | 'expired' | 'withdrawn'

export interface AskView {
  status: AskStatus
  /** what can still be pressed (pending or sent; empty once decided or expired) */
  buttons: AskButton[]
  /** only Deny: the text is too long to show, so it can only be denied */
  denyOnly: boolean
  expiresAt: number
}

const reacted = (m: Pick<ChatMessage, 'reactions'>, me: string, emoji: string): boolean => !!me && !!m.reactions?.[emoji]?.includes(me)

/**
 * The card's state and buttons at `nowMs`. `pressed`: a button was pressed here and its answer sent
 * (a thread reply leaves no reaction to tell by). Undefined for a message without a card.
 */
export function askView(m: Pick<ChatMessage, 'ask' | 'reactions'>, me: string, nowMs: number, opts: { pressed?: boolean } = {}): AskView | undefined {
  const ask = m.ask
  if (!ask) return undefined
  const expiresAt = Date.parse(ask.expires)
  const choices = new Set(ask.choices)
  const all = (BUTTONS[ask.kind] ?? []).filter(b => choices.has(b.choice))
  const denyOnly = all.length > 0 && all.every(b => b.choice === 'deny')
  const decided = (status: AskStatus): AskView => ({ status, buttons: [], denyOnly, expiresAt })
  if (ask.answered) {
    const { state, choice } = ask.answered
    return decided(state === 'approved' ? (choice === 'always' ? 'approved_always' : 'approved') : state)
  }
  if (!(nowMs < expiresAt)) return decided('expired')
  const sent = !!opts.pressed || reacted(m, me, ASK_YES) || reacted(m, me, ASK_NO)
  return { status: sent ? 'sent' : 'pending', buttons: all, denyOnly, expiresAt }
}

/** The reactions to toggle, in order, for a ✅ or ❌ answer: the other one of yours comes off first. Empty for "always" (a thread reply). */
export function askReactions(m: Pick<ChatMessage, 'reactions'>, me: string, choice: AskChoice): string[] {
  // "always" is a thread reply; a ❌ left on the question would still read as no, so it comes off.
  if (choice === 'always') return reacted(m, me, ASK_NO) ? [ASK_NO] : []
  const [take, other] = choice === 'once' ? [ASK_YES, ASK_NO] : [ASK_NO, ASK_YES]
  return [...(reacted(m, me, other) ? [other] : []), ...(reacted(m, me, take) ? [] : [take])]
}

/** The thread reply that answers "always" (the agent reads exactly this). */
export const ASK_ALWAYS_REPLY = 'always'

/** Sends an answer as a person would (the messenger's own react and send): the reactions, or the thread reply "always". */
export async function sendAskAnswer(messenger: Pick<Messenger, 'react' | 'send'>, chat: string, m: Pick<ChatMessage, 'id' | 'reactions'>, me: string, choice: AskChoice): Promise<void> {
  if (choice === 'always') {
    await messenger.send(chat, ASK_ALWAYS_REPLY, { thread: m.id })
    return
  }
  for (const emoji of askReactions(m, me, choice)) await messenger.react(chat, m.id, emoji)
}

/** The translation key of the quiet line under the text, for a state other than pending (which says when it expires). */
export const askStatusKey = (status: Exclude<AskStatus, 'pending'>): string =>
  ({ sent: 'msg_ask_sent', approved: 'msg_ask_allowed', approved_always: 'msg_ask_allowed_always', denied: 'msg_ask_declined', expired: 'msg_ask_expired', withdrawn: 'msg_ask_withdrawn' })[status]

/**
 * When a question expires, for "Expires {{when}}": "in 72 hours" where the runtime has relative
 * time (not Hermes on every Android), else the date and time it expires.
 */
export function expiresWhen(expiresAt: number, locale: string, nowMs: number): string {
  const relative = timeUntil(expiresAt, locale, nowMs)
  if (relative) return relative
  try {
    return new Intl.DateTimeFormat(locale, { day: 'numeric', month: 'short', hour: 'numeric', minute: '2-digit' }).format(new Date(expiresAt))
  } catch {
    return new Date(expiresAt).toLocaleString()
  }
}
