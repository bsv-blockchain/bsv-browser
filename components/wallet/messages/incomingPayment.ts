/**
 * Whether this wallet received a payment from a given person, from its own records (no network
 * guesses): a chat's payment card from someone else is believed only once this says yes
 * (Messages' `verifyPayment`). The same logic as desktop's src/lib/utils/incomingPayment.ts.
 *
 * Two of the wallet's own records have to agree:
 * - the action: an incoming transaction with that txid, settled or on its way to being proven,
 *   that added at least the amount to this wallet. listActions can't ask for one transaction by
 *   ID, so the most recent actions are read in pages, newest first (`recentActions`).
 * - who paid: when the wallet takes in a BRC-29 payment (internalizeAction, "wallet payment") it
 *   keeps the payer's identity key on each output it adds (`senderIdentityKey`, wallet-toolbox
 *   storage/methods/internalizeActionCore). It's read from the wallet's own storage
 *   (`records.outputsOf`: the outputs table, scoped to this wallet's user). The outputs paid by
 *   `from` must add up to at least the amount.
 *
 * Anything else is a no: no payer given, no records to read, outputs with no payer recorded (your
 * own change, a basket insertion, a payment to a legacy address, whose "sender" is a placeholder
 * key anyone could claim), a payer that isn't `from`, or no answer in time. A no leaves the card
 * "says they paid", and it's checked again later.
 */

const TXID = /^[0-9a-f]{64}$/i
const PERSON = /^0[23][0-9a-f]{64}$/i
/** States of a received transaction that count: it's in the wallet and isn't failing. */
const SETTLED = new Set(['completed', 'unproven'])
/**
 * The public key of private key 1. Payments to a legacy address are taken in with it as their
 * "sender" (the address sweep), and anyone can hold it, so it never confirms a payer.
 */
export const PLACEHOLDER_SENDER = '0279be667ef9dcbbac55a06295ce870b07029bfcdb2dce28d959f2815b16f81798'

/** The slice of a wallet action this reads. */
export interface ActionLike {
  txid?: string
  satoshis: number
  status: string
  isOutgoing?: boolean
  /** when it was made (this app's storage adds it; the SDK's WalletAction has no such field) */
  created_at?: string | number | Date
}

export type ListWallet = {
  listActions: (args: { labels: string[]; limit: number; offset: number }, originator?: string) => Promise<{ actions: ActionLike[]; totalActions: number }>
}

/** The action pays this wallet at least `sats`. */
export const pays = (action: Pick<ActionLike, 'isOutgoing' | 'satoshis' | 'status'>, sats: number): boolean =>
  !action.isOutgoing && Number.isSafeInteger(action.satoshis) && action.satoshis >= sats && SETTLED.has(action.status)

/** This wallet's stored outputs of a transaction, with who paid each (the storage's output rows). */
export interface PaymentOutput { senderIdentityKey?: string | null; satoshis?: number | null; created_at?: Date | string | number | null }

export interface PaymentRecords {
  outputsOf: (txid: string) => Promise<PaymentOutput[]>
}

/** How far the wallet's clock may be behind the one that stamped the request. */
export const AFTER_LEEWAY_MS = 10 * 60_000

const takenInAt = (o: PaymentOutput): number => {
  const raw = o.created_at
  if (raw === undefined || raw === null) return NaN
  return raw instanceof Date ? raw.getTime() : new Date(raw).getTime()
}

/**
 * What `from` paid this wallet in those outputs, by the wallet's own records (0 when it can't say).
 * `afterMs`: only outputs taken in at or after this time count; one with no time recorded doesn't.
 */
export function paidBy(outputs: PaymentOutput[], from: string, afterMs?: number): number {
  const who = from.toLowerCase()
  if (!PERSON.test(who) || who === PLACEHOLDER_SENDER) return 0
  let sum = 0
  for (const o of outputs) {
    if (typeof o.senderIdentityKey !== 'string' || o.senderIdentityKey.toLowerCase() !== who) continue
    if (afterMs !== undefined && !(takenInAt(o) >= afterMs)) continue
    if (Number.isSafeInteger(o.satoshis) && (o.satoshis as number) > 0) sum += o.satoshis as number
  }
  return sum
}

const timeOf = (a: ActionLike | undefined): number => {
  const raw = a?.created_at
  if (raw === undefined || raw === null) return NaN
  return raw instanceof Date ? raw.getTime() : new Date(raw).getTime()
}

/**
 * The most recent `recent` actions with these labels, newest first where the wallet says when each
 * was made. Wallets list in different orders (the toolbox's own storage newest first, others oldest
 * first), so the order is read from the first and last actions' times; when they can't tell, both
 * ends are read. Stops once `stopWhen` says it has what it needs.
 */
export async function recentActions(
  wallet: ListWallet,
  originator: string | undefined,
  labels: string[],
  opts: { recent?: number; page?: number; stopWhen?: (action: ActionLike) => boolean } = {}
): Promise<ActionLike[]> {
  const { recent = 500, page = 100, stopWhen } = opts
  const first = await wallet.listActions({ labels, limit: 1, offset: 0 }, originator)
  const total = first.totalActions
  const out: ActionLike[] = []
  const seen = new Set<string>()
  /** Reads [from, to) in pages, front to back or back to front; true once `stopWhen` is satisfied. */
  const read = async (from: number, to: number, backwards: boolean): Promise<boolean> => {
    for (let done = 0; done < to - from;) {
      const size = Math.min(page, to - from - done)
      const offset = backwards ? to - done - size : from + done
      const result = await wallet.listActions({ labels, limit: size, offset }, originator)
      if (!result.actions.length) return false
      for (const action of backwards ? [...result.actions].reverse() : result.actions) {
        const key = action.txid ?? `${offset}:${out.length}`
        if (seen.has(key)) continue
        seen.add(key)
        out.push(action)
        if (stopWhen?.(action)) return true
      }
      done += size
    }
    return false
  }
  if (total <= 0) return out
  if (total <= recent) {
    await read(0, total, false)
  } else {
    const last = (await wallet.listActions({ labels, limit: 1, offset: total - 1 }, originator)).actions[0]
    const head = timeOf(first.actions[0])
    const tail = timeOf(last)
    if (head > tail) await read(0, recent, false)
    else if (tail > head) await read(total - recent, total, true)
    else if (!(await read(0, recent, false))) await read(total - recent, total, true)
  }
  // newest first wherever the times say so
  return out.every(a => !Number.isNaN(timeOf(a))) ? out.sort((a, b) => timeOf(b) - timeOf(a)) : out
}

/** Whether this wallet has an incoming payment from `payment.from` in `payment.txid` of at least `payment.sats`. */
export async function walletReceived(
  wallet: ListWallet | undefined,
  originator: string | undefined,
  payment: { txid: string; sats: number; from?: string; after?: string },
  opts: { recent?: number; page?: number; timeoutMs?: number; records?: PaymentRecords } = {}
): Promise<boolean> {
  const { timeoutMs = 8000, records, ...paging } = opts
  if (!wallet || !records || !TXID.test(payment.txid) || !Number.isSafeInteger(payment.sats) || payment.sats <= 0) return false
  if (!payment.from || !PERSON.test(payment.from) || payment.from.toLowerCase() === PLACEHOLDER_SENDER) return false
  // `after` (ISO): the card pays a request made then; only outputs taken in after it (less a leeway for clocks) count.
  const afterMs = payment.after === undefined ? undefined : Date.parse(payment.after) - AFTER_LEEWAY_MS
  if (afterMs !== undefined && !Number.isFinite(afterMs)) return false
  const txid = payment.txid.toLowerCase()
  const from = payment.from
  const look = async (): Promise<boolean> => {
    const matches = (a: ActionLike) => a.txid?.toLowerCase() === txid
    const found = (await recentActions(wallet, originator, [], { ...paging, stopWhen: matches })).find(matches)
    if (!found || !pays(found, payment.sats)) return false
    // Who paid, as the wallet recorded it when it took the payment in.
    return paidBy(await records.outputsOf(txid), from, afterMs) >= payment.sats
  }
  let timer: ReturnType<typeof setTimeout> | undefined
  const late = new Promise<boolean>(resolve => {
    timer = setTimeout(() => resolve(false), timeoutMs)
  })
  try {
    return await Promise.race([look().catch(() => false), late])
  } finally {
    clearTimeout(timer)
  }
}

/** The most a payment's transaction may take from the wallet beyond the amount paid (the mining fee is in `satoshis`). */
export const MAX_FEE_SATS = 1000

/** An outgoing peer payment from the wallet's records. */
export interface OutgoingPayment { txid: string; paid: number; at?: number }

/**
 * Which outgoing payment is the one just made from a chat: not there before it was armed, paying
 * the amount plus at most a fee, and recorded after it was armed (a few minutes' leeway for clocks).
 * Of those, the newest. None means the card goes without a transaction and stays unconfirmed.
 */
export function pickPaymentTxid(now: OutgoingPayment[], before: ReadonlySet<string>, sats: number, armedAt: number): string | undefined {
  const fits = now.filter(p => !before.has(p.txid) && p.paid >= sats && p.paid <= sats + MAX_FEE_SATS && (p.at === undefined || Number.isNaN(p.at) || p.at >= armedAt - AFTER_LEEWAY_MS))
  if (!fits.length) return undefined
  // newest by recorded time; without times, the wallet's own order (newest first, as recentActions leaves it)
  return fits.every(p => p.at !== undefined && !Number.isNaN(p.at)) ? fits.reduce((a, b) => (b.at! > a.at! ? b : a)).txid : fits[0].txid
}
