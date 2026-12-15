/**
 * Turns a conversation's messages into the rows its list draws (oldest first): day headings,
 * grouping by sender, quoted replies, payment headings, the replies line under a message with a
 * thread, and "replied to a thread" over an also-sent reply. Pure: the screen passes in names,
 * the translator and `threadInfo` (a sync lookup), so nothing here waits on anything.
 */
import { plain } from './core/format'
import type { Pin } from './core/spaces'
import { paymentConfirmed, paymentHead } from './commandModel'
import { relativeTime } from '@/utils/relativeTime'
import { formatAmount } from '@bsv/expo-wallet-toolbox/core/amountFormatHelpers'
import type { ChatMessage } from './core/messenger'
import type { RowItem } from './MessageRow'
import type { NameKind } from './nameModel'

const GROUP_GAP_MS = 5 * 60_000

/**
 * Formatters made once per language: each toLocale…String call builds one (through ICU on Android),
 * and the rows are worked out again whenever the chat changes.
 */
const formats = new Map<string, { day: Intl.DateTimeFormat; time: Intl.DateTimeFormat; short: Intl.DateTimeFormat }>()
function formatsFor(locale: string) {
  let f = formats.get(locale)
  if (!f) {
    f = {
      day: new Intl.DateTimeFormat(locale, { weekday: 'long', day: 'numeric', month: 'long' }),
      time: new Intl.DateTimeFormat(locale, { hour: 'numeric', minute: '2-digit' }),
      short: new Intl.DateTimeFormat(locale, { day: 'numeric', month: 'short' })
    }
    formats.set(locale, f)
  }
  return f
}
/** As toLocale…String gives it: "Invalid Date" for a bad date, where format() would throw. */
const formatWith = (format: Intl.DateTimeFormat, date: Date): string => (Number.isNaN(date.getTime()) ? 'Invalid Date' : format.format(date))

export interface RowOptions {
  me: string
  locale: string
  nameOf: (key: string) => string
  /** which kind of name each person has (a generated one is drawn quieter) */
  kindOf?: (key: string) => NameKind
  avatarOf: (key: string) => string | undefined
  t: (key: string, options?: Record<string, unknown>) => string
  /** the replies under a message, when the list shows them */
  threadInfo?: (id: string) => { count: number; unread: number; persons: string[]; lastAt?: string }
  now?: number
  /** a thread's own screen: replies are all in a thread, so none is marked "replied to a thread" */
  inThread?: boolean
  /** whether a person is an agent */
  isAgent?: (person: string) => boolean
  /** a satoshi amount in the person's display unit */
  amountText?: (sats: number) => string
  /** the chat's pins */
  pins?: Pin[]
  /** whether the wallet can check payment cards at all (false: remote storage, nothing is ever confirmed) */
  checkable?: boolean
}

const excerptOf = (m: ChatMessage, nameOf: (k: string) => string): string => {
  const text = (m.markdown ? plain(m.markdown, who => nameOf(who)) : m.body).replace(/\s+/g, ' ').trim()
  return text.length > 60 ? `${text.slice(0, 59)}…` : text
}

/** The sentence over a payment card: who paid whom, "says they paid" while the wallet hasn't confirmed it. */
function payHeadOf(m: ChatMessage, o: RowOptions): string {
  const { nameOf, t, me } = o
  const head = paymentHead({ own: m.own, payment: m.payment! }, me)
  const amount = (o.amountText ?? (n => formatAmount(n, 'BSV', 0, { abbreviate: true })))(m.payment!.sats)
  // "You paid {{name}}" names the recipient; the others name the sender
  return t(head.key, { name: nameOf(head.key === 'msg_payment_you_paid' ? m.payment!.to : m.person), to: nameOf(m.payment!.to), amount })
}

export function buildRows(messages: ChatMessage[], o: RowOptions): RowItem[] {
  const { me, locale, nameOf, avatarOf, t } = o
  const byId = new Map(messages.map(m => [m.id, m]))
  const threaded = (m: ChatMessage) => !o.inThread && !!m.thread
  const f = formatsFor(locale)
  // One label per calendar day, not one formatting per message.
  const named = new Map<number, string>()
  const days = messages.map(m => {
    const d = new Date(m.at)
    const key = (d.getFullYear() * 16 + d.getMonth()) * 32 + d.getDate()
    let label = named.get(key)
    if (label === undefined) named.set(key, (label = formatWith(f.day, d)))
    return label
  })
  // Whether a sender is an agent, once per person (it reads their devices).
  const agents = new Map<string, boolean>()
  const agentOf = (person: string): boolean => {
    let agent = agents.get(person)
    if (agent === undefined) agents.set(person, (agent = person !== o.me && !!o.isAgent?.(person)))
    return agent
  }
  return messages.map((m, i): RowItem => {
    const prev = messages[i - 1]
    const next = messages[i + 1]
    const newDay = !prev || days[i - 1] !== days[i]
    const quoted = m.replyTo ? byId.get(m.replyTo) : undefined
    const info = o.threadInfo?.(m.id)
    const count = info?.count ?? 0
    const parent = threaded(m) && m.alsoChat ? byId.get(m.thread!) : undefined
    const lastAt = info?.lastAt
    const pin = o.pins?.find(p => p.id === m.id)
    return {
      id: m.id,
      m,
      newDay,
      // a reply also sent to the chat starts its own group: it has its own "replied to a thread" line
      first: newDay || prev.person !== m.person || Date.parse(m.at) - Date.parse(prev.at) > GROUP_GAP_MS || threaded(m) || threaded(prev),
      last: !next || next.person !== m.person || Date.parse(next.at) - Date.parse(m.at) > GROUP_GAP_MS || days[i + 1] !== days[i] || threaded(m) || threaded(next),
      day: days[i],
      time: formatWith(f.time, new Date(m.at)),
      sender: nameOf(m.person),
      senderGenerated: !m.own && o.kindOf?.(m.person) === 'generated',
      avatar: avatarOf(m.person),
      quoteName: quoted ? (quoted.own ? t('msg_you') : nameOf(quoted.person)) : undefined,
      quoteBody: quoted ? (quoted.markdown ? plain(quoted.markdown, who => nameOf(who)) : quoted.body) : undefined,
      quotePerson: quoted?.person,
      payHead: m.kind === 'payment' && m.payment ? payHeadOf(m, o) : undefined,
      unconfirmed: m.kind === 'payment' && !paymentConfirmed(m),
      cantCheck: m.kind === 'payment' && !paymentConfirmed(m) && o.checkable === false,
      toName: m.payment ? nameOf(m.payment.to) : m.request ? nameOf(m.request.to) : undefined,
      toAvatar: m.payment ? avatarOf(m.payment.to) : m.request ? avatarOf(m.request.to) : undefined,
      replyCount: count,
      replyUnread: info?.unread ?? 0,
      replyFaces: (info?.persons ?? []).join(','),
      // Without relative-time support (Hermes on Android): today's time, else the date.
      replyLast: lastAt ? (relativeTime(Date.parse(lastAt), locale, o.now) ?? formatWith(new Date(lastAt).toDateString() === new Date(o.now ?? Date.now()).toDateString() ? f.time : f.short, new Date(lastAt))) : '',
      agent: agentOf(m.person),
      pinnedBy: pin ? (pin.by === me ? t('msg_you') : nameOf(pin.by)) : undefined,
      alsoThread: threaded(m) && !!m.alsoChat,
      alsoExcerpt: parent ? excerptOf(parent, nameOf) : undefined,
      alsoPerson: parent?.person
    }
  })
}
