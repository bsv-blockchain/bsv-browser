/**
 * The pure parts of chat commands (BRC-218) on the phone: reading a recipient without guessing,
 * fiat to satoshis at the app's rate, which argument comes next (for the composer's hint), the line
 * a chat list previews, a request's status, and what /help and /standing list. The grammar itself
 * is core/commands.ts. Tested in __tests__/messagesCommands.test.ts.
 */
import { amountText, readAmount, VERBS, type Amount, type VerbInfo } from './core/commands'
import type { InviteLink } from './core/spaces'
import { linkStatus } from './spaceModel'
import { isPatpPair } from './patpSyllables'

/** What /tip offers when no amount is typed (it is still confirmed). */
export const DEFAULT_TIP_SATS = 100

// ── Rates ───────────────────────────────────────────────────────────────────

export interface RateSource {
  satoshisPerUSD: number
  /** units of each currency per US dollar */
  usdToFiat: Record<string, number>
}

/** Satoshis in one unit of a currency, or undefined when the app has no rate for it. */
export function satsPerUnit(currency: string, rate: RateSource): number | undefined {
  if (!(rate.satoshisPerUSD > 0)) return undefined
  if (currency === 'USD') return rate.satoshisPerUSD
  const perUsd = rate.usdToFiat[currency]
  return perUsd > 0 ? rate.satoshisPerUSD / perUsd : undefined
}

/** An amount as the command line shows it: fiat carries the satoshis it was converted to ("$2.18 (1,234 sats)"). */
export const amountLine = (amount: Amount, sats: number): string =>
  'sats' in amount ? `${sats.toLocaleString('en')} sats` : `${amountText(amount)} (${sats.toLocaleString('en')} sats)`

// ── Recipients ──────────────────────────────────────────────────────────────

export interface RecipientContext {
  /** the chat's people (not you) */
  people: Array<{ person: string; name: string }>
  contacts: Array<{ identityKey: string; name?: string }>
}

const IDENTIFIER = /^0[23][0-9a-fA-F]{64}$/
const MENTION_TOKEN = /^<@(0[23][0-9a-fA-F]{64})>$/

/**
 * A recipient token to a person, or undefined. A mention picked in the composer (`<@03…>`), an
 * identifier, "@Name" or "Name" of someone in this chat, or a contact's name, each matched exactly (and only
 * when one person has that name). Never a near match (BRC-218 4.4).
 */
export function resolveRecipient(token: string, ctx: RecipientContext): string | undefined {
  const mention = MENTION_TOKEN.exec(token)
  if (mention) return mention[1].toLowerCase()
  if (IDENTIFIER.test(token)) return token.toLowerCase()
  const bare = token.replace(/^@/, '').trim().toLowerCase()
  if (!bare) return undefined
  // The people in this chat and the contacts, by exact name, with or without "@". More than one person
  // with that name (two members, or a member and a contact) is refused: it is never a guess.
  const matches = new Set<string>()
  for (const p of ctx.people) if (p.name.trim().toLowerCase() === bare) matches.add(p.person.toLowerCase())
  for (const c of ctx.contacts) if ((c.name ?? '').trim().toLowerCase() === bare) matches.add(c.identityKey.toLowerCase())
  return matches.size === 1 ? [...matches][0] : undefined
}

/** How the person appears in the command line: "@Name". */
export const recipientLabel = (name: string): string => `@${name.replace(/\s+/g, ' ').trim()}`

// ── Hints in the composer ───────────────────────────────────────────────────

/** The words of a verb's usage line after the verb: ["<recipient>", "<amount>", "[memo]"]. */
export const usageParts = (usage: string): string[] => usage.split(/\s+/).slice(1)

/**
 * Which argument the person is on, for the hint under the composer. `typedAfterVerb` is the text
 * after "/verb"; a trailing space means the word before it is done.
 */
export function nextArgument(verb: string, typedAfterVerb: string): number {
  const parts = usageParts(VERBS.find(v => v.verb === verb)?.usage ?? '')
  if (!parts.length) return -1
  const tokens = typedAfterVerb.split(/\s+/).filter(Boolean)
  const done = /\s$/.test(typedAfterVerb) || typedAfterVerb === '' ? tokens.length : Math.max(0, tokens.length - 1)
  if (verb === 'pay' || verb === 'request') {
    if (done < 1) return 0
    const read = readAmount(tokens.slice(1, done))
    return read && 'amount' in read && done >= 1 + read.used ? 2 : 1
  }
  return Math.min(done, parts.length - 1)
}

export type CommandHint =
  | { kind: 'verbs'; prefix: string }
  | { kind: 'args'; verb: string; parts: string[]; next: number }

/** What the composer shows for the text so far: the verb list while typing the verb, then the argument hint. Undefined for chat. */
export function commandHint(typed: string): CommandHint | undefined {
  if (!typed.startsWith('/') || typed.startsWith('//')) return undefined
  const m = /^\/([A-Za-z0-9-]*)$/.exec(typed)
  if (m) return { kind: 'verbs', prefix: m[1] }
  const v = /^\/([A-Za-z0-9-]+)\s([\s\S]*)$/.exec(typed)
  if (!v) return undefined
  const info = VERBS.find(x => x.verb === v[1].toLowerCase())
  if (!info || info.status !== 'run') return undefined
  const next = nextArgument(info.verb, v[2])
  return next < 0 ? undefined : { kind: 'args', verb: info.verb, parts: usageParts(info.usage), next }
}

/** Group suggestions: what works here, then everything else. */
export const splitSuggestions = (list: VerbInfo[]): { works: VerbInfo[]; rest: VerbInfo[] } => ({ works: list.filter(v => v.status === 'run'), rest: list.filter(v => v.status !== 'run') })

// ── Showing commands ────────────────────────────────────────────────────────

export type RequestStatus = 'waiting' | 'paid' | 'cancelled'
export const requestStatus = (request: { paid?: unknown; cancelled?: unknown }): RequestStatus => (request.paid ? 'paid' : request.cancelled ? 'cancelled' : 'waiting')

/** The chat list's line for a command message: the command line itself, or "Asked for …". Undefined for any other message. */
export function commandPreview(last: { kind: string; body: string; payment?: { verb?: string }; request?: { sats: number } }, asked: (sats: number) => string): string | undefined {
  if (last.kind === 'payment' && last.payment?.verb) return last.body
  if (last.kind === 'request' && last.request) return asked(last.request.sats)
  return undefined
}

// ── /help and /standing ─────────────────────────────────────────────────────

/** /help's sections, in its order. */
export function helpSections(): Array<{ id: 'run' | 'declined' | 'reserved'; verbs: VerbInfo[] }> {
  return (['run', 'declined', 'reserved'] as const).map(id => ({ id, verbs: VERBS.filter(v => v.status === id) }))
}

/** A /help topic ("pay" or "/pay") to its verb. */
export const helpTopic = (topic: string | undefined): VerbInfo | undefined => (topic ? VERBS.find(v => v.verb === topic.replace(/^\//, '').toLowerCase()) : undefined)

/** Invite links this profile made that still work. */
export const workingLinks = (links: InviteLink[] | undefined, me: string, nowIso: string): InviteLink[] => (links ?? []).filter(l => l.by === me && linkStatus(l, nowIso) === 'active')

// ── Local responses ─────────────────────────────────────────────────────────

/** How many local responses (/help, /whois, errors…) a chat keeps on screen: the newest ones. */
export const MAX_LOCAL_RESPONSES = 3

/** The list of local responses with one more, keeping only the newest `max`. */
export const pushResponse = <T,>(list: readonly T[], next: T, max = MAX_LOCAL_RESPONSES): T[] => [...list, next].slice(-max)

/** A lookup that gives up after `ms` (it rejects), so a slow network can't leave a card waiting forever. */
export const withTimeout = <T,>(work: Promise<T>, ms: number): Promise<T> =>
  new Promise((resolve, reject) => {
    const timer = setTimeout(() => reject(new Error('timeout')), ms)
    work.then(
      v => {
        clearTimeout(timer)
        resolve(v)
      },
      e => {
        clearTimeout(timer)
        reject(e)
      }
    )
  })

// ── The Pay screen ──────────────────────────────────────────────────────────

/** How long a memo the Pay screen shows ("For: …"): its payment link's note limit. */
export const PAY_NOTE_MAX = 120

/**
 * The Pay screen's route params for a command: the person and the amount, filled in. With a memo the
 * payment goes as a peerpay link carrying it as `note`, which the screen shows read-only on its review
 * ("For: …"). The card posted afterwards carries the whole memo.
 */
export function payParams(person: string, sats: number, memo?: string): Record<string, string> {
  const note = memo?.replace(/\s+/g, ' ').trim()
  if (!note) return { identityKey: person, sats: String(sats) }
  return { cell: 'pay-handle', peerpay: `peerpay:${person}?sats=${sats}&note=${encodeURIComponent(Array.from(note).slice(0, PAY_NOTE_MAX).join(''))}` }
}

// ── Payment cards others sent ───────────────────────────────────────────────

/**
 * A payment card is only its sender's word until this wallet has the payment (`payment.verified`,
 * set locally by the core). Your own cards are yours. Anything else not confirmed shows neutral, as
 * "says they paid", and never settles a request.
 */
export const paymentConfirmed = (m: { own: boolean; payment?: { verified?: boolean } }): boolean => m.own || !!m.payment?.verified

export type PaymentHead = { key: 'msg_payment_you_paid' | 'msg_payment_paid_you' | 'msg_payment_paid_other' | 'msg_payment_says_paid_you' | 'msg_payment_says_paid_third'; who: 'to' | 'from' | 'both' }

/** Which sentence heads a payment card, for you, for someone paying you or others, confirmed or not. */
export function paymentHead(m: { own: boolean; payment: { to: string; verified?: boolean } }, me: string): PaymentHead {
  const confirmed = paymentConfirmed(m)
  if (m.own) return { key: 'msg_payment_you_paid', who: 'to' }
  if (m.payment.to === me) return confirmed ? { key: 'msg_payment_paid_you', who: 'from' } : { key: 'msg_payment_says_paid_you', who: 'from' }
  return confirmed ? { key: 'msg_payment_paid_other', who: 'both' } : { key: 'msg_payment_says_paid_third', who: 'both' }
}

// ── Look-alike names ────────────────────────────────────────────────────────

const LOOKALIKE: Record<string, string> = { а: 'a', е: 'e', о: 'o', р: 'p', с: 'c', х: 'x', у: 'y', і: 'i', ј: 'j', ѕ: 's', ԁ: 'd', ɡ: 'g', ο: 'o', ν: 'v', α: 'a', ρ: 'p', τ: 't', ι: 'i', 'ⅼ': 'l', '0': 'o', '1': 'l', '|': 'l' }

/** A name as it looks: case folded, accents, spaces, hyphens and a leading "~" dropped, look-alike letters (Cyrillic "а", 0 for o, 1 for l) made the same. */
export function lookAlikeKey(name: string): string {
  const folded = name.normalize('NFKD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/^[\s~]+/, '').replace(/[\s._-]+/g, '')
  return [...folded].map(ch => LOOKALIKE[ch] ?? ch).join('')
}

/** One person's shown name, for the look-alike check. */
export interface NameEntry {
  person: string
  name: string
  /** the name they chose themselves (nobody checks it) */
  chosen: boolean
  /** a certified name (the identity overlay's) */
  certified?: boolean
  /** a name made from their identifier (nameModel.generatedName) */
  generated?: boolean
}

/**
 * People whose shown name should carry their identifier excerpt, so a copy can't pass for the original:
 * - a self-chosen name that looks like someone else's shown name (a contact's, another member's, yours);
 * - a chosen or certified name that looks like the generated name of anyone known (`generatedOfKnown`:
 *   members, people knocking or asking, contacts, you), or that has the shape of a generated name
 *   (two @p words), so nobody can borrow the look of a name the app makes;
 * - a generated name two people in view share (rare: there are 2^32), on both.
 * Your own contact names (neither chosen nor certified) are never marked.
 */
export function nameCollisions(entries: NameEntry[], generatedOfKnown: Array<{ person: string; name: string }> = []): Set<string> {
  const byKey = new Map<string, Set<string>>()
  const generatedByKey = new Map<string, Set<string>>()
  for (const e of entries) {
    const key = lookAlikeKey(e.name)
    if (!key) continue
    const map = e.generated ? generatedByKey : byKey
    if (!map.has(key)) map.set(key, new Set())
    map.get(key)!.add(e.person)
  }
  const madeKeys = new Set(generatedOfKnown.map(g => lookAlikeKey(g.name)).filter(Boolean))
  const clashing = new Set<string>()
  for (const e of entries) {
    const key = lookAlikeKey(e.name)
    if (!key) continue
    if (e.generated) {
      if ((generatedByKey.get(key)?.size ?? 0) > 1) clashing.add(e.person)
      continue
    }
    if (e.chosen && (byKey.get(key)?.size ?? 0) > 1) clashing.add(e.person)
    if ((e.chosen || e.certified) && (madeKeys.has(key) || isPatpPair(key))) clashing.add(e.person)
  }
  return clashing
}
