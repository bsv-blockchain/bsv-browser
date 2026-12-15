/**
 * Chat commands (BRC-218, "Chat-Native Command Grammar for the Metanet"), shared by the desktop
 * and phone apps.
 *
 * BSV Browser runs a small, useful set: /help, /pay, /request, /cancel, /tip, /whois and
 * /standing. Every other global verb is still recognised, and reported as not available here
 * (declined) or as reserved, never given another meaning (sections 2.5, 5, 6 and 7).
 *
 * Rules this module keeps:
 * - Only what this profile typed in its own composer is parsed (section 2.4). Nothing received
 *   (message text, names, memos) ever goes through here.
 * - Parsing has no side effects (2.6). The apps confirm anything that moves money (4.1) through
 *   the wallet's own payment screens; /help, /whois and /standing need no confirmation (4.2).
 * - "//" at the start sends a message that starts with "/" (2.2).
 * - Tokens are split on whitespace; a recipient is a person in the chat (@Name, picked from the
 *   suggestions), a contact, or an identifier (66 hex characters).
 * - Amounts: "1000 sats" (or "sat"), "$2.18" (US dollars), or "AUD 5" / "AUD $5" (ISO 4217), with
 *   at most two decimals (3); fiat is converted by the app at send time, with both figures shown.
 */

export type Verb = string

export interface VerbInfo {
  verb: Verb
  /** the grammar line, as BRC-218 writes it */
  usage: string
  /** the BRC-218 section that defines it */
  section: string
  /** 'run': BSV Browser runs it; 'declined': defined, not offered here; 'reserved': not specified yet */
  status: 'run' | 'declined' | 'reserved'
  /** moves money (needs a confirmation first) */
  confirms?: boolean
  /** applies to the message being replied to */
  binds?: 'required' | 'optional'
}

/** Every global verb, in /help's order: what runs here first, then declined, then reserved. */
export const VERBS: VerbInfo[] = [
  { verb: 'pay', usage: '/pay <recipient> <amount> [memo]', section: '5.1', status: 'run', confirms: true },
  { verb: 'request', usage: '/request <recipient> <amount> [memo]', section: '5.3', status: 'run' },
  { verb: 'tip', usage: '/tip [amount]', section: '5.4', status: 'run', confirms: true, binds: 'required' },
  { verb: 'cancel', usage: '/cancel', section: '5.18', status: 'run', binds: 'required' },
  { verb: 'whois', usage: '/whois <recipient>', section: '5.7', status: 'run' },
  { verb: 'standing', usage: '/standing', section: '5.19', status: 'run' },
  { verb: 'help', usage: '/help [command]', section: '5.16', status: 'run' },
  { verb: 'message', usage: '/message <recipient> <text>', section: '5.2', status: 'declined' },
  { verb: 'split', usage: '/split <recipient> <recipient>… <amount>', section: '5.5', status: 'declined' },
  { verb: 'subscribe', usage: '/subscribe <recipient> <amount> <period>', section: '5.6', status: 'declined' },
  { verb: 'attest', usage: '/attest <recipient>', section: '5.8', status: 'declined' },
  { verb: 'scope', usage: '/scope <everyone|contacts|ecosystem|toll> [recipient]', section: '5.9', status: 'declined' },
  { verb: 'trolltoll', usage: '/trolltoll [recipient] <amount|off>', section: '5.10', status: 'declined' },
  { verb: 'delegate', usage: '/delegate <recipient> [scope] [amount] [duration]', section: '5.11', status: 'declined' },
  { verb: 'revoke', usage: '/revoke <recipient> [serial]', section: '5.12', status: 'declined' },
  { verb: 'handoff', usage: '/handoff <recipient> [amount] [duration]', section: '5.13', status: 'declined' },
  { verb: 'sign', usage: '/sign [text]', section: '5.14', status: 'declined' },
  { verb: 'receipt', usage: '/receipt', section: '5.15', status: 'declined' },
  { verb: 'refund', usage: '/refund [amount]', section: '5.17', status: 'declined' },
  { verb: 'send', usage: '/send <recipient> #asset', section: '5.20', status: 'declined' },
  { verb: 'escrow', usage: '/escrow <agent> [#asset] [amount] <duration>', section: '5.21', status: 'declined' },
  { verb: 'bounty', usage: '/bounty', section: '6', status: 'reserved' },
  { verb: 'poll', usage: '/poll', section: '6', status: 'reserved' },
  { verb: 'gate', usage: '/gate', section: '6', status: 'reserved' },
  { verb: 'contract', usage: '/contract', section: '6', status: 'reserved' },
]

export const verbInfo = (verb: string): VerbInfo | undefined => VERBS.find(v => v.verb === verb.toLowerCase().replace(/^\//, ''))

/** Verbs to suggest for what's typed after "/" (runnable ones first, then the rest). */
export function suggestVerbs (prefix: string): VerbInfo[] {
  const p = prefix.toLowerCase().replace(/^\//, '')
  const hits = VERBS.filter(v => v.verb.startsWith(p))
  return [...hits.filter(v => v.status === 'run'), ...hits.filter(v => v.status !== 'run')]
}

// ── Reading the composer ────────────────────────────────────────────────────

export type ComposerInput =
  | { kind: 'chat'; text: string }
  | { kind: 'command'; verb: string; rest: string }

/** What the person typed: chat, or a command (section 2.2). "//x" is chat that reads "/x". */
export function readInput (typed: string): ComposerInput {
  const text = typed.replace(/^\s+/, '')
  if (text.startsWith('//')) return { kind: 'chat', text: text.slice(1) }
  const m = /^\/([A-Za-z0-9](?:[A-Za-z0-9-]{0,30}[A-Za-z0-9])?)(?=\s|$)([\s\S]*)$/.exec(text)
  if (!m) return { kind: 'chat', text: typed }
  return { kind: 'command', verb: m[1].toLowerCase(), rest: m[2].trim() }
}

// ── Amounts ─────────────────────────────────────────────────────────────────

export type Amount = { sats: number } | { fiat: { currency: string; value: number } }

/** The most satoshis there will ever be (21 million BSV): no amount, card or request goes past it. */
export const MAX_SATS = 2_100_000_000_000_000

const SATS = /^(\d{1,15})$/
const DOLLARS = /^\$(\d{1,12}(?:\.\d{1,2})?)$/
const PLAIN = /^(\d{1,12}(?:\.\d{1,2})?)$/
const ISO = /^[A-Z]{3}$/

/**
 * Reads an amount at the start of `tokens`. Returns it and how many tokens it used, an error
 * (a fiat figure with more than two decimals is refused, not rounded: section 3), or nothing.
 */
export function readAmount (tokens: string[]): { amount: Amount; used: number } | { error: 'decimals' } | undefined {
  const [a, b, c] = tokens
  if (a === undefined) return undefined
  if (SATS.test(a) && (b === 'sats' || b === 'sat')) return { amount: { sats: Number(a) }, used: 2 }
  if (/^\$\d+\.\d{3,}$/.test(a)) return { error: 'decimals' }
  const d = DOLLARS.exec(a)
  if (d) return { amount: { fiat: { currency: 'USD', value: Number(d[1]) } }, used: 1 }
  if (ISO.test(a) && b !== undefined) {
    const v = b.replace(/^\$/, '')
    if (/^\d+\.\d{3,}$/.test(v)) return { error: 'decimals' }
    if (PLAIN.test(v)) return { amount: { fiat: { currency: a, value: Number(v) } }, used: 2 }
  }
  void c
  return undefined
}

// ── Commands ────────────────────────────────────────────────────────────────

export interface Recipient { person: string; /** as typed, kept as written (section 10.3) */ typed: string }

export type Command =
  | { verb: 'help'; topic?: string }
  | { verb: 'pay'; to: Recipient; amount: Amount; memo?: string }
  | { verb: 'request'; to: Recipient; amount: Amount; memo?: string }
  | { verb: 'tip'; amount?: Amount }
  | { verb: 'cancel' }
  | { verb: 'whois'; who: Recipient }
  | { verb: 'standing' }

export type CommandError =
  | { error: 'unsupported'; verb: string; status: 'declined' | 'reserved' | 'unknown' }
  | { error: 'recipient'; typed?: string }
  | { error: 'amount' }
  | { error: 'decimals' }
  | { error: 'bind' }
  | { error: 'extra'; verb: string }

/**
 * Parses a command typed in this profile's own composer. `resolve` turns a recipient token
 * ("@Alice", a contact's name, an identifier) into a person, or undefined; it must never guess a
 * near match (section 4.4). `bound`: the message being replied to, if any.
 */
export function parseCommand (input: { verb: string; rest: string }, resolve: (token: string) => string | undefined, bound?: { id: string }): Command | CommandError {
  const info = verbInfo(input.verb)
  if (!info) return { error: 'unsupported', verb: input.verb, status: 'unknown' }
  if (info.status !== 'run') return { error: 'unsupported', verb: info.verb, status: info.status }
  const tokens = input.rest ? input.rest.split(/\s+/) : []
  const recipient = (): Recipient | CommandError => {
    const typed = tokens.shift()
    if (!typed) return { error: 'recipient' }
    const person = resolve(typed)
    return person ? { person, typed } : { error: 'recipient', typed }
  }
  const amountAndMemo = (): { amount: Amount; memo?: string } | CommandError => {
    const read = readAmount(tokens)
    if (!read) return { error: 'amount' }
    if ('error' in read) return { error: 'decimals' }
    if ('sats' in read.amount && read.amount.sats <= 0) return { error: 'amount' }
    if ('fiat' in read.amount && read.amount.fiat.value <= 0) return { error: 'amount' }
    tokens.splice(0, read.used)
    const memo = tokens.join(' ').trim().slice(0, 500)
    return { amount: read.amount, ...(memo ? { memo } : {}) }
  }
  switch (info.verb) {
    case 'help': return { verb: 'help', ...(tokens[0] ? { topic: tokens[0].replace(/^\//, '').toLowerCase() } : {}) }
    case 'standing': return tokens.length ? { error: 'extra', verb: 'standing' } : { verb: 'standing' }
    case 'whois': {
      const who = recipient()
      if ('error' in who) return who
      return { verb: 'whois', who }
    }
    case 'pay': case 'request': {
      const to = recipient()
      if ('error' in to) return to
      const rest = amountAndMemo()
      if ('error' in rest) return rest
      return info.verb === 'pay' ? { verb: 'pay', to, ...rest } : { verb: 'request', to, ...rest }
    }
    case 'tip': {
      if (!bound) return { error: 'bind' }
      if (!tokens.length) return { verb: 'tip' }
      const read = readAmount(tokens)
      if (!read) return { error: 'amount' }
      if ('error' in read) return { error: 'decimals' }
      // A tip of nothing ("/tip 0 sats", "/tip $0") isn't an amount, as with /pay.
      if ('sats' in read.amount ? read.amount.sats <= 0 : read.amount.fiat.value <= 0) return { error: 'amount' }
      return { verb: 'tip', amount: read.amount }
    }
    case 'cancel': return bound ? { verb: 'cancel' } : { error: 'bind' }
  }
  return { error: 'unsupported', verb: info.verb, status: 'unknown' }
}

/**
 * Satoshis for an amount, converting fiat at `rate` (satoshis per unit of that currency). Undefined
 * when there's no rate, or the result isn't a whole number of satoshis from 1 to MAX_SATS (a huge
 * figure at a high rate can pass the largest number arithmetic keeps exact).
 */
export function satsOf (amount: Amount, ratePerUnit?: (currency: string) => number | undefined): number | undefined {
  const ok = (sats: number) => (Number.isSafeInteger(sats) && sats > 0 && sats <= MAX_SATS ? sats : undefined)
  if ('sats' in amount) return ok(amount.sats)
  const rate = ratePerUnit?.(amount.fiat.currency)
  if (!rate || !Number.isFinite(rate) || rate <= 0) return undefined
  return ok(Math.max(1, Math.round(amount.fiat.value * rate)))
}

/** The command line as a message shows it: verb, the recipient as typed, the amount, the memo. */
export function commandLine (verb: string, parts: Array<string | undefined>): string {
  return [`/${verb}`, ...parts.filter((p): p is string => !!p && !!p.trim())].join(' ')
}

export const amountText = (amount: Amount): string =>
  'sats' in amount ? `${amount.sats} sats` : amount.fiat.currency === 'USD' ? `$${amount.fiat.value.toFixed(amount.fiat.value % 1 ? 2 : 0)}` : `${amount.fiat.currency} ${amount.fiat.value}`
